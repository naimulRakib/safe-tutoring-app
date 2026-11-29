-- Removes the v1 (original app) objects from the `public` schema.
-- Applied 2026-11-29 after the student/tutor portals moved to the `app` schema.
-- A verified data backup was taken first (outside the repo). This list is
-- explicit on purpose: no DROP SCHEMA, and no CASCADE, so anything that still
-- depended on these objects would make the statement fail instead of being
-- dropped silently.

drop view public.tuition_jobs_public;

-- Order matters, and there is no CASCADE to paper over it:
--   1. functions that RETURN a table's row type must go before that table;
--   2. the tables;
--   3. functions that tables' policies or triggers call go last (the policies
--      and triggers vanish with the tables): is_admin, get_user_role,
--      owns_tutor_profile (policies); generate_meeting_otp,
--      generate_session_codes (triggers on appointments).
drop function
  public.get_exact_student_locations(),
  public.get_jobs_for_tutor_zone(uuid),
  public.get_map_pins(text),
  public.get_nearby_students(double precision, double precision, double precision),
  public.get_nearby_tutors(double precision, double precision, double precision, text),
  public.get_nearby_tutors_by_zone(uuid, double precision, double precision),
  public.get_smart_matches_for_student(uuid, text, double precision, double precision),
  public.get_smart_matches_for_tutor(uuid, double precision, double precision),
  public.get_students_for_tutor_zone(uuid),
  public.get_tutors_by_area_match(text, double precision, double precision),
  public.increment_views(uuid),
  public.match_tutors(vector, double precision, double precision, double precision, double precision),
  public.nearby_tutors(double precision, double precision, double precision, text),
  public.search_jobs_nearby(double precision, double precision, double precision, uuid),
  public.search_jobs_nearby(double precision, double precision, double precision, text),
  public.search_tutors_nearby(double precision, double precision, double precision, text),
  public.set_tutor_location(uuid, double precision, double precision);

drop table
  public.applications, public.appointments, public.attendance_logs, public.contracts,
  public.job_applications, public.links, public.messages, public.profiles,
  public.reports, public.reviews, public.safety_alerts, public.students,
  public.tuition_jobs, public.tutor_ai_ranking, public.tutors, public.verification_codes;

drop function
  public.get_user_role(), public.is_admin(), public.owns_tutor_profile(uuid),
  public.generate_meeting_otp(), public.generate_session_codes();
