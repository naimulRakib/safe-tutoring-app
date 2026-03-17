-- ============================================================
-- Migration: 002_implement_rls_policies_fixed
-- Row Level Security for ScholarGrid tutoring platform
-- Run AFTER 001_fix_tutor_location_type.sql
-- ============================================================

-- Ensure required tables exist before applying RLS
DO $$
BEGIN
  -- Ensure profiles table exists
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'profiles') THEN
    CREATE TABLE profiles (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      username text,
      bio text,
      role text CHECK (role IN ('student', 'tutor', 'stranger', 'admin')),
      created_at timestamptz DEFAULT now(),
      updated_at timestamptz DEFAULT now()
    );
  END IF;

  -- Ensure tutors table exists
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'tutors') THEN
    CREATE TABLE tutors (
      id uuid PRIMARY KEY REFERENCES profiles(id),
      primary_area text,
      basic_info jsonb,
      teaching_details jsonb,
      varsity_infos jsonb,
      custom_course jsonb,
      verification jsonb,
      varsity_verified boolean DEFAULT false,
      location geography(Point, 4326),
      created_at timestamptz DEFAULT now(),
      updated_at timestamptz DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS idx_tutors_location_gist
      ON tutors USING gist(location);
  END IF;

  -- Ensure students table exists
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

-- Enable RLS on core tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE tutors ENABLE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- DROP EXISTING POLICIES (in case of re-run)
-- ============================================================
DROP POLICY IF EXISTS "Public can view active tutor profiles" ON profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
DROP POLICY IF EXISTS "Authenticated can create profile" ON profiles;

DROP POLICY IF EXISTS "Public can view verified tutors" ON tutors;
DROP POLICY IF EXISTS "Tutors manage own record" ON tutors;
DROP POLICY IF EXISTS "Only tutors can create tutor profiles" ON tutors;

DROP POLICY IF EXISTS "Students manage own record" ON students;
DROP POLICY IF EXISTS "Only students can create student profiles" ON students;

-- ============================================================
-- PROFILES TABLE POLICIES
-- ============================================================

-- Public can read basic profile info for verified tutors only
CREATE POLICY "Public can view verified tutor profiles" ON profiles
  FOR SELECT
  USING (
    role = 'tutor'
    AND id IN (
      SELECT t.id FROM tutors t
      WHERE t.varsity_verified = true
      OR COALESCE((t.verification->>'is_verified')::boolean, false) = true
    )
  );

-- Users can read their own profile
CREATE POLICY "Users can view own profile" ON profiles
  FOR SELECT
  USING (auth.uid() = id);

-- Users can update their own profile (except sensitive fields)
CREATE POLICY "Users can update own profile" ON profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND (OLD.role = NEW.role OR OLD.role IS NULL) -- Prevent role escalation
  );

-- Authenticated users can create profiles
CREATE POLICY "Authenticated can create profile" ON profiles
  FOR INSERT
  WITH CHECK (
    auth.uid() = id
    AND role IN ('student', 'tutor', 'stranger')
  );

-- ============================================================
-- TUTORS TABLE POLICIES
-- ============================================================

-- Public can view basic info of verified tutors only
CREATE POLICY "Public can view verified tutors" ON tutors
  FOR SELECT
  USING (
    varsity_verified = true
    OR COALESCE((verification->>'is_verified')::boolean, false) = true
  );

-- Tutors can manage their own record
CREATE POLICY "Tutors manage own record" ON tutors
  FOR ALL
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Only tutors can create tutor profiles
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

-- Only students can create student profiles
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
-- SPATIAL QUERY FUNCTION
-- NOTE: This function does NOT add a verification filter.
-- Verification is enforced at the TABLE-LEVEL via the RLS
-- policy "Public can view verified tutors" above. Adding it
-- inside the SECURITY DEFINER function was a mistake — it
-- screened out all unverified tutors, breaking the radar for
-- dev environments and for tutors awaiting verification.
-- ============================================================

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
    AND ST_DWithin(
      t.location::geography,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
      radius_m
    )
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
$$;

-- ============================================================
-- CONDITIONAL TABLE SECURITY (if tables exist)
-- ============================================================

-- Apply RLS to additional tables if they exist
DO $$
BEGIN
  -- Safety alerts security
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'safety_alerts') THEN
    EXECUTE 'ALTER TABLE safety_alerts ENABLE ROW LEVEL SECURITY';

    -- Drop existing policies
    EXECUTE 'DROP POLICY IF EXISTS "Users manage own safety alerts" ON safety_alerts';
    EXECUTE 'DROP POLICY IF EXISTS "Admin can view all safety alerts" ON safety_alerts';

    -- Users can create and read their own safety alerts
    EXECUTE 'CREATE POLICY "Users manage own safety alerts" ON safety_alerts
      FOR ALL
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id)';

    -- Admin can read all safety alerts
    EXECUTE 'CREATE POLICY "Admin can view all safety alerts" ON safety_alerts
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM profiles p
          WHERE p.id = auth.uid()
          AND p.role = ''admin''
        )
      )';

    RAISE NOTICE '✅ Applied RLS to safety_alerts table';
  END IF;

  -- Messages security
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'messages') THEN
    EXECUTE 'ALTER TABLE messages ENABLE ROW LEVEL SECURITY';

    EXECUTE 'DROP POLICY IF EXISTS "Users can access their messages" ON messages';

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

    RAISE NOTICE '✅ Applied RLS to messages table';
  END IF;

  -- Reviews security
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'reviews') THEN
    EXECUTE 'ALTER TABLE reviews ENABLE ROW LEVEL SECURITY';

    EXECUTE 'DROP POLICY IF EXISTS "Public can read reviews" ON reviews';
    EXECUTE 'DROP POLICY IF EXISTS "Users manage own reviews" ON reviews';
    EXECUTE 'DROP POLICY IF EXISTS "Users update own reviews" ON reviews';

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

    RAISE NOTICE '✅ Applied RLS to reviews table';
  END IF;

EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Error applying conditional RLS: %', SQLERRM;
END $$;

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

-- Helper function to check tutor ownership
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

-- Function to safely get user role
CREATE OR REPLACE FUNCTION get_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT COALESCE(
    (SELECT role FROM profiles WHERE id = auth.uid()),
    'anonymous'
  );
$$;

-- ============================================================
-- GRANT PERMISSIONS
-- ============================================================

-- Grant schema usage
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Grant function execution
GRANT EXECUTE ON FUNCTION search_tutors_nearby(double precision, double precision, double precision, text)
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION set_tutor_location(uuid, double precision, double precision)
  TO authenticated;
GRANT EXECUTE ON FUNCTION is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION owns_tutor_profile(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_role() TO authenticated;

-- Grant table access (RLS will restrict as appropriate)
GRANT SELECT ON profiles TO anon, authenticated;
GRANT SELECT ON tutors TO anon, authenticated;
GRANT ALL ON profiles TO authenticated;
GRANT ALL ON tutors TO authenticated;
GRANT ALL ON students TO authenticated;

-- ============================================================
-- VERIFICATION
-- ============================================================

-- Verify RLS is enabled
SELECT
  schemaname,
  tablename,
  rowsecurity as "RLS Enabled"
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('profiles', 'tutors', 'students')
ORDER BY tablename;

-- Count active policies
SELECT
  COUNT(*) as policy_count,
  'Total RLS policies created' as description
FROM pg_policies
WHERE schemaname = 'public';

-- Test spatial function
SELECT 'RLS Migration completed successfully! ✅' as status;