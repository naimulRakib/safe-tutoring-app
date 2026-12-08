-- =============================================================================
-- 008_trust_safety.sql
-- Making it safe to open to the public:
--   1. BLOCK   : either person can block the other; no messages, applications,
--                invitations or terms between them after that.
--   2. REPORT  : report a person (with a reason); admins see a queue.
--   3. SUSPEND : admins can suspend an account. A suspended person can do
--                nothing new and disappears from search, the map and requests.
--   4. HIDE    : admins can hide an abusive review (it stops counting too).
--   5. LIMITS  : caps on how fast anyone can post, apply, invite, message or report.
--   6. DELETE  : delete my account. Personal data is wiped; the other person
--                keeps the shared history (classes, fees) under "Deleted user".
-- The guards are BEFORE INSERT triggers, so every route is covered the same way.
-- =============================================================================

alter table app.profiles add column suspended_at timestamptz, add column suspended_reason text check (char_length(suspended_reason) <= 300),
                         add column deleted_at timestamptz;
-- (not granted to users: only the server and admin functions read these)

alter table app.reviews add column hidden_at timestamptz, add column hidden_by uuid references app.profiles (id) on delete set null;

-- Is this person able to act? (not suspended, not deleted)
create function app.is_active_user(p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from app.profiles where id = p_user and suspended_at is null and deleted_at is null) $$;

-- ---------------------------------------------------------------------------
-- 1. Blocks
-- ---------------------------------------------------------------------------
create table app.blocks (
  blocker_id uuid not null references app.profiles (id) on delete cascade,
  blocked_id uuid not null references app.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on app.blocks (blocked_id);
alter table app.blocks enable row level security;
create policy "my blocks" on app.blocks for select using (blocker_id = (select auth.uid()));
revoke all on app.blocks from public, anon, authenticated;
grant select on app.blocks to authenticated;
grant all on app.blocks to service_role;

create function app.is_blocked_between(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from app.blocks where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a)) $$;

create function app.block_user(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_user is null or p_user = auth.uid() then raise exception 'You cannot block yourself.'; end if;
  if not exists (select 1 from app.profiles where id = p_user) then raise exception 'That person was not found.'; end if;
  insert into app.blocks (blocker_id, blocked_id) values (auth.uid(), p_user) on conflict do nothing;
end;
$$;

create function app.unblock_user(p_user uuid) returns void
language sql security definer set search_path = ''
as $$ delete from app.blocks where blocker_id = auth.uid() and blocked_id = p_user $$;

-- ---------------------------------------------------------------------------
-- 2. Reports
-- ---------------------------------------------------------------------------
create type app.report_reason as enum ('harassment', 'fake_profile', 'scam', 'inappropriate', 'no_show', 'other');
create type app.report_status as enum ('open', 'resolved', 'dismissed');

create table app.reports (
  id             uuid primary key default gen_random_uuid(),
  reporter_id    uuid not null references app.profiles (id) on delete cascade,
  reported_id    uuid not null references app.profiles (id) on delete cascade,
  application_id uuid references app.applications (id) on delete set null,   -- the conversation it happened in, if any
  reason         app.report_reason not null,
  details        text check (char_length(details) <= 1000),
  status         app.report_status not null default 'open',
  created_at     timestamptz not null default now(),
  resolved_by    uuid references app.profiles (id) on delete set null,
  resolved_at    timestamptz,
  admin_note     text check (char_length(admin_note) <= 500),
  check (reporter_id <> reported_id)
);
create unique index reports_one_open_per_pair on app.reports (reporter_id, reported_id) where status = 'open';
create index reports_open_idx on app.reports (created_at) where status = 'open';
alter table app.reports enable row level security;
create policy "reporter or admin reads" on app.reports for select using (reporter_id = (select auth.uid()) or app.is_admin());
revoke all on app.reports from public, anon, authenticated;
grant select on app.reports to authenticated;
grant all on app.reports to service_role;

-- Admins are told about new reports.
alter table app.notifications drop constraint notifications_kind_check;
alter table app.notifications add constraint notifications_kind_check check (kind in (
  'application', 'invite', 'accepted', 'declined', 'filled', 'withdrawn', 'message', 'agreement', 'class',
  'verification', 'review', 'fee', 'report'));

create function app.report_user(p_user uuid, p_reason app.report_reason, p_details text default null, p_application_id uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_admin uuid;
begin
  if p_user is null or p_user = auth.uid() then raise exception 'You cannot report yourself.'; end if;
  if not exists (select 1 from app.profiles where id = p_user and deleted_at is null) then raise exception 'That person was not found.'; end if;
  if p_reason is null then raise exception 'Please choose a reason.'; end if;
  if char_length(btrim(coalesce(p_details, ''))) > 1000 then raise exception 'Please keep the details under 1000 characters.'; end if;
  if p_application_id is not null and not app.is_party(p_application_id) then p_application_id := null; end if;
  if exists (select 1 from app.reports where reporter_id = auth.uid() and reported_id = p_user and status = 'open') then
    raise exception 'You have already reported this person. An admin will look at it.';
  end if;
  if (select count(*) from app.reports where reporter_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You have sent many reports today. Please try again tomorrow.';
  end if;

  insert into app.reports (reporter_id, reported_id, application_id, reason, details)
  values (auth.uid(), p_user, p_application_id, p_reason, nullif(btrim(coalesce(p_details, '')), ''))
  returning id into v_id;

  for v_admin in select id from app.profiles where is_admin loop
    perform app.notify(v_admin, 'report', 'New report: ' || replace(p_reason::text, '_', ' '),
                       app.display_name(p_user) || ' was reported.', '/admin', v_id);
  end loop;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3-4. Admin tools
-- ---------------------------------------------------------------------------
create function app.admin_reports() returns table (
  report_id uuid, reporter_id uuid, reporter_name text, reported_id uuid, reported_name text, reported_role app.user_role,
  reported_suspended boolean, reason app.report_reason, details text, application_id uuid, created_at timestamptz,
  earlier_reports integer
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_admin() then raise exception 'Only an admin can see reports.'; end if;
  return query
    select r.id, r.reporter_id, rp.full_name, r.reported_id, dp.full_name, dp.role, dp.suspended_at is not null,
           r.reason, r.details, r.application_id, r.created_at,
           (select count(*)::int from app.reports x where x.reported_id = r.reported_id and x.id <> r.id)
      from app.reports r
      join app.profiles rp on rp.id = r.reporter_id
      join app.profiles dp on dp.id = r.reported_id
     where r.status = 'open'
     order by r.created_at;
end;
$$;

create function app.resolve_report(p_report_id uuid, p_dismiss boolean, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_admin() then raise exception 'Only an admin can close reports.'; end if;
  update app.reports set status = case when p_dismiss then 'dismissed'::app.report_status else 'resolved'::app.report_status end,
         resolved_by = auth.uid(), resolved_at = now(), admin_note = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_report_id and status = 'open';
  if not found then raise exception 'That report was not found or is already closed.'; end if;
end;
$$;

create function app.admin_set_suspended(p_user uuid, p_suspend boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_admin() then raise exception 'Only an admin can suspend accounts.'; end if;
  if p_user = auth.uid() then raise exception 'You cannot suspend yourself.'; end if;
  if p_suspend and exists (select 1 from app.profiles where id = p_user and is_admin) then raise exception 'Admins cannot be suspended here.'; end if;
  if p_suspend and char_length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'Please give a reason (the person will see it).'; end if;
  update app.profiles
     set suspended_at = case when p_suspend then coalesce(suspended_at, now()) end,
         suspended_reason = case when p_suspend then left(btrim(p_reason), 300) end
   where id = p_user and deleted_at is null;
  if not found then raise exception 'That account was not found.'; end if;
  if p_suspend then
    -- A suspended tutor stops showing as available; open requests of a suspended student close.
    update app.tutor_details set is_available = false where profile_id = p_user;
    update app.tuition_posts set status = 'closed' where student_id = p_user and status = 'open';
  end if;
end;
$$;

create function app.admin_suspended_users() returns table (user_id uuid, full_name text, role app.user_role, suspended_at timestamptz, reason text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_admin() then raise exception 'Only an admin can see this.'; end if;
  return query select p.id, p.full_name, p.role, p.suspended_at, p.suspended_reason
                 from app.profiles p where p.suspended_at is not null order by p.suspended_at desc;
end;
$$;

create function app.admin_recent_reviews() returns table (
  review_id uuid, tutor_id uuid, tutor_name text, rating smallint, comment text, created_at timestamptz, hidden boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_admin() then raise exception 'Only an admin can see this.'; end if;
  return query
    select r.id, ap.tutor_id, p.full_name, r.rating, r.comment, r.created_at, r.hidden_at is not null
      from app.reviews r join app.applications ap on ap.id = r.application_id join app.profiles p on p.id = ap.tutor_id
     order by r.created_at desc limit 30;
end;
$$;

create function app.admin_set_review_hidden(p_review_id uuid, p_hidden boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not app.is_admin() then raise exception 'Only an admin can hide reviews.'; end if;
  update app.reviews set hidden_at = case when p_hidden then now() end, hidden_by = case when p_hidden then auth.uid() end
   where id = p_review_id;
  if not found then raise exception 'That review was not found.'; end if;
end;
$$;

-- One-glance numbers for the admin page.
create function app.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_admin() then raise exception 'Only an admin can see this.'; end if;
  return jsonb_build_object(
    'students',         (select count(*) from app.profiles where role = 'student' and deleted_at is null),
    'tutors',           (select count(*) from app.profiles where role = 'tutor' and deleted_at is null),
    'new_this_week',    (select count(*) from app.profiles where created_at > now() - interval '7 days' and deleted_at is null),
    'open_requests',    (select count(*) from app.tuition_posts where status = 'open'),
    'active_tuitions',  (select count(*) from app.agreements where status = 'active'),
    'classes_held',     (select count(*) from app.class_sessions where status = 'completed'),
    'open_reports',     (select count(*) from app.reports where status = 'open'),
    'suspended',        (select count(*) from app.profiles where suspended_at is not null));
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Guards: active account, not blocked, and speed limits. auth.uid() is null
--    only for the owner/server (seeding, tests): limits do not apply there.
-- ---------------------------------------------------------------------------
create function app.guard_actor(p_limit integer, p_window interval, p_recent bigint, p_what text) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null then return; end if;
  if not app.is_active_user(auth.uid()) then raise exception 'Your account is suspended, so you cannot do this.'; end if;
  if p_recent >= p_limit then raise exception 'You are % too quickly. Please wait a little and try again.', p_what; end if;
end;
$$;

create function app.guard_post() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.guard_actor(10, interval '1 day',
    (select count(*) from app.tuition_posts where student_id = new.student_id and created_at > now() - interval '1 day'), 'posting requests');
  return new;
end;
$$;

create function app.guard_application() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_student uuid;
begin
  select student_id into v_student from app.tuition_posts where id = new.post_id;
  if app.is_blocked_between(new.tutor_id, v_student) then raise exception 'You cannot contact this person.'; end if;
  if not app.is_active_user(new.tutor_id) or not app.is_active_user(v_student) then raise exception 'This account is not available.'; end if;
  perform app.guard_actor(30, interval '1 day',
    (select count(*) from app.applications a join app.tuition_posts p on p.id = a.post_id
      where a.created_at > now() - interval '1 day'
        and ((new.initiated_by = 'tutor' and a.tutor_id = new.tutor_id and a.initiated_by = 'tutor')
          or (new.initiated_by = 'student' and p.student_id = v_student and a.initiated_by = 'student'))),
    case when new.initiated_by = 'tutor' then 'applying' else 'inviting tutors' end);
  return new;
end;
$$;

create function app.guard_message() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare a app.applications; v_student uuid;
begin
  select * into a from app.applications where id = new.application_id;
  select student_id into v_student from app.tuition_posts where id = a.post_id;
  if app.is_blocked_between(a.tutor_id, v_student) then raise exception 'You cannot message this person.'; end if;
  if not app.is_active_user(case when new.sender_id = a.tutor_id then v_student else a.tutor_id end) then
    raise exception 'This account is no longer available.';
  end if;
  perform app.guard_actor(30, interval '10 minutes',
    (select count(*) from app.messages where sender_id = new.sender_id and created_at > now() - interval '10 minutes'), 'sending messages');
  return new;
end;
$$;

create function app.guard_agreement() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if app.is_blocked_between(new.tutor_id, new.student_id) then raise exception 'You cannot agree terms with this person.'; end if;
  if not app.is_active_user(case when new.proposed_by = new.tutor_id then new.student_id else new.tutor_id end) then
    raise exception 'This account is no longer available.';
  end if;
  perform app.guard_actor(20, interval '1 day',
    (select count(*) from app.agreements where proposed_by = new.proposed_by and created_at > now() - interval '1 day'), 'proposing terms');
  return new;
end;
$$;

create function app.guard_review() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.guard_actor(1000, interval '1 day', 0, 'reviewing');   -- only the "active account" check
  return new;
end;
$$;

create trigger guard_post        before insert on app.tuition_posts for each row execute function app.guard_post();
create trigger guard_application before insert on app.applications  for each row execute function app.guard_application();
create trigger guard_message     before insert on app.messages      for each row execute function app.guard_message();
create trigger guard_agreement   before insert on app.agreements    for each row execute function app.guard_agreement();
create trigger guard_review      before insert on app.reviews       for each row execute function app.guard_review();

-- Chat closes when either person blocks the other (the database's own "can I send?" check).
create or replace function app.can_chat(p_application_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from app.applications a
    join app.tuition_posts p on p.id = a.post_id
    where a.id = p_application_id
      and a.status in ('pending', 'accepted')
      and auth.uid() in (a.tutor_id, p.student_id)
      and not app.is_blocked_between(a.tutor_id, p.student_id));
$$;

-- ---------------------------------------------------------------------------
-- Public lists leave out suspended/deleted accounts and hidden reviews.
-- (Same columns as before; only the filters change.)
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
          WHERE ap.tutor_id = t.profile_id AND r.hidden_at IS NULL) AS avg_rating,
    ( SELECT count(*)::integer AS count
           FROM app.reviews r
             JOIN app.applications ap ON ap.id = r.application_id
          WHERE ap.tutor_id = t.profile_id AND r.hidden_at IS NULL) AS review_count,
    ( SELECT count(*)::integer
           FROM app.class_sessions cs
          WHERE cs.tutor_id = t.profile_id AND cs.status = 'completed') AS classes_taught
   FROM app.tutor_details t
     JOIN app.profiles p ON p.id = t.profile_id
     LEFT JOIN app.areas a ON a.id = p.area_id
  WHERE p.full_name IS NOT NULL AND p.suspended_at IS NULL AND p.deleted_at IS NULL;

create or replace view app.open_posts as
select
  tp.id                                             as post_id,
  tp.title,
  tp.area_id,
  a.name_en                                         as area_name,
  tp.class_level,
  tp.days_per_week,
  tp.budget_min,
  tp.budget_max,
  tp.tutor_gender,
  tp.details,
  tp.created_at,
  coalesce((select array_agg(ps.subject_id order by ps.subject_id)
            from app.post_subjects ps where ps.post_id = tp.id), '{}') as subject_ids,
  coalesce((select array_agg(s.name_en order by s.name_en)
            from app.post_subjects ps join app.subjects s on s.id = ps.subject_id
            where ps.post_id = tp.id), '{}')                           as subject_names,
  (select count(*)::int from app.applications ap where ap.post_id = tp.id) as application_count
from app.tuition_posts tp
join app.areas a on a.id = tp.area_id
where tp.status = 'open'
  and exists (select 1 from app.profiles sp where sp.id = tp.student_id and sp.suspended_at is null and sp.deleted_at is null);

create or replace view app.public_reviews as
select
  ap.tutor_id,
  r.rating,
  r.comment,
  r.created_at
from app.reviews r
join app.applications ap on ap.id = r.application_id
where r.hidden_at is null;

-- ---------------------------------------------------------------------------
-- 6. Delete my account (the server then retires the login itself).
-- ---------------------------------------------------------------------------
create function app.delete_my_account() returns void
language plpgsql security definer set search_path = ''
as $$
declare v_me uuid := auth.uid(); v_g uuid;
begin
  if v_me is null then raise exception 'Please sign in first.'; end if;
  if exists (select 1 from app.profiles where id = v_me and is_admin) then
    raise exception 'An admin account cannot be deleted here. Remove the admin role first.';
  end if;

  -- End what is still going on, so the other person is told.
  for v_g in select id from app.agreements where status = 'active' and v_me in (tutor_id, student_id) loop
    perform app.end_agreement(v_g, 'Account deleted');
  end loop;
  update app.agreements set status = 'withdrawn', responded_at = now()
   where status = 'proposed' and v_me in (tutor_id, student_id);
  update app.applications a set status = 'withdrawn'
    from app.tuition_posts p
   where p.id = a.post_id and a.status = 'pending' and v_me in (a.tutor_id, p.student_id);
  update app.class_sessions cs set status = 'cancelled'
    from app.applications a join app.tuition_posts p on p.id = a.post_id
   where a.id = cs.application_id and cs.status = 'scheduled' and v_me in (a.tutor_id, p.student_id);
  update app.tuition_posts set status = 'closed', details = null where student_id = v_me;

  -- Wipe personal data.
  update app.messages set body = '(message deleted)' where sender_id = v_me;
  delete from app.safety_pings where alert_id in (select id from app.safety_alerts where user_id = v_me);
  update app.safety_alerts set status = 'resolved', resolved_at = coalesce(resolved_at, now()) where user_id = v_me;
  delete from app.notifications where user_id = v_me;
  delete from app.blocks where v_me in (blocker_id, blocked_id);
  delete from app.tutor_subjects where tutor_id = v_me;
  update app.tutor_details set bio = null, institution = null, rate_min = null, rate_max = null, experience_years = null, is_available = false
   where profile_id = v_me;
  update app.student_details set institution = null where profile_id = v_me;
  update app.profiles
     set full_name = 'Deleted user', phone = null, gender = null, area_id = null, avatar_url = null,
         location = null, show_on_map = false, location_updated_at = null,
         emergency_name = null, emergency_phone = null, deleted_at = now()
   where id = v_me;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
revoke all on function
  app.is_active_user(uuid), app.is_blocked_between(uuid, uuid), app.guard_actor(integer, interval, bigint, text),
  app.guard_post(), app.guard_application(), app.guard_message(), app.guard_agreement(), app.guard_review(),
  app.block_user(uuid), app.unblock_user(uuid), app.report_user(uuid, app.report_reason, text, uuid),
  app.admin_reports(), app.resolve_report(uuid, boolean, text), app.admin_set_suspended(uuid, boolean, text),
  app.admin_suspended_users(), app.admin_recent_reviews(), app.admin_set_review_hidden(uuid, boolean), app.admin_stats(),
  app.delete_my_account()
from public, anon, authenticated;

grant execute on function
  app.block_user(uuid), app.unblock_user(uuid), app.report_user(uuid, app.report_reason, text, uuid),
  app.admin_reports(), app.resolve_report(uuid, boolean, text), app.admin_set_suspended(uuid, boolean, text),
  app.admin_suspended_users(), app.admin_recent_reviews(), app.admin_set_review_hidden(uuid, boolean), app.admin_stats(),
  app.delete_my_account()
to authenticated, service_role;
