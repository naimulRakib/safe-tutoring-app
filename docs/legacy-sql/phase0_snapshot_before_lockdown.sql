-- Snapshot of live policies/grants/buckets before Phase 0 lockdown (2026-11-29T05:03:05.736Z)
-- Use to roll back individual items if needed.

CREATE POLICY "Public Read Attendance" ON public.attendance_logs AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Public Write Attendance" ON public.attendance_logs AS PERMISSIVE FOR INSERT TO public WITH CHECK (true);
CREATE POLICY "Allow Insert Own Profile" ON public.profiles AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((auth.uid() = id));
CREATE POLICY "Allow Read All Profiles" ON public.profiles AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow Update Own Profile" ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING ((auth.uid() = id));
CREATE POLICY "Allow public read access to profiles" ON public.profiles AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Authenticated can create profile" ON public.profiles AS PERMISSIVE FOR INSERT TO public WITH CHECK (((auth.uid() = id) AND (role = ANY (ARRAY['student'::text, 'tutor'::text, 'stranger'::text]))));
CREATE POLICY "Public Read Profiles" ON public.profiles AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Public can view profiles" ON public.profiles AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Public can view verified tutor profiles" ON public.profiles AS PERMISSIVE FOR SELECT TO public USING (((role = 'tutor'::text) AND (id IN ( SELECT t.id
   FROM tutors t
  WHERE ((t.varsity_verified = true) OR (COALESCE(((t.verification ->> 'is_verified'::text))::boolean, false) = true))))));
CREATE POLICY "Public profiles are viewable by everyone." ON public.profiles AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Public read profiles" ON public.profiles AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Self Update Profiles" ON public.profiles AS PERMISSIVE FOR ALL TO authenticated USING ((auth.uid() = id));
CREATE POLICY "Users can create their own profile" ON public.profiles AS PERMISSIVE FOR INSERT TO public WITH CHECK ((auth.uid() = id));
CREATE POLICY "Users can insert their own profile" ON public.profiles AS PERMISSIVE FOR INSERT TO public WITH CHECK ((auth.uid() = id));
CREATE POLICY "Users can insert their own profile." ON public.profiles AS PERMISSIVE FOR INSERT TO public WITH CHECK ((auth.uid() = id));
CREATE POLICY "Users can update own profile" ON public.profiles AS PERMISSIVE FOR UPDATE TO public USING ((auth.uid() = id)) WITH CHECK (((auth.uid() = id) AND (role = ( SELECT p.role
   FROM profiles p
  WHERE (p.id = auth.uid())))));
CREATE POLICY "Users can update own profile." ON public.profiles AS PERMISSIVE FOR UPDATE TO public USING ((auth.uid() = id));
CREATE POLICY "Users can update their own profile" ON public.profiles AS PERMISSIVE FOR UPDATE TO public USING ((auth.uid() = id));
CREATE POLICY "Users can view own profile" ON public.profiles AS PERMISSIVE FOR SELECT TO public USING ((auth.uid() = id));
CREATE POLICY "public_read_policy" ON public.profiles AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "signup_insert_policy" ON public.profiles AS PERMISSIVE FOR INSERT TO public WITH CHECK (true);
CREATE POLICY "user_update_policy" ON public.profiles AS PERMISSIVE FOR UPDATE TO public USING ((auth.uid() = id)) WITH CHECK ((auth.uid() = id));
CREATE POLICY "Admin View All" ON public.safety_alerts AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admin can view all safety alerts" ON public.safety_alerts AS PERMISSIVE FOR SELECT TO public USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'admin'::text)))));
CREATE POLICY "Allow Insert Panic" ON public.safety_alerts AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow Public Read Alerts" ON public.safety_alerts AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Allow Update Live Trace" ON public.safety_alerts AS PERMISSIVE FOR UPDATE TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Allow View Alerts" ON public.safety_alerts AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users manage own safety alerts" ON public.safety_alerts AS PERMISSIVE FOR ALL TO public USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Only students can create student profiles" ON public.students AS PERMISSIVE FOR INSERT TO public WITH CHECK (((auth.uid() = id) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'student'::text))))));
CREATE POLICY "Students manage own record" ON public.students AS PERMISSIVE FOR ALL TO public USING ((auth.uid() = id)) WITH CHECK ((auth.uid() = id));
CREATE POLICY "Admin View All Tutors" ON public.tutors AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Allow Public Read Tutors" ON public.tutors AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Allow individual insert" ON public.tutors AS PERMISSIVE FOR INSERT TO public WITH CHECK ((auth.uid() = id));
CREATE POLICY "Allow individual update" ON public.tutors AS PERMISSIVE FOR UPDATE TO public USING ((auth.uid() = id));
CREATE POLICY "Allow public read access to tutors" ON public.tutors AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Allow tutors to update their own profile" ON public.tutors AS PERMISSIVE FOR UPDATE TO public USING ((auth.uid() = id));
CREATE POLICY "Enable update for users based on id" ON public.tutors AS PERMISSIVE FOR UPDATE TO public USING ((auth.uid() = id));
CREATE POLICY "Only tutors can create tutor profiles" ON public.tutors AS PERMISSIVE FOR INSERT TO public WITH CHECK (((auth.uid() = id) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'tutor'::text))))));
CREATE POLICY "Public Read Tutors" ON public.tutors AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Public can view verified tutors" ON public.tutors AS PERMISSIVE FOR SELECT TO public USING (((varsity_verified = true) OR (COALESCE(((verification ->> 'is_verified'::text))::boolean, false) = true)));
CREATE POLICY "Public read tutors" ON public.tutors AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY "Tutors manage own record" ON public.tutors AS PERMISSIVE FOR ALL TO public USING ((auth.uid() = id)) WITH CHECK ((auth.uid() = id));
CREATE POLICY "Allow authenticated upload" ON public.verification_codes AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow individual read" ON public.verification_codes AS PERMISSIVE FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Allow users to insert their own codes" ON public.verification_codes AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Allow users to read their own codes" ON public.verification_codes AS PERMISSIVE FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Enable insert for all users" ON public.verification_codes AS PERMISSIVE FOR INSERT TO public WITH CHECK (true);
CREATE POLICY "Enable insert for users based on user_id" ON public.verification_codes AS PERMISSIVE FOR INSERT TO public WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Enable select for users based on user_id" ON public.verification_codes AS PERMISSIVE FOR SELECT TO public USING ((auth.uid() = user_id));
CREATE POLICY "Users can insert their own codes" ON public.verification_codes AS PERMISSIVE FOR INSERT TO public WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can read their own codes" ON public.verification_codes AS PERMISSIVE FOR SELECT TO public USING ((auth.uid() = user_id));
CREATE POLICY "Users handle own codes" ON public.verification_codes AS PERMISSIVE FOR ALL TO public USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Allow Authenticated Updates" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING ((bucket_id = 'tutor_docs'::text));
CREATE POLICY "Allow Authenticated Uploads" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((bucket_id = 'tutor_docs'::text));
CREATE POLICY "Allow Public Viewing" ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'tutor_docs'::text));
CREATE POLICY "Allow public read" ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'tutor_docs'::text));
CREATE POLICY "Allow uploads" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((bucket_id = 'tutor_docs'::text));
CREATE POLICY "Authenticated Uploads" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((bucket_id = 'documents'::text));
CREATE POLICY "Owner Updates" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING ((bucket_id = 'documents'::text));
CREATE POLICY "Public Access" ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'documents'::text));
CREATE POLICY "Public read docs" ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'documents'::text));
CREATE POLICY "Users delete own docs" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'documents'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
CREATE POLICY "Users upload own docs" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'documents'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

-- RLS state
-- tutor_ai_ranking: rls=true
-- spatial_ref_sys: rls=false
-- verification_codes: rls=true
-- reports: rls=false
-- tuition_jobs: rls=true
-- job_applications: rls=true
-- tutors: rls=true
-- reviews: rls=true
-- links: rls=false
-- profiles: rls=true
-- contracts: rls=false
-- safety_alerts: rls=true
-- attendance_logs: rls=true
-- applications: rls=true
-- messages: rls=true
-- students: rls=true
-- appointments: rls=false

-- Buckets
UPDATE storage.buckets SET public = true WHERE id = 'tutor_docs';
UPDATE storage.buckets SET public = true WHERE id = 'documents';

-- Function ACLs
-- get_exact_student_locations() acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- get_jobs_for_tutor_zone(p_tutor_id uuid) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- get_map_pins(requesting_role text) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- get_nearby_students(input_lat double precision, input_lng double precision, radius_km double precision) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- get_nearby_tutors(user_lat double precision, user_long double precision, radius_km double precision, search_text text) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- get_nearby_tutors_by_zone(input_student_id uuid, input_lat double precision, input_lng double precision) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- get_smart_matches_for_student(input_student_id uuid, input_area text, input_lat double precision, input_lng double precision) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- get_smart_matches_for_tutor(input_tutor_id uuid, input_lat double precision, input_lng double precision) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- get_students_for_tutor_zone(p_tutor_id uuid) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- get_tutors_by_area_match(input_area text, input_lat double precision, input_lng double precision) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- nearby_tutors(lat double precision, lng double precision, radius_metres double precision, subject_filter text) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- search_jobs_nearby(tutor_lat double precision, tutor_lng double precision, radius_m double precision, subj text) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- search_jobs_nearby(tutor_lat double precision, tutor_lng double precision, radius_m double precision, p_tutor_id uuid) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- search_tutors_nearby(user_lat double precision, user_lng double precision, radius_m double precision, subj text) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres
-- set_tutor_location(tutor_id uuid, lat double precision, lng double precision) acl==X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres

-- Function definitions
CREATE OR REPLACE FUNCTION public.get_exact_student_locations()
 RETURNS TABLE(student_id uuid, student_name text, role text, bio text, lat double precision, lng double precision)
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  RETURN QUERY
  SELECT 
    p.id as student_id,
    p.username as student_name,
    p.role,
    p.bio,
    -- RAW EXACT COORDINATES (No Jitter/Randomness)
    st_y(p.location::geometry) as lat,
    st_x(p.location::geometry) as lng
  FROM profiles p
  WHERE 
    p.role = 'student'
    AND p.location IS NOT NULL; -- Only show students who set a location
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_jobs_for_tutor_zone(p_tutor_id uuid)
 RETURNS TABLE(id uuid, subjects text[], student_area text, preferred_areas text[], budget_min integer, budget_max integer, hours_per_class numeric, days_per_week integer, description text, created_at timestamp with time zone, lat double precision, lng double precision, distance_metres double precision, match_type text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH tutor_location AS (
    SELECT
      t.primary_area,
      t.location,
      COALESCE(t.basic_info->>'full_name', p.username, 'Tutor') as display_name
    FROM tutors t
    LEFT JOIN profiles p ON p.id = t.id
    WHERE t.id = p_tutor_id
  )
  SELECT
    j.id,
    COALESCE(j.subjects, ARRAY[j.subject]) as subjects,
    j.student_area,
    j.preferred_areas,
    COALESCE(j.budget_min, j.hourly_rate) as budget_min,
    COALESCE(j.budget_max, j.hourly_rate + 200) as budget_max,
    COALESCE(j.hours_per_class, 1::decimal(3,1)) as hours_per_class,
    COALESCE(j.days_per_week, 3) as days_per_week,
    j.description,
    j.created_at,
    j.lat,
    j.lng,
    -- Calculate distance if both have coordinates
    CASE
      WHEN j.location_geo IS NOT NULL AND tl.location IS NOT NULL
      THEN ST_Distance(j.location_geo, tl.location)
      ELSE NULL
    END as distance_metres,
    -- Determine match type for UI prioritization
    CASE
      WHEN j.student_area = tl.primary_area THEN 'PRIMARY'
      WHEN tl.primary_area = ANY(j.preferred_areas) THEN 'PREFERRED'
      ELSE 'ZONE_MATCH'
    END as match_type
  FROM tuition_jobs j
  CROSS JOIN tutor_location tl
  WHERE
    j.status = 'open'
    AND (
      -- Primary area match (highest priority)
      j.student_area = tl.primary_area
      -- OR tutor's area is in student's preferred zones
      OR tl.primary_area = ANY(j.preferred_areas)
    )
  ORDER BY
    -- Sort by match priority, then by creation time
    CASE
      WHEN j.student_area = tl.primary_area THEN 1  -- PRIMARY match first
      WHEN tl.primary_area = ANY(j.preferred_areas) THEN 2  -- PREFERRED match second
      ELSE 3
    END,
    distance_metres ASC NULLS LAST,
    j.created_at DESC
  LIMIT 100;
$function$
;

CREATE OR REPLACE FUNCTION public.get_map_pins(requesting_role text)
 RETURNS TABLE(id uuid, username text, role text, bio text, youtube_link text, lat double precision, lng double precision)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
  -- If Student -> Show Tutors
  IF requesting_role = 'student' THEN
    RETURN QUERY
    SELECT 
      p.id, 
      p.username, 
      p.role, 
      p.bio, 
      p.youtube_link,
      st_y(p.location::geometry) as lat, 
      st_x(p.location::geometry) as lng
    FROM profiles p
    WHERE p.role = 'tutor';

  -- If Tutor -> Show Students
  ELSIF requesting_role = 'tutor' THEN
    RETURN QUERY
    SELECT 
      p.id, 
      p.username, 
      p.role, 
      p.bio, 
      p.youtube_link,
      st_y(p.location::geometry) as lat, 
      st_x(p.location::geometry) as lng
    FROM profiles p
    WHERE p.role = 'student';
  
  -- Fallback -> Show Everyone
  ELSE
    RETURN QUERY
    SELECT 
      p.id, 
      p.username, 
      p.role, 
      p.bio, 
      p.youtube_link,
      st_y(p.location::geometry) as lat, 
      st_x(p.location::geometry) as lng
    FROM profiles p;
  END IF;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_nearby_students(input_lat double precision, input_lng double precision, radius_km double precision)
 RETURNS TABLE(id uuid, username text, primary_area text, lat double precision, lng double precision, role text)
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
    SELECT 
        s.id,
        p.username,
        s.primary_area,
        ST_Y(s.location::geometry) as lat,
        ST_X(s.location::geometry) as lng,
        'student'::text as role
    FROM students s
    JOIN profiles p ON s.id = p.id
    WHERE ST_DWithin(
        s.location,
        ST_SetSRID(ST_MakePoint(input_lng, input_lat), 4326)::geography,
        radius_km * 1000
    );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_nearby_tutors(user_lat double precision, user_long double precision, radius_km double precision, search_text text)
 RETURNS SETOF tutors
 LANGUAGE plpgsql
AS $function$
begin
  return query
  select *
  from tutors
  where 
    -- Filter 1: Check if within X kilometers
    ST_DWithin(
      location_geography,
      ST_SetSRID(ST_MakePoint(user_long, user_lat), 4326),
      radius_km * 1000 -- Convert km to meters
    )
    -- Filter 2: Simple text match on teaching details
    AND (
       search_text is null 
       OR search_text = '' 
       OR teaching_details::text ilike '%' || search_text || '%'
    );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_nearby_tutors_by_zone(input_student_id uuid, input_lat double precision, input_lng double precision)
 RETURNS TABLE(tutor_id uuid, tutor_name text, role text, bio text, zone_name text, youtube_link text, lat double precision, lng double precision)
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  target_zone text;
  center_pt geometry;
  jitter float := 0.006; -- Approx 600m radius
  
  -- Hash integers for math
  h_lat int;
  h_lng int;
BEGIN
  -- A. Get Student's Preferred Zone
  SELECT primary_area INTO target_zone
  FROM profiles
  WHERE id = input_student_id;

  IF target_zone IS NULL THEN target_zone := 'Dhanmondi'; END IF;

  -- B. Set Center Point (Your GPS)
  IF input_lat IS NOT NULL AND input_lng IS NOT NULL THEN
    center_pt := st_point(input_lng, input_lat)::geometry;
  ELSE
    center_pt := st_point(90.3919, 23.7261)::geometry; -- BUET Default
  END IF;

  -- C. Return Tutors with DETERMINISTIC SCATTER
  -- We use 'hashtext' on the ID so the offset is always the same for that specific tutor.
  RETURN QUERY
  SELECT 
    p.id as tutor_id,
    p.username as tutor_name,
    p.role,
    p.bio,
    p.primary_area as zone_name,
    p.youtube_link,
    
    -- Fixed Latitude Offset: Uses ID + 'lat' string to generate unique number
    (st_y(center_pt) + (
      ((hashtext(p.id::text || 'lat') % 1000) / 500.0 - 1.0) * jitter
    ))::float as lat,
    
    -- Fixed Longitude Offset: Uses ID + 'lng' string to generate unique number
    (st_x(center_pt) + (
      ((hashtext(p.id::text || 'lng') % 1000) / 500.0 - 1.0) * jitter
    ))::float as lng

  FROM profiles p
  WHERE 
    p.role = 'tutor' 
    AND p.primary_area = target_zone;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_smart_matches_for_student(input_student_id uuid, input_area text, input_lat double precision DEFAULT NULL::double precision, input_lng double precision DEFAULT NULL::double precision)
 RETURNS TABLE(id uuid, name text, match_score integer, match_reasons text[], primary_area text, varsity_verified boolean, varsity_infos jsonb, lat double precision, lng double precision, match_type text)
 LANGUAGE plpgsql
AS $function$
DECLARE
  -- Variables for Student Preferences
  s_subjects jsonb;
  s_budget_max int;
  s_pref_gender text;
  -- GPS Variables
  use_lat float;
  use_lng float;
BEGIN
  -- 1. GET STUDENT PREFERENCES
  -- We use 's' alias to prevent "Ambiguous ID" errors
  SELECT 
    COALESCE(s.tuition_details->'subjects', '[]'::jsonb),
    COALESCE((s.tuition_details->>'salary_max')::int, 99999),
    COALESCE(s.tutor_priority->>'tutor_gender', 'Any'),
    COALESCE(input_lat, ST_Y(s.location::geometry)),
    COALESCE(input_lng, ST_X(s.location::geometry))
  INTO 
    s_subjects, s_budget_max, s_pref_gender, use_lat, use_lng
  FROM public.students AS s
  WHERE s.id = input_student_id; -- 👈 Explicitly check s.id

  -- 2. FIND & SCORE TUTORS
  RETURN QUERY
  SELECT 
    t.id,
    COALESCE(t.basic_info->>'full_name', p.username) as name,
    
    -- SCORING (0-100)
    (
      CASE WHEN exists (select 1 from jsonb_array_elements_text(s_subjects) s where t.teaching_details->>'subject_pref' ILIKE '%' || s || '%') THEN 40 ELSE 0 END +
      CASE WHEN (t.teaching_details->>'salary_min')::int <= s_budget_max THEN 30 ELSE 0 END +
      CASE WHEN s_pref_gender = 'Any' OR (t.basic_info->>'gender') ILIKE s_pref_gender THEN 20 ELSE 0 END +
      CASE WHEN t.varsity_verified THEN 10 ELSE 0 END
    )::integer as match_score,

    -- REASONS
    ARRAY_REMOVE(ARRAY[
      CASE WHEN exists (select 1 from jsonb_array_elements_text(s_subjects) s where t.teaching_details->>'subject_pref' ILIKE '%' || s || '%') THEN 'Subject Match' ELSE NULL END,
      CASE WHEN t.varsity_verified THEN 'Verified' ELSE NULL END,
      CASE WHEN (t.teaching_details->>'salary_min')::int <= s_budget_max THEN 'Budget OK' ELSE NULL END
    ], NULL) as match_reasons,

    t.primary_area,
    t.varsity_verified,
    t.varsity_infos,
    
    -- GPS EXTRACTION
    COALESCE(t.latitude, ST_Y(t.location::geometry)) as lat,
    COALESCE(t.longitude, ST_X(t.location::geometry)) as lng,

    -- MATCH TYPE
    CASE 
      WHEN t.teaching_details->>'preferred_area' ILIKE '%' || input_area || '%' THEN 'PRIMARY'
      WHEN t.primary_area ILIKE '%' || input_area || '%' THEN 'PRIMARY'
      ELSE 'OPTIONAL'
    END as match_type

  FROM public.tutors AS t
  JOIN public.profiles AS p ON t.id = p.id
  WHERE 
    -- 1. Match by Text (Primary)
    t.primary_area ILIKE '%' || input_area || '%'
    OR t.teaching_details->>'preferred_area' ILIKE '%' || input_area || '%'
    
    -- 2. Match by Text (Optional)
    OR exists (select 1 from jsonb_array_elements_text(COALESCE(t.teaching_details->'optional_areas', '[]'::jsonb)) opt where opt ILIKE '%' || input_area || '%')
    
    -- 3. Match by Distance (GPS)
    OR (
       use_lat IS NOT NULL AND use_lat != 0 
       AND t.location IS NOT NULL 
       AND ST_DWithin(t.location::geography, ST_SetSRID(ST_MakePoint(use_lng, use_lat), 4326)::geography, 5000)
    );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_smart_matches_for_tutor(input_tutor_id uuid, input_lat double precision, input_lng double precision)
 RETURNS TABLE(id uuid, display_name text, grade_level text, subjects_needed text[], preferred_areas text[], budget_min integer, budget_max integer, primary_area text, match_type text, match_rank integer, match_score integer, lat double precision, lng double precision, basic_info jsonb, tuition_details jsonb, username text, bio text, is_student boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH tutor_zone AS (
    SELECT
      primary_area,
      teaching_details->>'salary_min' AS tutor_min_budget,
      teaching_details->>'salary_max' AS tutor_max_budget,
      teaching_details->'subject_pref' AS tutor_subjects
    FROM tutors WHERE id = input_tutor_id LIMIT 1
  )

  -- ── PRIMARY MATCH: student's home area = tutor's zone ─────────────────────
  SELECT
    s.id,

    -- Display name (first name only for privacy)
    split_part(
      COALESCE(
        NULLIF(s.basic_info->>'full_name', ''),
        NULLIF(s.basic_info->>'name', ''),
        p.username,
        'Student'
      ), ' ', 1
    ) AS display_name,

    -- Grade/class level
    COALESCE(
      NULLIF(s.tuition_details->>'class', ''),
      NULLIF(s.tuition_details->>'class_level', ''),
      NULLIF(s.tuition_details->>'class_pref', ''),
      NULLIF(s.basic_info->>'class_level', ''),
      NULLIF(s.basic_info->>'grade', '')
    ) AS grade_level,

    -- Subject array handling
    CASE
      WHEN s.tuition_details ? 'subjects' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
      WHEN s.tuition_details ? 'subject' THEN
        ARRAY[s.tuition_details->>'subject']
      ELSE
        ARRAY[]::text[]
    END AS subjects_needed,

    -- Preferred areas array
    CASE
      WHEN s.tutor_priority ? 'preferred_areas' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tutor_priority->'preferred_areas'))
      WHEN s.tutor_priority ? 'preferred_area' THEN
        ARRAY[s.tutor_priority->>'preferred_area']
      ELSE
        ARRAY[]::text[]
    END AS preferred_areas,

    -- Budget range
    NULLIF(
      COALESCE(
        s.tuition_details->>'budget_min',
        s.tuition_details->>'salary_min',
        s.tuition_details->>'min_budget'
      ), ''
    )::integer AS budget_min,

    NULLIF(
      COALESCE(
        s.tuition_details->>'budget_max',
        s.tuition_details->>'salary_max',
        s.tuition_details->>'max_budget'
      ), ''
    )::integer AS budget_max,

    COALESCE(s.primary_area, p.primary_area) AS primary_area,
    'PRIMARY'::text AS match_type,
    1 AS match_rank,

    -- 🎯 SMART SCORING: Budget (60%) + Subject (25%) + Distance (15%)
    (
      -- BUDGET SCORE (60 points max) - Higher student budget = better score
      CASE
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer IS NULL
        THEN 30 -- Default if no budget specified
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 15000
        THEN 60 -- Premium budget
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 10000
        THEN 50 -- Good budget
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 6000
        THEN 40 -- Moderate budget
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 3000
        THEN 25 -- Low budget
        ELSE 15 -- Very low budget
      END
      +
      -- SUBJECT MATCH SCORE (25 points max)
      CASE
        WHEN tz.tutor_subjects IS NULL THEN 15 -- Default if tutor has no subject preference
        WHEN jsonb_typeof(tz.tutor_subjects) = 'array' AND
             EXISTS (SELECT 1 FROM jsonb_array_elements_text(tz.tutor_subjects) AS tutor_subj
                     WHERE tutor_subj = ANY(
                       CASE
                         WHEN s.tuition_details ? 'subjects' THEN
                           ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
                         WHEN s.tuition_details ? 'subject' THEN
                           ARRAY[s.tuition_details->>'subject']
                         ELSE ARRAY[]::text[]
                       END
                     ))
        THEN 25 -- Perfect subject match
        WHEN jsonb_typeof(tz.tutor_subjects) = 'string' AND
             tz.tutor_subjects->>0 = ANY(
               CASE
                 WHEN s.tuition_details ? 'subjects' THEN
                   ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
                 WHEN s.tuition_details ? 'subject' THEN
                   ARRAY[s.tuition_details->>'subject']
                 ELSE ARRAY[]::text[]
               END
             )
        THEN 25 -- Perfect subject match (string format)
        ELSE 10 -- No subject match
      END
      +
      -- DISTANCE SCORE (15 points max) - Same zone gets full points
      15 -- PRIMARY match gets full distance score (same zone)
    ) AS match_score,

    -- ✅ FULL PRECISION COORDINATES - use the 'location' WKB column
    -- students.location stores PostGIS WKB hex; cast to geometry to extract coords
    CASE
      WHEN s.location IS NOT NULL THEN
        ST_Y(s.location::geometry)::double precision
      ELSE NULL
    END AS lat,

    CASE
      WHEN s.location IS NOT NULL THEN
        ST_X(s.location::geometry)::double precision
      ELSE NULL
    END AS lng,

    -- Additional fields for map compatibility
    s.basic_info,
    s.tuition_details,
    p.username,
    p.bio,
    true AS is_student

  FROM students s
  JOIN profiles p ON s.id = p.id
  CROSS JOIN tutor_zone tz
  WHERE
    s.is_looking_for_tutor = true
    AND COALESCE(s.primary_area, p.primary_area) = tz.primary_area

  UNION ALL

  -- ── OPTIONAL MATCH: tutor's zone in student's preferred_areas ──────────────
  SELECT
    s.id,

    split_part(
      COALESCE(
        NULLIF(s.basic_info->>'full_name', ''),
        NULLIF(s.basic_info->>'name', ''),
        p.username,
        'Student'
      ), ' ', 1
    ) AS display_name,

    COALESCE(
      NULLIF(s.tuition_details->>'class', ''),
      NULLIF(s.tuition_details->>'class_level', ''),
      NULLIF(s.tuition_details->>'class_pref', ''),
      NULLIF(s.basic_info->>'class_level', ''),
      NULLIF(s.basic_info->>'grade', '')
    ) AS grade_level,

    CASE
      WHEN s.tuition_details ? 'subjects' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
      WHEN s.tuition_details ? 'subject' THEN
        ARRAY[s.tuition_details->>'subject']
      ELSE
        ARRAY[]::text[]
    END AS subjects_needed,

    CASE
      WHEN s.tutor_priority ? 'preferred_areas' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tutor_priority->'preferred_areas'))
      WHEN s.tutor_priority ? 'preferred_area' THEN
        ARRAY[s.tutor_priority->>'preferred_area']
      ELSE
        ARRAY[]::text[]
    END AS preferred_areas,

    NULLIF(
      COALESCE(
        s.tuition_details->>'budget_min',
        s.tuition_details->>'salary_min',
        s.tuition_details->>'min_budget'
      ), ''
    )::integer AS budget_min,

    NULLIF(
      COALESCE(
        s.tuition_details->>'budget_max',
        s.tuition_details->>'salary_max',
        s.tuition_details->>'max_budget'
      ), ''
    )::integer AS budget_max,

    COALESCE(s.primary_area, p.primary_area) AS primary_area,
    'OPTIONAL'::text AS match_type,
    3 AS match_rank,

    -- 🎯 SMART SCORING: Budget (60%) + Subject (25%) + Distance (10% for preferred zone)
    (
      -- BUDGET SCORE (60 points max) - Same budget logic as PRIMARY
      CASE
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer IS NULL
        THEN 30 -- Default if no budget specified
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 15000
        THEN 60 -- Premium budget
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 10000
        THEN 50 -- Good budget
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 6000
        THEN 40 -- Moderate budget
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 3000
        THEN 25 -- Low budget
        ELSE 15 -- Very low budget
      END
      +
      -- SUBJECT MATCH SCORE (25 points max) - Same logic as PRIMARY
      CASE
        WHEN tz.tutor_subjects IS NULL THEN 15 -- Default if tutor has no subject preference
        WHEN jsonb_typeof(tz.tutor_subjects) = 'array' AND
             EXISTS (SELECT 1 FROM jsonb_array_elements_text(tz.tutor_subjects) AS tutor_subj
                     WHERE tutor_subj = ANY(
                       CASE
                         WHEN s.tuition_details ? 'subjects' THEN
                           ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
                         WHEN s.tuition_details ? 'subject' THEN
                           ARRAY[s.tuition_details->>'subject']
                         ELSE ARRAY[]::text[]
                       END
                     ))
        THEN 25 -- Perfect subject match
        WHEN jsonb_typeof(tz.tutor_subjects) = 'string' AND
             tz.tutor_subjects->>0 = ANY(
               CASE
                 WHEN s.tuition_details ? 'subjects' THEN
                   ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
                 WHEN s.tuition_details ? 'subject' THEN
                   ARRAY[s.tuition_details->>'subject']
                 ELSE ARRAY[]::text[]
               END
             )
        THEN 25 -- Perfect subject match (string format)
        ELSE 10 -- No subject match
      END
      +
      -- DISTANCE SCORE (10 points for preferred zone - slightly less than PRIMARY)
      10 -- OPTIONAL match gets reduced distance score (preferred zone)
    ) AS match_score,

    -- ✅ FULL PRECISION COORDINATES
    CASE
      WHEN s.location IS NOT NULL THEN
        ST_Y(s.location::geometry)::double precision
      ELSE NULL
    END AS lat,

    CASE
      WHEN s.location IS NOT NULL THEN
        ST_X(s.location::geometry)::double precision
      ELSE NULL
    END AS lng,

    s.basic_info,
    s.tuition_details,
    p.username,
    p.bio,
    true AS is_student

  FROM students s
  JOIN profiles p ON s.id = p.id
  CROSS JOIN tutor_zone tz
  WHERE
    s.is_looking_for_tutor = true
    AND s.tutor_priority->'preferred_areas' ? tz.primary_area
    -- Exclude students already in PRIMARY branch
    AND COALESCE(s.primary_area, p.primary_area) IS DISTINCT FROM tz.primary_area

  ORDER BY match_rank ASC, match_score DESC;
$function$
;

CREATE OR REPLACE FUNCTION public.get_students_for_tutor_zone(p_tutor_id uuid)
 RETURNS TABLE(id uuid, display_name text, grade_level text, subjects_needed text[], preferred_areas text[], budget_min integer, budget_max integer, primary_area text, match_type text, match_rank integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH tutor_zone AS (
    SELECT primary_area FROM tutors WHERE id = p_tutor_id LIMIT 1
  )

  -- ── PRIMARY: student's home area = tutor's zone ────────────────────────────
  SELECT
    s.id,

    -- First name only (splits on space; falls back to username)
    split_part(
      COALESCE(
        NULLIF(s.basic_info->>'full_name', ''),
        NULLIF(s.basic_info->>'name', ''),
        p.username,
        'Student'
      ), ' ', 1
    ) AS display_name,

    -- Grade / class level — checked across tuition_details then basic_info
    COALESCE(
      NULLIF(s.tuition_details->>'class', ''),
      NULLIF(s.tuition_details->>'class_level', ''),
      NULLIF(s.tuition_details->>'class_pref', ''),
      NULLIF(s.basic_info->>'class_level', ''),
      NULLIF(s.basic_info->>'grade', '')
    ) AS grade_level,

    -- Subjects array — handles both array and single-string storage shapes
    CASE
      WHEN s.tuition_details ? 'subjects' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
      WHEN s.tuition_details ? 'subject' THEN
        ARRAY[ s.tuition_details->>'subject' ]
      ELSE
        ARRAY[]::text[]
    END AS subjects_needed,

    -- Preferred zones the student is open to — sourced from tutor_priority
    CASE
      WHEN s.tutor_priority ? 'preferred_areas' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tutor_priority->'preferred_areas'))
      WHEN s.tutor_priority ? 'preferred_area' THEN
        ARRAY[ s.tutor_priority->>'preferred_area' ]
      ELSE
        ARRAY[]::text[]
    END AS preferred_areas,

    -- Budget bounds — tuition_details carries the budget fields
    NULLIF(
      COALESCE(
        s.tuition_details->>'budget_min',
        s.tuition_details->>'salary_min',
        s.tuition_details->>'min_budget'
      ), ''
    )::integer AS budget_min,

    NULLIF(
      COALESCE(
        s.tuition_details->>'budget_max',
        s.tuition_details->>'salary_max',
        s.tuition_details->>'max_budget'
      ), ''
    )::integer AS budget_max,

    -- primary_area is a top-level column on students (not inside jsonb)
    COALESCE(s.primary_area, p.primary_area) AS primary_area,

    'PRIMARY'::text AS match_type,
    1               AS match_rank

  FROM students s
  JOIN profiles p ON s.id = p.id
  CROSS JOIN tutor_zone tz
  WHERE
    s.is_looking_for_tutor = true
    AND COALESCE(s.primary_area, p.primary_area) = tz.primary_area

  UNION ALL

  -- ── OPTIONAL: tutor's zone is in the student's preferred_areas list ─────────
  SELECT
    s.id,

    split_part(
      COALESCE(
        NULLIF(s.basic_info->>'full_name', ''),
        NULLIF(s.basic_info->>'name', ''),
        p.username,
        'Student'
      ), ' ', 1
    ) AS display_name,

    COALESCE(
      NULLIF(s.tuition_details->>'class', ''),
      NULLIF(s.tuition_details->>'class_level', ''),
      NULLIF(s.tuition_details->>'class_pref', ''),
      NULLIF(s.basic_info->>'class_level', ''),
      NULLIF(s.basic_info->>'grade', '')
    ) AS grade_level,

    CASE
      WHEN s.tuition_details ? 'subjects' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
      WHEN s.tuition_details ? 'subject' THEN
        ARRAY[ s.tuition_details->>'subject' ]
      ELSE
        ARRAY[]::text[]
    END AS subjects_needed,

    CASE
      WHEN s.tutor_priority ? 'preferred_areas' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tutor_priority->'preferred_areas'))
      WHEN s.tutor_priority ? 'preferred_area' THEN
        ARRAY[ s.tutor_priority->>'preferred_area' ]
      ELSE
        ARRAY[]::text[]
    END AS preferred_areas,

    NULLIF(
      COALESCE(
        s.tuition_details->>'budget_min',
        s.tuition_details->>'salary_min',
        s.tuition_details->>'min_budget'
      ), ''
    )::integer AS budget_min,

    NULLIF(
      COALESCE(
        s.tuition_details->>'budget_max',
        s.tuition_details->>'salary_max',
        s.tuition_details->>'max_budget'
      ), ''
    )::integer AS budget_max,

    COALESCE(s.primary_area, p.primary_area) AS primary_area,

    'OPTIONAL'::text AS match_type,
    3                AS match_rank

  FROM students s
  JOIN profiles p ON s.id = p.id
  CROSS JOIN tutor_zone tz
  WHERE
    s.is_looking_for_tutor = true
    -- tutor's zone appears in student's preferred_areas JSON array
    AND s.tutor_priority->'preferred_areas' ? tz.primary_area
    -- exclude students already in the PRIMARY branch
    AND COALESCE(s.primary_area, p.primary_area) IS DISTINCT FROM tz.primary_area

  ORDER BY match_rank ASC;
$function$
;

CREATE OR REPLACE FUNCTION public.get_tutors_by_area_match(input_area text, input_lat double precision DEFAULT NULL::double precision, input_lng double precision DEFAULT NULL::double precision)
 RETURNS TABLE(id uuid, username text, name text, role text, lat double precision, lng double precision, location text, primary_area text, varsity_verified boolean, varsity_infos jsonb, match_type text)
 LANGUAGE plpgsql
AS $function$
BEGIN
  RETURN QUERY
  SELECT 
    t.id,
    p.username,
    COALESCE(t.basic_info->>'full_name', p.username) as name,
    'tutor'::text as role,
    
    -- Extract GPS if it exists, otherwise return NULL (User won't be on map, but will be in list)
    COALESCE(t.latitude, ST_Y(t.location::geometry)) as lat,
    COALESCE(t.longitude, ST_X(t.location::geometry)) as lng,
    
    t.location::text,
    COALESCE(t.teaching_details->>'preferred_area', t.primary_area) as primary_area,
    t.varsity_verified,
    t.varsity_infos,
    
    -- LOGIC: Determine if Primary or Optional Match
    CASE 
      WHEN t.teaching_details->>'preferred_area' ILIKE '%' || input_area || '%' THEN 'PRIMARY'
      WHEN t.primary_area ILIKE '%' || input_area || '%' THEN 'PRIMARY'
      ELSE 'OPTIONAL'
    END as match_type

  FROM public.tutors t
  JOIN public.profiles p ON t.id = p.id
  WHERE 
    -- CONDITION 1: Text Match (Preferred Area)
    t.teaching_details->>'preferred_area' ILIKE '%' || input_area || '%'
    
    OR 
    
    -- CONDITION 2: Text Match (Primary Area Column)
    t.primary_area ILIKE '%' || input_area || '%'
    
    OR
    
    -- CONDITION 3: Text Match (Optional Areas JSON Array)
    exists (
      select 1 
      from jsonb_array_elements_text(COALESCE(t.teaching_details->'optional_areas', '[]'::jsonb)) as opt 
      where opt ILIKE '%' || input_area || '%'
    )
    
    OR
    
    -- CONDITION 4: Physical Distance (Only works if they have GPS)
    (
       input_lat IS NOT NULL AND 
       t.location IS NOT NULL AND
       ST_DWithin(
         t.location::geography, 
         ST_SetSRID(ST_MakePoint(input_lng, input_lat), 4326)::geography, 
         5000 
      )
    );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.nearby_tutors(lat double precision, lng double precision, radius_metres double precision, subject_filter text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, primary_area text, username text, bio text, basic_info jsonb, teaching_details jsonb, varsity_infos jsonb, custom_course jsonb, verification jsonb, varsity_verified boolean, tutor_lat double precision, tutor_lng double precision, distance_metres double precision)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    t.id,
    t.primary_area,
    COALESCE(p.username, 'Anonymous') as username,
    p.bio,
    t.basic_info,
    t.teaching_details,
    t.varsity_infos,
    t.custom_course,
    -- Filter sensitive verification data based on caller
    CASE
      WHEN auth.uid() = t.id THEN t.verification  -- Own record: full access
      ELSE jsonb_build_object(                    -- Public: limited access
        'is_verified', COALESCE((t.verification->>'is_verified')::boolean, false)
      )
    END as verification,
    COALESCE(t.varsity_verified, false) as varsity_verified,
    -- Extract coordinates (safe for verified tutors)
    ST_Y(t.location::geometry) AS tutor_lat,
    ST_X(t.location::geometry) AS tutor_lng,
    -- Distance calculation using geography (metres)
    ST_Distance(
      t.location,
      ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
    ) AS distance_metres
  FROM tutors t
  LEFT JOIN profiles p ON p.id = t.id
  WHERE
    t.location IS NOT NULL
    -- Only show verified tutors to public (RLS enforcement)
    AND (
      t.varsity_verified = true
      OR COALESCE((t.verification->>'is_verified')::boolean, false) = true
    )
    -- Spatial filter with reasonable distance limit
    AND ST_DWithin(
      t.location,
      ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography,
      LEAST(radius_metres, 50000) -- Cap at 50km for performance
    )
    -- Subject filtering with null safety
    AND (
      subject_filter IS NULL
      OR subject_filter = 'all'
      OR subject_filter = ''
      OR t.teaching_details->>'subject_pref' ILIKE '%' || subject_filter || '%'
    )
  ORDER BY distance_metres ASC
  LIMIT 100; -- Performance limit
$function$
;

CREATE OR REPLACE FUNCTION public.search_jobs_nearby(tutor_lat double precision, tutor_lng double precision, radius_m double precision, subj text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, subject text, location text, hourly_rate integer, description text, status text, created_at timestamp with time zone, job_lat double precision, job_lng double precision, distance_metres double precision)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    j.id,
    j.subject,
    j.location,
    j.hourly_rate,
    j.description,
    j.status,
    j.created_at,
    -- ST_Y/ST_X require geometry cast for coordinate extraction
    ST_Y(j.location_geo::geometry) AS job_lat,
    ST_X(j.location_geo::geometry) AS job_lng,
    -- Both sides cast to geography: result is metres, never degrees
    ST_Distance(
      j.location_geo::geography,
      ST_SetSRID(ST_MakePoint(tutor_lng, tutor_lat), 4326)::geography
    ) AS distance_metres
  FROM tuition_jobs j
  WHERE
    j.location_geo IS NOT NULL
    AND j.status = 'open'
    AND ST_DWithin(
      j.location_geo::geography,
      ST_SetSRID(ST_MakePoint(tutor_lng, tutor_lat), 4326)::geography,
      radius_m
    )
    AND (
      subj IS NULL
      OR subj = 'all'
      OR subj = ''
      OR j.subject ILIKE '%' || subj || '%'
    )
  ORDER BY distance_metres ASC;
$function$
;

CREATE OR REPLACE FUNCTION public.search_jobs_nearby(tutor_lat double precision, tutor_lng double precision, radius_m double precision, p_tutor_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, subjects text[], student_area text, preferred_areas text[], budget_min integer, budget_max integer, hours_per_class numeric, days_per_week integer, description text, created_at timestamp with time zone, lat double precision, lng double precision, distance_metres double precision)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    j.id,
    COALESCE(j.subjects, ARRAY[j.subject]) as subjects,
    j.student_area,
    j.preferred_areas,
    COALESCE(j.budget_min, j.hourly_rate) as budget_min,
    COALESCE(j.budget_max, j.hourly_rate + 200) as budget_max,
    COALESCE(j.hours_per_class, 1::decimal(3,1)) as hours_per_class,
    COALESCE(j.days_per_week, 3) as days_per_week,
    j.description,
    j.created_at,
    j.lat,
    j.lng,
    ST_Distance(
      j.location_geo,
      ST_SetSRID(ST_MakePoint(tutor_lng, tutor_lat), 4326)::geography
    ) as distance_metres
  FROM tuition_jobs j
  WHERE
    j.status = 'open'
    AND j.location_geo IS NOT NULL
    AND ST_DWithin(
      j.location_geo,
      ST_SetSRID(ST_MakePoint(tutor_lng, tutor_lat), 4326)::geography,
      LEAST(radius_m, 50000) -- Cap at 50km for performance
    )
  ORDER BY distance_metres ASC
  LIMIT 50;
$function$
;

CREATE OR REPLACE FUNCTION public.search_tutors_nearby(user_lat double precision, user_lng double precision, radius_m double precision, subj text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, primary_area text, username text, bio text, basic_info jsonb, teaching_details jsonb, varsity_infos jsonb, custom_course jsonb, verification jsonb, varsity_verified boolean, tutor_lat double precision, tutor_lng double precision, distance_metres double precision)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    t.id,
    t.primary_area,
    p.username,
    p.bio,
    t.basic_info,
    t.teaching_details,
    t.varsity_infos,
    t.custom_course,
    t.verification,
    t.varsity_verified,
    -- ST_Y/ST_X requires geometry cast for coordinate extraction
    ST_Y(t.location::geometry) AS tutor_lat,
    ST_X(t.location::geometry) AS tutor_lng,
    -- Both sides cast to geography: result is metres, never degrees
    ST_Distance(
      t.location::geography,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography
    ) AS distance_metres
  FROM tutors t
  LEFT JOIN profiles p ON p.id = t.id
  WHERE
    t.location IS NOT NULL
    -- Spatial filter: radius_m is in metres (geography cast ensures this)
    AND ST_DWithin(
      t.location::geography,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
      radius_m
    )
    -- Subject filter with null safety and array/string support
    AND (
      subj IS NULL
      OR subj = 'all'
      OR subj = ''
      OR (
        CASE
          WHEN jsonb_typeof(t.teaching_details->'subject_pref') = 'array'
          THEN t.teaching_details->'subject_pref' @> to_jsonb(subj)
          ELSE t.teaching_details->>'subject_pref' ILIKE '%' || subj || '%'
        END
      )
    )
  ORDER BY distance_metres ASC;
$function$
;

CREATE OR REPLACE FUNCTION public.set_tutor_location(tutor_id uuid, lat double precision, lng double precision)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  UPDATE tutors
  SET location = ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
  WHERE id = tutor_id;
$function$
;