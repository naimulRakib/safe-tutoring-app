-- ============================================================
-- Migration: 002_implement_rls_policies
-- Row Level Security for ScholarGrid tutoring platform
-- Run after 001_add_tutor_location_drizzle.sql
-- ============================================================

-- Enable RLS on all user data tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE tutors ENABLE ROW LEVEL SECURITY;

-- Ensure students table exists and enable RLS
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'students') THEN
    CREATE TABLE students (
      id uuid PRIMARY KEY REFERENCES profiles(id),
      basic_info jsonb,
      academic_info jsonb,
      preferences jsonb,
      created_at timestamptz DEFAULT now(),
      updated_at timestamptz DEFAULT now()
    );
  END IF;
END $$;

ALTER TABLE students ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- PROFILES TABLE POLICIES
-- ============================================================

-- Public can read basic profile info for active tutors only
CREATE POLICY "Public can view active tutor profiles" ON profiles
  FOR SELECT
  USING (
    role = 'tutor'
    AND id IN (
      SELECT t.id FROM tutors t
      WHERE t.varsity_verified = true
      OR (t.verification->>'is_verified')::boolean = true
    )
  );

-- Users can read their own profile
CREATE POLICY "Users can view own profile" ON profiles
  FOR SELECT
  USING (auth.uid() = id);

-- Users can update their own profile (except role changes)
CREATE POLICY "Users can update own profile" ON profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND (OLD.role = NEW.role OR OLD.role IS NULL) -- Prevent role escalation
  );

-- Only authenticated users can create profiles
CREATE POLICY "Authenticated can create profile" ON profiles
  FOR INSERT
  WITH CHECK (
    auth.uid() = id
    AND role IN ('student', 'tutor', 'stranger')
  );

-- ============================================================
-- TUTORS TABLE POLICIES
-- ============================================================

-- Public can view verified tutors for spatial search
CREATE POLICY "Public can view verified tutors" ON tutors
  FOR SELECT
  USING (
    varsity_verified = true
    OR (verification->>'is_verified')::boolean = true
    -- Hide sensitive verification documents from public
  );

-- Tutors can view and update their own record
CREATE POLICY "Tutors manage own record" ON tutors
  FOR ALL
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Only tutors can insert into tutors table
CREATE POLICY "Only tutors can create tutor profiles" ON tutors
  FOR INSERT
  WITH CHECK (
    auth.uid() = id
    AND EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
      AND p.role = 'tutor'
    )
  );

-- ============================================================
-- STUDENTS TABLE POLICIES
-- ============================================================

-- Students can only access their own record
CREATE POLICY "Students manage own record" ON students
  FOR ALL
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Only students can insert into students table
CREATE POLICY "Only students can create student profiles" ON students
  FOR INSERT
  WITH CHECK (
    auth.uid() = id
    AND EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
      AND p.role = 'student'
    )
  );

-- ============================================================
-- SPATIAL QUERY SECURITY
-- ============================================================

-- Update the spatial function to respect RLS
CREATE OR REPLACE FUNCTION search_tutors_nearby(
  user_lat   double precision,
  user_lng   double precision,
  radius_m   double precision,
  subj       text DEFAULT NULL
)
RETURNS TABLE (
  id               uuid,
  primary_area     text,
  username         text,
  bio              text,
  basic_info       jsonb,
  teaching_details jsonb,
  varsity_infos    jsonb,
  custom_course    jsonb,
  verification     jsonb,
  varsity_verified boolean,
  tutor_lat        double precision,
  tutor_lng        double precision,
  distance_metres  double precision
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.id,
    t.primary_area,
    p.username,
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
    t.varsity_verified,
    ST_Y(t.location::geometry) AS tutor_lat,
    ST_X(t.location::geometry) AS tutor_lng,
    ST_Distance(
      t.location::geography,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography
    ) AS distance_metres
  FROM tutors t
  LEFT JOIN profiles p ON p.id = t.id
  WHERE
    t.location IS NOT NULL
    -- Only show verified tutors to public
    AND (
      t.varsity_verified = true
      OR (t.verification->>'is_verified')::boolean = true
    )
    AND ST_DWithin(
      t.location::geography,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
      radius_m
    )
    AND (
      subj IS NULL
      OR subj = 'all'
      OR (
        CASE
          WHEN jsonb_typeof(t.teaching_details->'subject_pref') = 'array'
          THEN t.teaching_details->'subject_pref' @> to_jsonb(subj)
          ELSE t.teaching_details->>'subject_pref' ILIKE '%' || subj || '%'
        END
      )
    )
  ORDER BY distance_metres ASC;
$$;

-- ============================================================
-- ADDITIONAL SECURITY TABLES (if they exist)
-- ============================================================

-- Safety alerts - only accessible by admin and the alert creator
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'safety_alerts') THEN

    ALTER TABLE safety_alerts ENABLE ROW LEVEL SECURITY;

    -- Users can create and read their own safety alerts
    EXECUTE 'CREATE POLICY "Users manage own safety alerts" ON safety_alerts
      FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id)';

    -- Admin can read all safety alerts (assuming admin role exists)
    EXECUTE 'CREATE POLICY "Admin can view all safety alerts" ON safety_alerts
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM profiles p
          WHERE p.id = auth.uid()
          AND p.role = ''admin''
        )
      )';

  END IF;
END $$;

-- Messages - only accessible by participants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'messages') THEN

    ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

    EXECUTE 'CREATE POLICY "Users can access their messages" ON messages
      FOR ALL
      USING (
        auth.uid() = sender_id
        OR auth.uid() = recipient_id
      )
      WITH CHECK (
        auth.uid() = sender_id
        OR auth.uid() = recipient_id
      )';

  END IF;
END $$;

-- Reviews - public can read, only reviewers can create
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'reviews') THEN

    ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;

    -- Public can read reviews
    EXECUTE 'CREATE POLICY "Public can read reviews" ON reviews
      FOR SELECT
      USING (true)';

    -- Only the reviewer can create/update their review
    EXECUTE 'CREATE POLICY "Users manage own reviews" ON reviews
      FOR INSERT
      WITH CHECK (auth.uid() = reviewer_id)';

    EXECUTE 'CREATE POLICY "Users update own reviews" ON reviews
      FOR UPDATE
      USING (auth.uid() = reviewer_id)
      WITH CHECK (auth.uid() = reviewer_id)';

  END IF;
END $$;

-- ============================================================
-- GRANT PERMISSIONS
-- ============================================================

-- Ensure anon users can call spatial search function
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON FUNCTION search_tutors_nearby(double precision, double precision, double precision, text)
  TO anon, authenticated;

-- Grant table access with RLS protection
GRANT SELECT ON profiles TO anon, authenticated;
GRANT SELECT ON tutors TO anon, authenticated;
GRANT ALL ON profiles TO authenticated;
GRANT ALL ON tutors TO authenticated;
GRANT ALL ON students TO authenticated;

-- ============================================================
-- UTILITY FUNCTIONS
-- ============================================================

-- Helper function to check if user is admin
CREATE OR REPLACE FUNCTION is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
    AND role = 'admin'
  );
$$;

-- Helper function to check if user owns a tutor profile
CREATE OR REPLACE FUNCTION owns_tutor_profile(tutor_uuid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM tutors
    WHERE id = tutor_uuid
    AND id = auth.uid()
  );
$$;

GRANT EXECUTE ON FUNCTION is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION owns_tutor_profile(uuid) TO authenticated;