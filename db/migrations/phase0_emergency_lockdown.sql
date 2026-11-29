-- Phase 0: Emergency lockdown of the live ScholarGrid database.
-- Applied 2026-11-29. See docs/legacy-sql/phase0_snapshot_before_lockdown.sql
-- for the exact state (policies, grants, function bodies, bucket flags)
-- this replaces, in case anything here needs to be rolled back.
--
-- What this fixes (all reachable today with only the public anon key):
--   1. appointments/contracts/reports/links have RLS disabled -> readable
--      and writable by anyone, including session OTPs and GPS points.
--   2. safety_alerts and attendance_logs have "public"/"true" policies
--      that let anyone read SOS locations and forge attendance.
--   3. The `documents` and `tutor_docs` storage buckets are public, and
--      their SELECT policies are also open to the `public` role, so NID /
--      ID card / CV uploads are fetchable by anyone with the URL.
--   4. search_tutors_nearby and 13 other spatial RPCs are granted to
--      `anon`, so they're callable over the REST API with no login at all.
--   5. set_tutor_location has no ownership check: any authenticated user
--      can move any tutor's location.

begin;

-- ---------------------------------------------------------------------------
-- 1. Enable RLS on tables that had none, with owner-scoped policies so the
--    current working features (appointments, contracts) keep working for
--    their actual owners and nobody else.
-- ---------------------------------------------------------------------------

alter table public.appointments enable row level security;

create policy "Participants can view their appointment"
  on public.appointments for select
  using (exists (
    select 1 from public.applications a
    where a.id = appointments.application_id
      and (a.sender_id = auth.uid() or a.receiver_id = auth.uid())
  ));

create policy "Participants can update their appointment"
  on public.appointments for update
  using (exists (
    select 1 from public.applications a
    where a.id = appointments.application_id
      and (a.sender_id = auth.uid() or a.receiver_id = auth.uid())
  ));

create policy "Participants can create their appointment"
  on public.appointments for insert
  with check (exists (
    select 1 from public.applications a
    where a.id = appointments.application_id
      and (a.sender_id = auth.uid() or a.receiver_id = auth.uid())
  ));

alter table public.contracts enable row level security;

create policy "Participants can view their contract"
  on public.contracts for select
  using (auth.uid() = student_id or auth.uid() = tutor_id);

create policy "Participants can update their contract"
  on public.contracts for update
  using (auth.uid() = student_id or auth.uid() = tutor_id);

create policy "Participants can create their contract"
  on public.contracts for insert
  with check (auth.uid() = student_id or auth.uid() = tutor_id);

alter table public.reports enable row level security;

create policy "Reporters can file a report"
  on public.reports for insert
  with check (auth.uid() = reporter_id);

create policy "Reporters can view their own reports"
  on public.reports for select
  using (auth.uid() = reporter_id);

create policy "Admins can view all reports"
  on public.reports for select
  using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  ));

-- `links` has no application code using it today. Lock it fully (no
-- policies) rather than guess at an owner model for an unused table.
alter table public.links enable row level security;

-- ---------------------------------------------------------------------------
-- 2. Replace the "public"/"true" policies on safety_alerts and
--    attendance_logs. Keep the real owner- and admin-scoped policies.
-- ---------------------------------------------------------------------------

drop policy if exists "Admin View All" on public.safety_alerts;           -- was: authenticated, USING (true) -- not actually admin-scoped
drop policy if exists "Allow Public Read Alerts" on public.safety_alerts; -- was: public, USING (true)
drop policy if exists "Allow View Alerts" on public.safety_alerts;        -- was: authenticated, USING (true)
-- Kept as-is: "Admin can view all safety alerts" (real role=admin check),
-- "Users manage own safety alerts" (auth.uid() = user_id),
-- "Allow Update Live Trace" (auth.uid() = user_id),
-- "Allow Insert Panic" (authenticated insert).

drop policy if exists "Public Read Attendance" on public.attendance_logs;  -- was: public, USING (true)
drop policy if exists "Public Write Attendance" on public.attendance_logs; -- was: public, WITH CHECK (true)

create policy "Participants can view attendance"
  on public.attendance_logs for select
  using (exists (
    select 1 from public.contracts c
    where c.id = attendance_logs.contract_id
      and (c.student_id = auth.uid() or c.tutor_id = auth.uid())
  ));

create policy "Participants can log attendance"
  on public.attendance_logs for insert
  with check (exists (
    select 1 from public.contracts c
    where c.id = attendance_logs.contract_id
      and (c.student_id = auth.uid() or c.tutor_id = auth.uid())
  ));

-- ---------------------------------------------------------------------------
-- 3. Storage: make the buckets private and remove the "public" SELECT
--    policies. A public Supabase bucket is served unauthenticated at
--    /storage/v1/object/public/<bucket>/<path> regardless of RLS, so the
--    bucket flag has to flip too, not just the policies.
-- ---------------------------------------------------------------------------

update storage.buckets set public = false where id in ('documents', 'tutor_docs');

drop policy if exists "Allow Public Viewing" on storage.objects; -- tutor_docs, public, USING (true)
drop policy if exists "Allow public read" on storage.objects;    -- tutor_docs, public, USING (true)
drop policy if exists "Public Access" on storage.objects;        -- documents, public, USING (true)
drop policy if exists "Public read docs" on storage.objects;     -- documents, public, USING (true)

-- Owner-only read, matching the existing owner-only upload/delete policies
-- (storage.foldername(name))[1] = auth.uid()::text).
create policy "Owner can read own documents"
  on storage.objects for select
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- tutor_docs has no code path at all today; no read policy is added, so it
-- is fully locked until Phase 3 defines what it's for.

-- ---------------------------------------------------------------------------
-- 4. Revoke anonymous access to every spatial/search RPC. These are called
--    by the app only after login; closing `anon` removes the unauthenticated
--    REST endpoint without touching the authenticated/service_role paths.
--
--    IMPORTANT: every one of these functions was ALSO granted EXECUTE to
--    the PUBLIC pseudo-role (visible as the bare `=X/postgres` entry in
--    pg_proc.proacl — this is Postgres's default grant on function
--    creation unless explicitly revoked). PUBLIC is inherited by every
--    real role, `anon` included, so `REVOKE ... FROM anon` alone is a
--    no-op: has_function_privilege('anon', ...) still returns true via
--    PUBLIC. Both revokes are required.
-- ---------------------------------------------------------------------------

revoke execute on function public.search_tutors_nearby(double precision, double precision, double precision, text) from anon, public;
revoke execute on function public.search_jobs_nearby(double precision, double precision, double precision, text) from anon, public;
revoke execute on function public.search_jobs_nearby(double precision, double precision, double precision, uuid) from anon, public;
revoke execute on function public.set_tutor_location(uuid, double precision, double precision) from anon, public;
revoke execute on function public.get_smart_matches_for_tutor(uuid, double precision, double precision) from anon, public;
revoke execute on function public.get_smart_matches_for_student(uuid, text, double precision, double precision) from anon, public;
revoke execute on function public.get_students_for_tutor_zone(uuid) from anon, public;
revoke execute on function public.get_jobs_for_tutor_zone(uuid) from anon, public;
revoke execute on function public.get_nearby_tutors(double precision, double precision, double precision, text) from anon, public;
revoke execute on function public.get_nearby_students(double precision, double precision, double precision) from anon, public;
revoke execute on function public.nearby_tutors(double precision, double precision, double precision, text) from anon, public;
revoke execute on function public.get_tutors_by_area_match(text, double precision, double precision) from anon, public;
revoke execute on function public.get_nearby_tutors_by_zone(uuid, double precision, double precision) from anon, public;
revoke execute on function public.get_map_pins(text) from anon, public;
revoke execute on function public.get_exact_student_locations() from anon, public;

-- Re-grant EXECUTE to authenticated explicitly, since revoking FROM PUBLIC
-- also removes the implicit privilege every normal role was getting
-- through PUBLIC — the app's logged-in flows must keep working.
grant execute on function public.search_tutors_nearby(double precision, double precision, double precision, text) to authenticated;
grant execute on function public.search_jobs_nearby(double precision, double precision, double precision, text) to authenticated;
grant execute on function public.search_jobs_nearby(double precision, double precision, double precision, uuid) to authenticated;
grant execute on function public.set_tutor_location(uuid, double precision, double precision) to authenticated;
grant execute on function public.get_smart_matches_for_tutor(uuid, double precision, double precision) to authenticated;
grant execute on function public.get_smart_matches_for_student(uuid, text, double precision, double precision) to authenticated;
grant execute on function public.get_students_for_tutor_zone(uuid) to authenticated;
grant execute on function public.get_jobs_for_tutor_zone(uuid) to authenticated;
grant execute on function public.get_nearby_tutors(double precision, double precision, double precision, text) to authenticated;
grant execute on function public.get_nearby_students(double precision, double precision, double precision) to authenticated;
grant execute on function public.nearby_tutors(double precision, double precision, double precision, text) to authenticated;
grant execute on function public.get_tutors_by_area_match(text, double precision, double precision) to authenticated;
grant execute on function public.get_nearby_tutors_by_zone(uuid, double precision, double precision) to authenticated;
grant execute on function public.get_map_pins(text) to authenticated;
grant execute on function public.get_exact_student_locations() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Fix set_tutor_location so only the tutor themself can move their pin.
--    (Same SQL body as before, with one added ownership condition.)
-- ---------------------------------------------------------------------------

create or replace function public.set_tutor_location(tutor_id uuid, lat double precision, lng double precision)
returns void
language sql
security definer
set search_path to 'public'
as $function$
  update tutors
  set location = ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
  where id = tutor_id
    and tutor_id = auth.uid();
$function$;

commit;
