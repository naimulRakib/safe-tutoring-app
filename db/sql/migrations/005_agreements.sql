-- =============================================================================
-- 005_agreements.sql
-- The tuition agreement: what the student and tutor agreed, in writing.
--
--   1. Once a tutor is accepted, EITHER of them proposes terms: monthly fee,
--      which days, what time, how long, from which date.
--   2. The OTHER one accepts or declines. Sending new terms instead replaces the
--      old proposal (a counter-offer).
--   3. Accepting makes it active and puts the weekly classes on the calendar
--      for the next 4 weeks (the normal classes, with the check-in code). The
--      calendar is topped up whenever either of them opens their pages.
--   4. Either of them can end it (with a reason); future classes are cancelled.
--
-- Times are Dhaka local time (days + time of day), stored as such, and turned
-- into absolute times only when classes are created. Nobody can write the table
-- directly; every change goes through a function below.
-- =============================================================================

create type app.agreement_status as enum ('proposed', 'active', 'declined', 'withdrawn', 'ended');

create table app.agreements (
  id               uuid primary key default gen_random_uuid(),
  application_id   uuid not null,
  tutor_id         uuid not null,
  student_id       uuid not null references app.profiles (id) on delete cascade,
  monthly_fee      integer not null check (monthly_fee between 500 and 200000),         -- taka
  -- Days of the week, 0 = Sunday ... 6 = Saturday (sorted, no repeats).
  days             smallint[] not null check (cardinality(days) between 1 and 7 and days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  class_time       time not null,                                                       -- Dhaka time
  duration_minutes smallint not null check (duration_minutes between 30 and 240),
  start_date       date not null,
  notes            text check (char_length(notes) <= 500),
  status           app.agreement_status not null default 'proposed',
  proposed_by      uuid not null references app.profiles (id) on delete cascade,
  created_at       timestamptz not null default now(),
  responded_at     timestamptz,
  ended_at         timestamptz,
  ended_by         uuid references app.profiles (id) on delete set null,
  end_reason       text check (char_length(end_reason) <= 300),
  foreign key (application_id, tutor_id) references app.applications (id, tutor_id) on delete cascade,
  check (proposed_by in (tutor_id, student_id))
);

-- At most one proposal or active agreement per tutor-student pair at a time.
create unique index agreements_one_open_per_application on app.agreements (application_id) where status in ('proposed', 'active');
create index agreements_tutor_idx   on app.agreements (tutor_id, status);
create index agreements_student_idx on app.agreements (student_id, status);

alter table app.agreements enable row level security;
create policy "the two people read" on app.agreements for select
  using ((select auth.uid()) in (tutor_id, student_id));

revoke all on app.agreements from public, anon, authenticated;
grant select on app.agreements to authenticated;
grant all on app.agreements to service_role;

-- Classes made from an agreement point back to it. One class per agreement per
-- start time, so re-running the calendar never doubles a class, and a class
-- someone cancelled is not brought back.
alter table app.class_sessions add column agreement_id uuid references app.agreements (id) on delete set null;
create unique index class_sessions_agreement_slot on app.class_sessions (agreement_id, scheduled_at) where agreement_id is not null;
grant select (agreement_id) on app.class_sessions to authenticated;

-- ---------------------------------------------------------------------------
-- Internal: put an active agreement's classes on the calendar for the next
-- 4 weeks. Skips times already past, already created, or when the tutor has
-- another class then. Returns how many classes it added. Not callable by users.
-- ---------------------------------------------------------------------------
create function app.sync_agreement_classes(p_agreement_id uuid) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  g app.agreements;
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  v_day date;
  v_at timestamptz;
  v_added integer := 0;
begin
  select * into g from app.agreements where id = p_agreement_id and status = 'active';
  if g.id is null then return 0; end if;

  for v_day in select d::date from generate_series(greatest(g.start_date, v_today), v_today + 27, interval '1 day') d loop
    continue when not (extract(dow from v_day)::smallint = any (g.days));
    v_at := (v_day + g.class_time) at time zone 'Asia/Dhaka';
    continue when v_at <= now();
    begin
      insert into app.class_sessions (application_id, tutor_id, agreement_id, scheduled_at, ends_at, duration_minutes, kind, created_by)
      values (g.application_id, g.tutor_id, g.id, v_at, v_at + make_interval(mins => g.duration_minutes),
              g.duration_minutes, 'regular', g.proposed_by)
      on conflict (agreement_id, scheduled_at) where agreement_id is not null do nothing;
      if found then v_added := v_added + 1; end if;
    exception when exclusion_violation then
      null;  -- the tutor already has another class at that time: leave this one out
    end;
  end loop;
  return v_added;
end;
$$;

revoke all on function app.sync_agreement_classes(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Propose terms (or counter-offer: this replaces a proposal that is waiting).
-- ---------------------------------------------------------------------------
create function app.propose_agreement(
  p_application_id uuid, p_monthly_fee integer, p_days integer[], p_class_time time,
  p_duration_minutes integer, p_start_date date, p_notes text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_tutor uuid; v_student uuid; v_id uuid;
  v_days smallint[];
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
begin
  select a.tutor_id, p.student_id into v_tutor, v_student
    from app.applications a join app.tuition_posts p on p.id = a.post_id
   where a.id = p_application_id and a.status = 'accepted' and auth.uid() in (a.tutor_id, p.student_id);
  if v_tutor is null then raise exception 'You can only agree terms once the tutor has been accepted.'; end if;

  if p_monthly_fee is null or p_monthly_fee not between 500 and 200000 then
    raise exception 'The monthly fee must be between Tk 500 and Tk 200,000.';
  end if;
  select array_agg(distinct d order by d)::smallint[] into v_days from unnest(p_days) d;
  if v_days is null or not (v_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]) then
    raise exception 'Please choose at least one day of the week.';
  end if;
  if p_class_time is null then raise exception 'Please choose the class time.'; end if;
  if p_duration_minutes is null or p_duration_minutes not between 30 and 240 then
    raise exception 'A class lasts between 30 minutes and 4 hours.';
  end if;
  if p_start_date is null or p_start_date < v_today or p_start_date > v_today + 60 then
    raise exception 'Please choose a start date between today and 60 days from now.';
  end if;
  if char_length(btrim(coalesce(p_notes, ''))) > 500 then raise exception 'Notes can be at most 500 characters.'; end if;

  if exists (select 1 from app.agreements where application_id = p_application_id and status = 'active') then
    raise exception 'You already have an active agreement. End it first to agree new terms.';
  end if;

  update app.agreements set status = 'withdrawn', responded_at = now()
   where application_id = p_application_id and status = 'proposed';

  insert into app.agreements (application_id, tutor_id, student_id, monthly_fee, days, class_time,
                              duration_minutes, start_date, notes, proposed_by)
  values (p_application_id, v_tutor, v_student, p_monthly_fee, v_days, p_class_time,
          p_duration_minutes, p_start_date, nullif(btrim(coalesce(p_notes, '')), ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- The OTHER person accepts or declines. Returns how many classes were added.
-- ---------------------------------------------------------------------------
create function app.respond_agreement(p_agreement_id uuid, p_accept boolean) returns integer
language plpgsql security definer set search_path = ''
as $$
declare g app.agreements;
begin
  select * into g from app.agreements where id = p_agreement_id for update;
  if g.id is null or auth.uid() not in (g.tutor_id, g.student_id) then raise exception 'Agreement not found.'; end if;
  if g.status <> 'proposed' then raise exception 'These terms are no longer waiting for an answer.'; end if;
  if g.proposed_by = auth.uid() then raise exception 'The other person needs to answer your proposal.'; end if;
  if not exists (select 1 from app.applications where id = g.application_id and status = 'accepted') then
    raise exception 'This tutor is no longer connected to this request.';
  end if;

  if not p_accept then
    update app.agreements set status = 'declined', responded_at = now() where id = g.id;
    return 0;
  end if;

  if g.start_date < (now() at time zone 'Asia/Dhaka')::date - 7 then
    raise exception 'These terms are out of date (the start date has passed). Please propose new ones.';
  end if;
  update app.agreements set status = 'active', responded_at = now() where id = g.id;
  return app.sync_agreement_classes(g.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- End an active agreement (either person), or take back your own proposal.
-- Future classes from it are cancelled; classes already held stay on record.
-- ---------------------------------------------------------------------------
create function app.end_agreement(p_agreement_id uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare g app.agreements;
begin
  select * into g from app.agreements where id = p_agreement_id for update;
  if g.id is null or auth.uid() not in (g.tutor_id, g.student_id) then raise exception 'Agreement not found.'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) > 300 then raise exception 'The reason can be at most 300 characters.'; end if;

  if g.status = 'proposed' and g.proposed_by = auth.uid() then
    update app.agreements set status = 'withdrawn', responded_at = now() where id = g.id;
  elsif g.status = 'active' then
    update app.agreements
       set status = 'ended', ended_at = now(), ended_by = auth.uid(), end_reason = nullif(btrim(coalesce(p_reason, '')), '')
     where id = g.id;
    update app.class_sessions set status = 'cancelled'
     where agreement_id = g.id and status = 'scheduled' and checked_in_at is null and scheduled_at > now();
  else
    raise exception 'This agreement cannot be ended.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Top up the calendar of every active agreement I am part of (the app calls
-- this when the classes or chat page opens). Returns how many were added.
-- ---------------------------------------------------------------------------
create function app.sync_my_agreement_classes() returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_added integer := 0;
begin
  for v_id in select id from app.agreements where status = 'active' and auth.uid() in (tutor_id, student_id) loop
    v_added := v_added + app.sync_agreement_classes(v_id);
  end loop;
  return v_added;
end;
$$;

revoke all on function
  app.propose_agreement(uuid, integer, integer[], time, integer, date, text),
  app.respond_agreement(uuid, boolean), app.end_agreement(uuid, text), app.sync_my_agreement_classes()
from public, anon, authenticated;
grant execute on function
  app.propose_agreement(uuid, integer, integer[], time, integer, date, text),
  app.respond_agreement(uuid, boolean), app.end_agreement(uuid, text), app.sync_my_agreement_classes()
to authenticated, service_role;
