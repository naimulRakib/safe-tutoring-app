-- =============================================================================
-- 003_classes.sql
-- Class schedule and attendance. After a tutor and student are connected
-- (accepted application) either of them can schedule a class. On the day:
--
--   1. the STUDENT starts the class and is shown a 4-digit code,
--   2. the TUTOR enters that code at the door (that is the check-in),
--   3. the STUDENT confirms the class is finished.
--
-- The code is made and checked ONLY here, in the database: only its hash is
-- stored, a wrong guess is counted, and after 5 wrong guesses the code is dead.
-- (The old app made and checked its QR code in the browser, so it proved nothing.)
-- Nobody can write the table directly; every change goes through a function.
-- =============================================================================

create extension if not exists btree_gist with schema extensions;

create type app.session_kind   as enum ('demo', 'regular');
create type app.session_status as enum ('scheduled', 'in_progress', 'completed', 'cancelled');

-- The foreign key below needs (id, tutor_id) to be unique; it already is, trivially.
alter table app.applications add constraint applications_id_tutor_key unique (id, tutor_id);

create table app.class_sessions (
  id               uuid primary key default gen_random_uuid(),
  application_id   uuid not null,
  tutor_id         uuid not null,
  scheduled_at     timestamptz not null,
  ends_at          timestamptz not null,
  duration_minutes smallint not null check (duration_minutes between 30 and 240),
  kind             app.session_kind not null default 'regular',
  status           app.session_status not null default 'scheduled',
  code_hash        text,                                   -- sha256 of the code + the session id; never the code itself
  code_attempts    smallint not null default 0,
  started_at       timestamptz,
  checked_in_at    timestamptz,
  completed_at     timestamptz,
  created_by       uuid not null references app.profiles (id) on delete cascade,
  created_at       timestamptz not null default now(),
  foreign key (application_id, tutor_id) references app.applications (id, tutor_id) on delete cascade,
  check (ends_at > scheduled_at),
  -- A tutor cannot be in two classes at the same time.
  exclude using gist (tutor_id with =, tstzrange(scheduled_at, ends_at) with &&)
    where (status in ('scheduled', 'in_progress'))
);

create index class_sessions_application_idx on app.class_sessions (application_id, scheduled_at);
create index class_sessions_tutor_idx on app.class_sessions (tutor_id, scheduled_at);

alter table app.class_sessions enable row level security;
create policy "the two people in the application read" on app.class_sessions for select
  using (app.is_party(application_id));

-- Read-only for users, and the code columns are hidden even from them.
revoke all on app.class_sessions from public, anon, authenticated;
grant select (id, application_id, tutor_id, scheduled_at, ends_at, duration_minutes, kind, status,
              started_at, checked_in_at, completed_at, created_by, created_at)
  on app.class_sessions to authenticated;
grant all on app.class_sessions to service_role;

-- ---------------------------------------------------------------------------
-- Functions. Times are absolute (timestamptz); the app shows them in Dhaka time.
-- ---------------------------------------------------------------------------

-- Either person schedules a class (only once the application is accepted).
create function app.schedule_class(
  p_application_id uuid, p_scheduled_at timestamptz, p_duration_minutes integer, p_kind app.session_kind
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_tutor uuid; v_id uuid;
begin
  select a.tutor_id into v_tutor
    from app.applications a join app.tuition_posts p on p.id = a.post_id
   where a.id = p_application_id and a.status = 'accepted' and auth.uid() in (a.tutor_id, p.student_id);
  if v_tutor is null then raise exception 'You can only schedule a class once the tutor has been accepted.'; end if;

  if p_scheduled_at is null or p_scheduled_at < now() - interval '10 minutes' then
    raise exception 'Please choose a time in the future.';
  end if;
  if p_scheduled_at > now() + interval '90 days' then raise exception 'Please choose a date within the next 90 days.'; end if;
  if p_duration_minutes is null or p_duration_minutes not between 30 and 240 then
    raise exception 'A class lasts between 30 minutes and 4 hours.';
  end if;
  if p_kind = 'demo' and exists (select 1 from app.class_sessions
                                  where application_id = p_application_id and kind = 'demo' and status <> 'cancelled') then
    raise exception 'There is already a demo class for this tutor.';
  end if;

  begin
    insert into app.class_sessions (application_id, tutor_id, scheduled_at, ends_at, duration_minutes, kind, created_by)
    values (p_application_id, v_tutor, p_scheduled_at, p_scheduled_at + make_interval(mins => p_duration_minutes),
            p_duration_minutes, p_kind, auth.uid())
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'The tutor already has a class at that time. Please pick another time.';
  end;
  return v_id;
end;
$$;

-- The STUDENT starts the class and gets the code (shown once; asking again makes a new one,
-- until the tutor has checked in).
create function app.start_class(p_session_id uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare s app.class_sessions; v_student uuid; v_code text; v_bytes bytea;
begin
  select cs.* into s from app.class_sessions cs where cs.id = p_session_id for update;
  if s.id is null then raise exception 'Class not found.'; end if;

  select p.student_id into v_student from app.applications a join app.tuition_posts p on p.id = a.post_id
   where a.id = s.application_id;
  if v_student is distinct from auth.uid() then raise exception 'Only the student can start the class and see the code.'; end if;
  if s.status not in ('scheduled', 'in_progress') or s.checked_in_at is not null then
    raise exception 'This class cannot be started any more.';
  end if;
  if now() < s.scheduled_at - interval '30 minutes' or now() > s.ends_at + interval '60 minutes' then
    raise exception 'You can start the class from 30 minutes before it begins until an hour after it ends.';
  end if;

  v_bytes := extensions.gen_random_bytes(2);
  v_code := lpad(((get_byte(v_bytes, 0) * 256 + get_byte(v_bytes, 1)) % 10000)::text, 4, '0');
  update app.class_sessions
     set status = 'in_progress', started_at = coalesce(started_at, now()),
         code_hash = encode(extensions.digest(v_code || s.id::text, 'sha256'), 'hex'), code_attempts = 0
   where id = s.id;
  return v_code;
end;
$$;

-- The TUTOR enters the code at the door. Wrong guesses are counted (and kept: this
-- function returns instead of raising, so the count is not rolled back).
create function app.check_in(p_session_id uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare s app.class_sessions; v_ok boolean;
begin
  select cs.* into s from app.class_sessions cs where cs.id = p_session_id for update;
  if s.id is null or s.tutor_id is distinct from auth.uid() then raise exception 'Class not found.'; end if;
  if s.status <> 'in_progress' or s.code_hash is null then raise exception 'The student has not started this class yet.'; end if;
  if s.checked_in_at is not null then return jsonb_build_object('ok', true, 'already', true); end if;
  if s.code_attempts >= 5 then
    raise exception 'Too many wrong codes. Ask the student to show a new code.';
  end if;

  v_ok := s.code_hash = encode(extensions.digest(btrim(coalesce(p_code, '')) || s.id::text, 'sha256'), 'hex');
  if v_ok then
    update app.class_sessions set checked_in_at = now() where id = s.id;
    return jsonb_build_object('ok', true);
  end if;
  update app.class_sessions set code_attempts = code_attempts + 1 where id = s.id;
  return jsonb_build_object('ok', false, 'attempts_left', 5 - (s.code_attempts + 1));
end;
$$;

-- The student confirms the class happened. The tutor can only do so if the student
-- never did, two hours after the class was due to end (so nothing is stuck forever).
create function app.complete_class(p_session_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare s app.class_sessions; v_student uuid;
begin
  select cs.* into s from app.class_sessions cs where cs.id = p_session_id for update;
  if s.id is null then raise exception 'Class not found.'; end if;
  select p.student_id into v_student from app.applications a join app.tuition_posts p on p.id = a.post_id where a.id = s.application_id;
  if auth.uid() not in (v_student, s.tutor_id) then raise exception 'Class not found.'; end if;
  if s.status <> 'in_progress' or s.checked_in_at is null then raise exception 'The tutor has not checked in yet.'; end if;
  if auth.uid() = s.tutor_id and now() < s.ends_at + interval '2 hours' then
    raise exception 'The student confirms when the class is finished.';
  end if;
  update app.class_sessions set status = 'completed', completed_at = now() where id = s.id;
end;
$$;

-- Either person cancels a class that has not been checked in to.
create function app.cancel_class(p_session_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update app.class_sessions cs set status = 'cancelled'
   where cs.id = p_session_id and cs.status in ('scheduled', 'in_progress') and cs.checked_in_at is null
     and app.is_party(cs.application_id);
  if not found then raise exception 'This class cannot be cancelled.'; end if;
end;
$$;

revoke all on function
  app.schedule_class(uuid, timestamptz, integer, app.session_kind), app.start_class(uuid),
  app.check_in(uuid, text), app.complete_class(uuid), app.cancel_class(uuid)
from public, anon, authenticated;
grant execute on function
  app.schedule_class(uuid, timestamptz, integer, app.session_kind), app.start_class(uuid),
  app.check_in(uuid, text), app.complete_class(uuid), app.cancel_class(uuid)
to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Classes taught, shown next to each tutor (added at the END of the view).
-- ---------------------------------------------------------------------------
create or replace view app.public_tutors as
 SELECT t.profile_id AS tutor_id,
    p.full_name,
    p.gender,
    p.avatar_url,
    p.area_id,
    a.name_en AS area_name,
    t.institution,
    t.bio,
    t.experience_years,
    t.rate_min,
    t.rate_max,
    t.is_verified,
    t.is_available,
    COALESCE(( SELECT array_agg(ts.subject_id ORDER BY ts.subject_id) AS array_agg
           FROM app.tutor_subjects ts
          WHERE ts.tutor_id = t.profile_id), '{}'::smallint[]) AS subject_ids,
    COALESCE(( SELECT array_agg(s.name_en ORDER BY s.name_en) AS array_agg
           FROM app.tutor_subjects ts
             JOIN app.subjects s ON s.id = ts.subject_id
          WHERE ts.tutor_id = t.profile_id), '{}'::text[]) AS subject_names,
    ( SELECT round(avg(r.rating), 1) AS round
           FROM app.reviews r
             JOIN app.applications ap ON ap.id = r.application_id
          WHERE ap.tutor_id = t.profile_id) AS avg_rating,
    ( SELECT count(*)::integer AS count
           FROM app.reviews r
             JOIN app.applications ap ON ap.id = r.application_id
          WHERE ap.tutor_id = t.profile_id) AS review_count,
    ( SELECT count(*)::integer
           FROM app.class_sessions cs
          WHERE cs.tutor_id = t.profile_id AND cs.status = 'completed') AS classes_taught
   FROM app.tutor_details t
     JOIN app.profiles p ON p.id = t.profile_id
     LEFT JOIN app.areas a ON a.id = p.area_id
  WHERE p.full_name IS NOT NULL;

grant select on app.public_tutors to anon, authenticated;
