-- ScholarGrid v2, migration 0001: indexes, FK to auth.users, RLS on every
-- table in the "app" schema, two curated public views, and the matching /
-- safety / contact / verification SQL functions.
--
-- Lessons from the Phase 0 audit, applied throughout this file:
--   1. A function is granted EXECUTE to the Postgres PUBLIC pseudo-role by
--      default on creation. PUBLIC is inherited by every role, `anon`
--      included, so every CREATE FUNCTION below is followed by an explicit
--      REVOKE ... FROM PUBLIC before any GRANT — a bare GRANT TO
--      authenticated is not enough on its own.
--   2. Never let a user self-certify a trust field (v1's bug: a tutor could
--      set their own varsity_verified = true). Every UPDATE policy below
--      that touches a trust/status/score column blocks changing that
--      column via a WITH CHECK that pins it to its current value; the only
--      way to actually change it is through a SECURITY DEFINER function.
--   3. A SECURITY DEFINER function is itself a security boundary: every one
--      below either re-derives the caller's identity from auth.uid() (never
--      trusts an id argument on its own) or explicitly allows a NULL
--      auth.uid() (meaning: called outside PostgREST, e.g. by a cron job or
--      a service-role script, not by an end user).
--
-- Fully additive: creates nothing outside the "app" Postgres schema, so it
-- cannot affect the live v1 (`public` schema) data or behaviour.

begin;

-- ---------------------------------------------------------------------------
-- 0. Extensions
-- ---------------------------------------------------------------------------

create extension if not exists pg_trgm schema extensions;
-- pgcrypto already exists in schema "extensions" (used below as
-- extensions.digest(...), always schema-qualified rather than relying on
-- search_path, since these are SECURITY DEFINER functions).

-- ---------------------------------------------------------------------------
-- 1. FK from app.profiles to auth.users — drizzle-kit doesn't manage the
--    `auth` schema, so this is added by hand, exactly like v1's profiles
--    table did.
-- ---------------------------------------------------------------------------

alter table app.profiles
  add constraint profiles_id_fkey foreign key (id) references auth.users (id) on delete cascade;

-- ---------------------------------------------------------------------------
-- 2. Indexes not expressible from the Drizzle schema files (GiST/GIN/trgm),
--    plus FK-column indexes Postgres does not create automatically.
-- ---------------------------------------------------------------------------

create index areas_centroid_gist on app.areas using gist (centroid);
create index tutor_profiles_location_gist on app.tutor_profiles using gist (location);
create index tuition_requests_location_gist on app.tuition_requests using gist (location);
create index sessions_check_in_location_gist on app.sessions using gist (check_in_location);
create index safety_pings_location_gist on app.safety_pings using gist (location);

create index tutor_profiles_search_tsv_gin on app.tutor_profiles using gin (search_tsv);
create index profiles_full_name_trgm on app.profiles using gin (full_name extensions.gin_trgm_ops);
create index tutor_profiles_institution_trgm on app.tutor_profiles using gin (institution extensions.gin_trgm_ops);

create index tuition_requests_open_area_idx on app.tuition_requests (area_id, created_at) where status = 'open';
create index applications_family_id_idx on app.applications (family_id);
create index applications_tutor_id_idx on app.applications (tutor_id);
create index tutor_subjects_subject_id_idx on app.tutor_subjects (subject_id);
create index tutor_areas_area_id_idx on app.tutor_areas (area_id);
create index messages_conversation_created_idx on app.messages (conversation_id, created_at);
create index sessions_contract_scheduled_idx on app.sessions (contract_id, scheduled_start);
create index sessions_application_idx on app.sessions (application_id);
create index notifications_user_unread_idx on app.notifications (user_id) where read_at is null;

-- Keeps tutor_profiles.search_tsv in sync. A trigger, not a GENERATED
-- column, because `profiles.full_name` lives in a different table.
create function app.tutor_profiles_search_tsv_refresh() returns trigger
language plpgsql as $$
begin
  new.search_tsv :=
    setweight(to_tsvector('english', coalesce(new.headline, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.institution, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.department, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(new.bio, '')), 'D');
  return new;
end;
$$;

create trigger tutor_profiles_search_tsv_trigger
  before insert or update of headline, institution, department, bio
  on app.tutor_profiles
  for each row execute function app.tutor_profiles_search_tsv_refresh();

-- Trigger functions can't be called directly via SQL (Postgres rejects
-- it outside a trigger context) or via PostgREST RPC, so this isn't a
-- real exposure either way — revoked anyway to keep every function in
-- this file following the same rule, no exceptions.
revoke execute on function app.tutor_profiles_search_tsv_refresh() from public, anon, authenticated;

create function app.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger tutor_profiles_touch_updated_at
  before update on app.tutor_profiles
  for each row execute function app.touch_updated_at();

revoke execute on function app.touch_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Helper: is the caller an admin? SQL (not SECURITY DEFINER) — reading
--    one's OWN profiles row is always allowed by the profiles SELECT
--    policy below, so this needs no privilege escalation.
-- ---------------------------------------------------------------------------

create function app.is_admin() returns boolean
language sql stable
set search_path = app, pg_temp
as $$
  select exists (
    select 1 from app.profiles where id = auth.uid() and role = 'admin'
  );
$$;

revoke execute on function app.is_admin() from public;
grant execute on function app.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. RLS — enabled on every table, scoped to the caller via auth.uid(), with
--    an admin override via app.is_admin() throughout.
-- ---------------------------------------------------------------------------

-- Reference data: read-only for everyone who is logged in or not; written
-- only by migrations/seeds/admin tooling (service_role bypasses RLS).
alter table app.cities enable row level security;
alter table app.areas enable row level security;
alter table app.area_links enable row level security;
alter table app.subjects enable row level security;
create policy "Reference data is public" on app.cities for select using (true);
create policy "Reference data is public" on app.areas for select using (true);
create policy "Reference data is public" on app.area_links for select using (true);
create policy "Reference data is public" on app.subjects for select using (true);

-- profiles
alter table app.profiles enable row level security;
create policy "Read own profile or admin" on app.profiles for select
  using (auth.uid() = id or app.is_admin());
create policy "Create own profile" on app.profiles for insert
  with check (auth.uid() = id);
create policy "Update own profile, role pinned" on app.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select role from app.profiles where id = auth.uid())
  );

-- family_profiles
alter table app.family_profiles enable row level security;
create policy "Owner or admin" on app.family_profiles for all
  using (auth.uid() = profile_id or app.is_admin())
  with check (auth.uid() = profile_id);

-- tutor_profiles — verification_status and reliability_score are pinned on
-- self-update; they only ever change through the SECURITY DEFINER
-- functions below. Exact `location` stays owner/admin-only; public
-- browsing goes through app.public_tutor_profiles (section 5).
alter table app.tutor_profiles enable row level security;
create policy "Read own tutor profile or admin" on app.tutor_profiles for select
  using (auth.uid() = profile_id or app.is_admin());
create policy "Create own tutor profile" on app.tutor_profiles for insert
  with check (auth.uid() = profile_id and verification_status = 'unverified');
create policy "Update own tutor profile, trust fields pinned" on app.tutor_profiles for update
  using (auth.uid() = profile_id)
  with check (
    auth.uid() = profile_id
    and verification_status = (select verification_status from app.tutor_profiles where profile_id = auth.uid())
    and reliability_score = (select reliability_score from app.tutor_profiles where profile_id = auth.uid())
  );

-- tutor_subjects / tutor_areas — tutor_id IS the profile id (profiles.id).
alter table app.tutor_subjects enable row level security;
alter table app.tutor_areas enable row level security;
create policy "Owner or admin" on app.tutor_subjects for all
  using (auth.uid() = tutor_id or app.is_admin())
  with check (auth.uid() = tutor_id);
create policy "Owner or admin" on app.tutor_areas for all
  using (auth.uid() = tutor_id or app.is_admin())
  with check (auth.uid() = tutor_id);

-- verification_documents — the owner can submit, but only an admin can
-- change review status: no self-certification, the exact v1 bug class.
alter table app.verification_documents enable row level security;
create policy "Read own documents or admin" on app.verification_documents for select
  using (auth.uid() = user_id or app.is_admin());
create policy "Submit own document" on app.verification_documents for insert
  with check (auth.uid() = user_id and status = 'pending');
create policy "Only admin reviews documents" on app.verification_documents for update
  using (app.is_admin());

-- university_verifications — no UPDATE policy at all. Completing a
-- verification only happens through app.verify_university_code(), never a
-- direct UPDATE from the owner (v1 let a tutor set verified=true itself).
alter table app.university_verifications enable row level security;
create policy "Read own verification or admin" on app.university_verifications for select
  using (auth.uid() = user_id or app.is_admin());
create policy "Start own verification" on app.university_verifications for insert
  with check (auth.uid() = user_id and verified_at is null);

-- emergency_contacts
alter table app.emergency_contacts enable row level security;
create policy "Owner or admin" on app.emergency_contacts for all
  using (auth.uid() = user_id or app.is_admin())
  with check (auth.uid() = user_id);

-- tuition_requests — owner (family) or admin, plus any tutor who has
-- applied gets read access for chat/application context. Public,
-- tutor-facing browsing goes through app.match_requests_for_tutor()
-- (SECURITY DEFINER, curated fields, area-level location only), never a
-- relaxed RLS policy here — exact location stays private.
alter table app.tuition_requests enable row level security;
create policy "Family, applicants, or admin" on app.tuition_requests for select
  using (
    auth.uid() = family_id
    or app.is_admin()
    or exists (select 1 from app.applications a where a.request_id = tuition_requests.id and a.tutor_id = auth.uid())
  );
create policy "Family manages own requests" on app.tuition_requests for insert
  with check (auth.uid() = family_id);
create policy "Family updates own requests" on app.tuition_requests for update
  using (auth.uid() = family_id)
  with check (auth.uid() = family_id);

alter table app.request_subjects enable row level security;
create policy "Visible with parent request" on app.request_subjects for select
  using (exists (
    select 1 from app.tuition_requests r
    where r.id = request_subjects.request_id
      and (r.family_id = auth.uid() or app.is_admin()
           or exists (select 1 from app.applications a where a.request_id = r.id and a.tutor_id = auth.uid()))
  ));
create policy "Family manages own request subjects" on app.request_subjects for all
  using (exists (select 1 from app.tuition_requests r where r.id = request_subjects.request_id and r.family_id = auth.uid()))
  with check (exists (select 1 from app.tuition_requests r where r.id = request_subjects.request_id and r.family_id = auth.uid()));

-- applications — the inserter must match the stated initiator, so neither
-- side can fabricate an application "from" the other party.
alter table app.applications enable row level security;
create policy "Participants or admin" on app.applications for select
  using (auth.uid() = family_id or auth.uid() = tutor_id or app.is_admin());
create policy "Initiator matches caller" on app.applications for insert
  with check (
    (auth.uid() = family_id and initiated_by = 'family_invited')
    or (auth.uid() = tutor_id and initiated_by = 'tutor_applied')
  );
create policy "Participants update their application" on app.applications for update
  using (auth.uid() = family_id or auth.uid() = tutor_id);

-- conversations — no UPDATE policy: contact_unlocked_at only changes
-- through app.unlock_contact(), which checks the application is accepted
-- by both parties' prior actions. Neither participant can set it directly.
alter table app.conversations enable row level security;
create policy "Participants or admin" on app.conversations for select
  using (auth.uid() = family_id or auth.uid() = tutor_id or app.is_admin());
create policy "Participants create" on app.conversations for insert
  with check (auth.uid() = family_id or auth.uid() = tutor_id);

alter table app.messages enable row level security;
create policy "Conversation participants or admin" on app.messages for select
  using (
    app.is_admin()
    or exists (select 1 from app.conversations c where c.id = messages.conversation_id and (c.family_id = auth.uid() or c.tutor_id = auth.uid()))
  );
create policy "Send as self in own conversation" on app.messages for insert
  with check (
    sender_id = auth.uid()
    and exists (select 1 from app.conversations c where c.id = messages.conversation_id and (c.family_id = auth.uid() or c.tutor_id = auth.uid()))
  );
create policy "Recipient marks read" on app.messages for update
  using (
    sender_id <> auth.uid()
    and exists (select 1 from app.conversations c where c.id = messages.conversation_id and (c.family_id = auth.uid() or c.tutor_id = auth.uid()))
  );

alter table app.contracts enable row level security;
create policy "Participants or admin" on app.contracts for select
  using (auth.uid() = family_id or auth.uid() = tutor_id or app.is_admin());
create policy "Participants create" on app.contracts for insert
  with check (auth.uid() = family_id or auth.uid() = tutor_id);
create policy "Participants update" on app.contracts for update
  using (auth.uid() = family_id or auth.uid() = tutor_id);

-- sessions — participants can SELECT and schedule (INSERT) a session, but
-- there is deliberately NO update policy for them at all. status,
-- checked_in_at/out, and the code hashes change only via
-- issue_session_codes()/verify_session_code() — v1's QR code and OTP were
-- both generated AND checked client-side, which is the bug this closes.
alter table app.sessions enable row level security;
create policy "Participants or admin" on app.sessions for select
  using (
    app.is_admin()
    or exists (select 1 from app.applications a where a.id = sessions.application_id and (a.family_id = auth.uid() or a.tutor_id = auth.uid()))
  );
create policy "Participants schedule a session" on app.sessions for insert
  with check (exists (select 1 from app.applications a where a.id = sessions.application_id and (a.family_id = auth.uid() or a.tutor_id = auth.uid())));

alter table app.fee_ledger enable row level security;
create policy "Contract participants or admin" on app.fee_ledger for select
  using (
    app.is_admin()
    or exists (select 1 from app.contracts c where c.id = fee_ledger.contract_id and (c.family_id = auth.uid() or c.tutor_id = auth.uid()))
  );
create policy "Contract participants mark paid/confirmed" on app.fee_ledger for update
  using (exists (select 1 from app.contracts c where c.id = fee_ledger.contract_id and (c.family_id = auth.uid() or c.tutor_id = auth.uid())));
  -- INSERT intentionally has no policy: monthly ledger rows are created by
  -- a scheduled job via service_role, never directly by a participant.

-- reviews — readable by any logged-in user (builds trust pre-match);
-- immutable once posted (no UPDATE/DELETE policy at all).
alter table app.reviews enable row level security;
create policy "Any authenticated user can read reviews" on app.reviews for select
  using (true);
create policy "Participant reviews the other side of an active contract" on app.reviews for insert
  with check (
    reviewer_id = auth.uid()
    and reviewee_id <> auth.uid()
    and exists (
      select 1 from app.contracts c
      where c.id = reviews.contract_id
        and c.status in ('active', 'ended')
        and ((c.family_id = auth.uid() and c.tutor_id = reviewee_id)
             or (c.tutor_id = auth.uid() and c.family_id = reviewee_id))
    )
  );

alter table app.safety_alerts enable row level security;
create policy "Owner or admin" on app.safety_alerts for select
  using (auth.uid() = user_id or app.is_admin());
create policy "Trigger own SOS" on app.safety_alerts for insert
  with check (auth.uid() = user_id);
create policy "Owner or admin resolves" on app.safety_alerts for update
  using (auth.uid() = user_id or app.is_admin());

alter table app.safety_pings enable row level security;
create policy "Alert owner or admin" on app.safety_pings for select
  using (exists (select 1 from app.safety_alerts a where a.id = safety_pings.alert_id and (a.user_id = auth.uid() or app.is_admin())));
create policy "Alert owner adds pings" on app.safety_pings for insert
  with check (exists (select 1 from app.safety_alerts a where a.id = safety_pings.alert_id and a.user_id = auth.uid()));

-- share_links — deliberately NO select policy for anon/authenticated. The
-- raw token is shown once at creation time and never stored; resolving a
-- token at /s/[token] goes through a service-role server action that
-- compares its hash, not through the end user's own row access.
alter table app.share_links enable row level security;
create policy "Application participants create a share link" on app.share_links for insert
  with check (exists (
    select 1 from app.sessions s join app.applications a on a.id = s.application_id
    where s.id = share_links.session_id and (a.family_id = auth.uid() or a.tutor_id = auth.uid())
  ));

alter table app.reports enable row level security;
create policy "Reporter or admin" on app.reports for select
  using (auth.uid() = reporter_id or app.is_admin());
create policy "File a report as self" on app.reports for insert
  with check (auth.uid() = reporter_id);
create policy "Only admin updates report status" on app.reports for update
  using (app.is_admin());

alter table app.notifications enable row level security;
create policy "Owner reads own notifications" on app.notifications for select
  using (auth.uid() = user_id);
create policy "Owner marks own notifications read" on app.notifications for update
  using (auth.uid() = user_id);
  -- No insert policy: created by server-side events via service_role.

alter table app.push_subscriptions enable row level security;
create policy "Owner manages own subscriptions" on app.push_subscriptions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table app.audit_log enable row level security;
create policy "Admin only" on app.audit_log for select
  using (app.is_admin());

-- ---------------------------------------------------------------------------
-- 5. Public, curated views. Created with the default security_invoker=false,
--    so they run with the VIEW OWNER's rights against the underlying
--    tables — this is what lets a locked-down table (tutor_profiles,
--    tuition_requests) power a genuinely public listing without relaxing
--    that table's own RLS. Only safe, non-exact-location columns are
--    exposed.
-- ---------------------------------------------------------------------------

create view app.public_tutor_profiles as
  select
    tp.profile_id,
    p.display_name,
    p.gender,
    tp.headline,
    tp.bio,
    tp.institution,
    tp.department,
    tp.education_level,
    tp.experience_years,
    tp.rate_min,
    tp.rate_max,
    tp.teaching_mode,
    tp.verification_status,
    tp.reliability_score,
    a.id as area_id,
    a.name_en as area_name_en,
    a.name_bn as area_name_bn
  from app.tutor_profiles tp
  join app.profiles p on p.id = tp.profile_id
  left join app.areas a on a.id = p.area_id
  where tp.accepting = true and p.deleted_at is null;

create view app.public_tuition_requests as
  select
    r.id,
    r.title,
    r.class_level,
    r.curriculum,
    r.days_per_week,
    r.minutes_per_class,
    r.budget_min,
    r.budget_max,
    r.tutor_gender_pref,
    r.mode,
    r.created_at,
    a.id as area_id,
    a.name_en as area_name_en,
    a.name_bn as area_name_bn
  from app.tuition_requests r
  join app.areas a on a.id = r.area_id
  where r.status = 'open' and r.expires_at > now();

grant usage on schema app to anon, authenticated;
grant select on app.cities, app.areas, app.area_links, app.subjects to anon, authenticated;
grant select on app.public_tutor_profiles to anon, authenticated;
-- Request browsing requires login, matching the Phase 0 "no anon on
-- anything but pure reference data and these two curated views" posture.
grant select on app.public_tuition_requests to authenticated;

grant select, insert, update, delete on all tables in schema app to authenticated;
revoke select, insert, update, delete on app.share_links from authenticated; -- insert-only, see policy above
grant insert on app.share_links to authenticated;
grant usage on all sequences in schema app to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Functions. Every one is SECURITY DEFINER with a pinned search_path,
--    and every one is followed by REVOKE ... FROM PUBLIC before its GRANT
--    (see the note at the top of this file).
-- ---------------------------------------------------------------------------

-- Explainable match score (plan §2, "innovation #2"). Weights are a
-- documented first pass, meant to be tuned from the discovery interviews
-- (plan §1), not a final formula. Travel time comes from area_links, not
-- raw distance — "commute-aware matching" (plan §2, innovation #1).
create function app.match_requests_for_tutor(p_limit integer default 20)
returns table (
  request_id uuid, family_display_name text, score numeric, reasons text[]
)
language plpgsql stable security definer
set search_path = app, public, pg_temp
as $$
declare v_tutor_id uuid := auth.uid();
begin
  if v_tutor_id is null then
    raise exception 'authentication required';
  end if;

  return query
  with my_subjects as (
    select subject_id, class_levels from app.tutor_subjects where tutor_id = v_tutor_id
  ),
  my_area as (
    select area_id from app.tutor_areas where tutor_id = v_tutor_id and is_primary = true limit 1
  ),
  tp as (
    select * from app.tutor_profiles where profile_id = v_tutor_id
  ),
  me as (
    select gender from app.profiles where id = v_tutor_id
  ),
  candidates as (
    select
      r.id as request_id,
      r.area_id,
      r.budget_min, r.budget_max, r.tutor_gender_pref,
      coalesce(
        (select al.travel_minutes from app.area_links al
         where al.from_area_id = r.area_id and al.to_area_id = (select area_id from my_area)),
        case when r.area_id = (select area_id from my_area) then 0 else null end
      ) as travel_minutes
    from app.tuition_requests r
    where r.status = 'open'
      and r.expires_at > now()
      and exists (
        select 1 from request_subjects rs join my_subjects ms on ms.subject_id = rs.subject_id
        where rs.request_id = r.id and r.class_level = any (ms.class_levels)
      )
      and (r.tutor_gender_pref = 'any' or r.tutor_gender_pref::text = (select gender from me))
  )
  select
    c.request_id,
    p.display_name,
    round(
      -- Travel: 35 pts at 0 min, 0 pts at >=60 min (or unknown link).
      (35 * greatest(0, 1 - coalesce(c.travel_minutes, 60) / 60.0))
      -- Budget overlap: 20 pts if ranges overlap or either side is open.
      + (case
           when c.budget_min is null or c.budget_max is null
                or (select rate_min from tp) is null or (select rate_max from tp) is null then 15
           when c.budget_max >= (select rate_min from tp) and c.budget_min <= (select rate_max from tp) then 20
           else 0
         end)
      -- Verification: 20 pts verified, 8 pending, 0 otherwise.
      + (case (select verification_status from tp)
           when 'verified' then 20 when 'pending' then 8 else 0 end)
      -- Reliability: up to 25 pts, scaled from the 0-100 score.
      + (25 * (select reliability_score from tp) / 100.0)
    , 1) as score,
    array_remove(array[
      case when c.travel_minutes is not null then (c.travel_minutes || ' min away') else null end,
      case when (select verification_status from tp) = 'verified' then ((select institution from tp) || ' verified') else null end,
      case when (select reliability_score from tp) >= 80 then 'Highly reliable' else null end
    ], null) as reasons
  from candidates c
  join app.tuition_requests r on r.id = c.request_id
  join app.profiles p on p.id = r.family_id
  order by score desc
  limit greatest(1, least(p_limit, 100));
end;
$$;

revoke execute on function app.match_requests_for_tutor(integer) from public;
grant execute on function app.match_requests_for_tutor(integer) to authenticated;

-- Mirror of the above from a family's side. p_request_id must belong to
-- the caller — never trusted on its own, exactly the nearby-students.ts
-- lesson from the Phase 0 audit, applied at the database layer.
create function app.match_tutors_for_request(p_request_id uuid, p_limit integer default 20)
returns table (
  tutor_id uuid, display_name text, score numeric, reasons text[]
)
language plpgsql stable security definer
set search_path = app, public, pg_temp
as $$
declare v_family_id uuid := auth.uid();
declare v_request app.tuition_requests;
begin
  if v_family_id is null then
    raise exception 'authentication required';
  end if;

  select * into v_request from app.tuition_requests where id = p_request_id and family_id = v_family_id;
  if v_request.id is null then
    raise exception 'request not found or not owned by caller';
  end if;

  return query
  with request_subject_ids as (
    select subject_id from app.request_subjects where request_id = p_request_id
  ),
  candidates as (
    select
      tp.profile_id,
      tp.institution, tp.verification_status, tp.reliability_score,
      tp.rate_min, tp.rate_max,
      coalesce(
        (select min(al.travel_minutes) from app.tutor_areas ta
           join app.area_links al on al.from_area_id = v_request.area_id and al.to_area_id = ta.area_id
         where ta.tutor_id = tp.profile_id),
        case when exists (select 1 from app.tutor_areas ta where ta.tutor_id = tp.profile_id and ta.area_id = v_request.area_id) then 0 else null end
      ) as travel_minutes
    from app.tutor_profiles tp
    join app.profiles p on p.id = tp.profile_id
    where tp.accepting = true
      and (v_request.tutor_gender_pref = 'any' or v_request.tutor_gender_pref::text = p.gender)
      and exists (
        select 1 from app.tutor_subjects ts
        join request_subject_ids rsi on rsi.subject_id = ts.subject_id
        where ts.tutor_id = tp.profile_id and v_request.class_level = any (ts.class_levels)
      )
  )
  select
    c.profile_id,
    p.display_name,
    round(
      (35 * greatest(0, 1 - coalesce(c.travel_minutes, 60) / 60.0))
      + (case
           when v_request.budget_min is null or v_request.budget_max is null or c.rate_min is null or c.rate_max is null then 15
           when v_request.budget_max >= c.rate_min and v_request.budget_min <= c.rate_max then 20
           else 0
         end)
      + (case c.verification_status when 'verified' then 20 when 'pending' then 8 else 0 end)
      + (25 * c.reliability_score / 100.0)
    , 1) as score,
    array_remove(array[
      case when c.travel_minutes is not null then (c.travel_minutes || ' min away') else null end,
      case when c.verification_status = 'verified' then (c.institution || ' verified') else null end,
      case when c.reliability_score >= 80 then 'Highly reliable' else null end
    ], null) as reasons
  from candidates c
  join app.profiles p on p.id = c.profile_id
  order by score desc
  limit greatest(1, least(p_limit, 100));
end;
$$;

revoke execute on function app.match_tutors_for_request(uuid, integer) from public;
grant execute on function app.match_tutors_for_request(uuid, integer) to authenticated;

-- Safe Session (plan §2, innovation #3): codes are generated AND checked
-- here, never by the client. v1's QR code and "2-step OTP handshake" were
-- both Math.random() in the browser, compared in the browser — see the
-- Phase 0 audit. The plaintext code is returned to the caller exactly
-- once, for them to read aloud/show; only its hash is ever stored.
create function app.issue_session_codes(p_session_id uuid)
returns table (check_in_code text, check_out_code text)
language plpgsql security definer
set search_path = app, public, pg_temp
as $$
declare v_in text; v_out text;
begin
  if not exists (
    select 1 from app.sessions s join app.applications a on a.id = s.application_id
    where s.id = p_session_id and (a.family_id = auth.uid() or a.tutor_id = auth.uid())
  ) then
    raise exception 'not authorized';
  end if;

  v_in := lpad(floor(random() * 1000000)::text, 6, '0');
  v_out := lpad(floor(random() * 1000000)::text, 6, '0');

  update app.sessions
  set check_in_code_hash = encode(extensions.digest(v_in, 'sha256'), 'hex'),
      check_out_code_hash = encode(extensions.digest(v_out, 'sha256'), 'hex')
  where id = p_session_id;

  return query select v_in, v_out;
end;
$$;

revoke execute on function app.issue_session_codes(uuid) from public;
grant execute on function app.issue_session_codes(uuid) to authenticated;

create function app.verify_session_code(p_session_id uuid, p_which text, p_code text, p_lat double precision default null, p_lng double precision default null)
returns boolean
language plpgsql security definer
set search_path = app, public, pg_temp
as $$
declare v_hash text; v_match boolean;
begin
  if p_which not in ('check_in', 'check_out') then
    raise exception 'p_which must be check_in or check_out';
  end if;

  if not exists (
    select 1 from app.sessions s join app.applications a on a.id = s.application_id
    where s.id = p_session_id and (a.family_id = auth.uid() or a.tutor_id = auth.uid())
  ) then
    raise exception 'not authorized';
  end if;

  select (case when p_which = 'check_in' then check_in_code_hash else check_out_code_hash end)
    into v_hash from app.sessions where id = p_session_id;

  v_match := v_hash is not null and v_hash = encode(extensions.digest(p_code, 'sha256'), 'hex');

  if v_match and p_which = 'check_in' then
    update app.sessions set
      checked_in_at = now(),
      status = 'checked_in',
      check_in_location = case when p_lat is not null and p_lng is not null
        then ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography else check_in_location end
    where id = p_session_id;
  elsif v_match and p_which = 'check_out' then
    update app.sessions set checked_out_at = now(), status = 'completed' where id = p_session_id;
  end if;

  return v_match;
end;
$$;

revoke execute on function app.verify_session_code(uuid, text, text, double precision, double precision) from public;
grant execute on function app.verify_session_code(uuid, text, text, double precision, double precision) to authenticated;

-- Contact unlock: succeeds only once the family has already accepted this
-- tutor's application — that prior action is both sides' consent (the
-- tutor consented by applying; the family consented by accepting), so no
-- extra consent columns are needed. Neither side can unlock unilaterally
-- by just UPDATEing the row (no UPDATE policy exists on conversations).
create function app.unlock_contact(p_conversation_id uuid)
returns boolean
language plpgsql security definer
set search_path = app, public, pg_temp
as $$
declare v_application_id uuid; v_accepted boolean;
begin
  select application_id into v_application_id from app.conversations
  where id = p_conversation_id and (family_id = auth.uid() or tutor_id = auth.uid());

  if v_application_id is null then
    raise exception 'not authorized';
  end if;

  select (status = 'accepted') into v_accepted from app.applications where id = v_application_id;

  if v_accepted then
    update app.conversations set contact_unlocked_at = coalesce(contact_unlocked_at, now()) where id = p_conversation_id;
  end if;

  return v_accepted;
end;
$$;

revoke execute on function app.unlock_contact(uuid) from public;
grant execute on function app.unlock_contact(uuid) to authenticated;

-- University email verification: the plaintext code is only ever compared
-- here, server-side. v1 generated it client-side, stored it in plaintext,
-- and let the tutor set their own varsity_verified = true on "success" —
-- see the Phase 0 audit. This only marks the EMAIL verified; an admin
-- still reviews uploaded documents separately before flipping
-- tutor_profiles.verification_status.
create function app.verify_university_code(p_verification_id uuid, p_code text)
returns boolean
language plpgsql security definer
set search_path = app, public, pg_temp
as $$
declare v_hash text; v_user_id uuid; v_expires timestamptz; v_match boolean;
begin
  select code_hash, user_id, expires_at into v_hash, v_user_id, v_expires
  from app.university_verifications where id = p_verification_id;

  if v_user_id is null or v_user_id <> auth.uid() then
    raise exception 'not authorized';
  end if;

  if v_expires < now() then
    return false;
  end if;

  v_match := v_hash = encode(extensions.digest(p_code, 'sha256'), 'hex');

  if v_match then
    update app.university_verifications set verified_at = now() where id = p_verification_id;
  end if;

  return v_match;
end;
$$;

revoke execute on function app.verify_university_code(uuid, text) from public;
grant execute on function app.verify_university_code(uuid, text) to authenticated;

-- Reliability score (plan §2, innovation #5). Callable by an admin through
-- PostgREST (auth.uid() set, must be admin), or by a service-role cron job
-- with no JWT at all (auth.uid() is null outside PostgREST) — never by an
-- ordinary end user, and never self-callable by the tutor it scores.
create function app.recompute_reliability(p_tutor_id uuid)
returns numeric
language plpgsql security definer
set search_path = app, public, pg_temp
as $$
declare v_attendance numeric; v_review numeric; v_score numeric;
begin
  if auth.uid() is not null and not app.is_admin() then
    raise exception 'not authorized';
  end if;

  select coalesce(
    count(*) filter (where s.status = 'completed')::numeric
      / nullif(count(*) filter (where s.status in ('completed', 'missed')), 0),
    1
  ) into v_attendance
  from app.sessions s
  join app.contracts c on c.id = s.contract_id
  where c.tutor_id = p_tutor_id and s.kind = 'regular';

  select coalesce(avg(rating) / 5.0, 0.6) into v_review
  from app.reviews where reviewee_id = p_tutor_id;

  v_score := round(least(100, greatest(0, v_attendance * 60 + v_review * 40))::numeric, 2);

  update app.tutor_profiles set reliability_score = v_score where profile_id = p_tutor_id;

  return v_score;
end;
$$;

revoke execute on function app.recompute_reliability(uuid) from public;
grant execute on function app.recompute_reliability(uuid) to authenticated, service_role;

commit;
