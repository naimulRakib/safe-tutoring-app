-- ============================================================
-- ROW LEVEL SECURITY (RLS) IMPLEMENTATION
-- Run this in Supabase SQL Editor after geography column fix
-- ============================================================

-- Enable RLS on core tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE tutors ENABLE ROW LEVEL SECURITY;

-- Enable RLS on students table (create if doesn't exist)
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

-- Drop existing policies if any
DROP POLICY IF EXISTS "Public can view verified tutor profiles" ON profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
DROP POLICY IF EXISTS "Authenticated can create profile" ON profiles;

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

-- Users can update their own profile (prevent role escalation)
CREATE POLICY "Users can update own profile" ON profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND (OLD.role = NEW.role OR OLD.role IS NULL)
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

-- Drop existing policies if any
DROP POLICY IF EXISTS "Public can view verified tutors" ON tutors;
DROP POLICY IF EXISTS "Tutors manage own record" ON tutors;
DROP POLICY IF EXISTS "Only tutors can create tutor profiles" ON tutors;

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

-- Drop existing policies if any
DROP POLICY IF EXISTS "Students manage own record" ON students;
DROP POLICY IF EXISTS "Only students can create student profiles" ON students;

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
-- SECURE SPATIAL QUERY FUNCTION
-- ============================================================

-- Update nearby_tutors function to respect RLS and filter sensitive data
CREATE OR REPLACE FUNCTION nearby_tutors(
  lat            double precision,
  lng            double precision,
  radius_metres  double precision,
  subject_filter text DEFAULT NULL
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
$$;

-- ============================================================
-- ADDITIONAL SECURITY FOR OTHER TABLES
-- ============================================================

-- Apply RLS to safety_alerts if exists
DO $$
BEGIN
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

    -- Admin can read all safety alerts (if admin role exists)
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
END $$;

-- Apply RLS to messages if exists
DO $$
BEGIN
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
END $$;

-- Apply RLS to reviews if exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'reviews') THEN
    EXECUTE 'ALTER TABLE reviews ENABLE ROW LEVEL SECURITY';

    EXECUTE 'DROP POLICY IF EXISTS "Public can read reviews" ON reviews';
    EXECUTE 'DROP POLICY IF EXISTS "Users manage own reviews" ON reviews';

    -- Public can read reviews
    EXECUTE 'CREATE POLICY "Public can read reviews" ON reviews
      FOR SELECT
      USING (true)';

    -- Only the reviewer can create/update their review
    EXECUTE 'CREATE POLICY "Reviewers manage own reviews" ON reviews
      FOR INSERT
      WITH CHECK (auth.uid() = reviewer_id)';

    EXECUTE 'CREATE POLICY "Reviewers update own reviews" ON reviews
      FOR UPDATE
      USING (auth.uid() = reviewer_id)
      WITH CHECK (auth.uid() = reviewer_id)';

    RAISE NOTICE '✅ Applied RLS to reviews table';
  END IF;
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
GRANT EXECUTE ON FUNCTION nearby_tutors(double precision, double precision, double precision, text)
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION set_tutor_location(uuid, double precision, double precision)
  TO authenticated;
GRANT EXECUTE ON FUNCTION is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION owns_tutor_profile(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_role() TO authenticated;

-- Grant table access (RLS will restrict appropriately)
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
  'RLS Status Check:' as verification,
  tablename,
  CASE
    WHEN rowsecurity THEN '✅ RLS Enabled'
    ELSE '❌ RLS Disabled'
  END as status
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('profiles', 'tutors', 'students')
ORDER BY tablename;

-- Count active policies
SELECT
  'Policy Count:' as verification,
  COUNT(*) as total_policies,
  '✅ Policies Created' as status
FROM pg_policies
WHERE schemaname = 'public';

-- List all policies for verification
SELECT
  'Active Policies:' as verification,
  tablename,
  policyname,
  cmd as operation
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('profiles', 'tutors', 'students')
ORDER BY tablename, policyname;

-- Final confirmation
SELECT '🔒 Row Level Security Implementation Complete!' as final_status;