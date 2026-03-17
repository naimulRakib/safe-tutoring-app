-- ============================================================
-- Deployment Verification Script
-- Run this after both migration files to verify everything works
-- ============================================================

-- Check 1: Verify tables exist
SELECT 'Checking table existence...' as check_status;

SELECT
  table_name,
  CASE
    WHEN table_name IS NOT NULL THEN '✅ Exists'
    ELSE '❌ Missing'
  END as status
FROM (
  VALUES ('profiles'), ('tutors'), ('students')
) as expected(table_name)
LEFT JOIN information_schema.tables t ON t.table_name = expected.table_name
WHERE t.table_schema = 'public' OR t.table_name IS NULL;

-- Check 2: Verify location column type
SELECT 'Checking location column type...' as check_status;

SELECT
  column_name,
  udt_name,
  CASE
    WHEN udt_name = 'geography' THEN '✅ Correct (geography)'
    WHEN udt_name = 'geometry' THEN '⚠️  Warning (geometry - should be geography)'
    ELSE '❌ Wrong type'
  END as status
FROM information_schema.columns
WHERE table_name = 'tutors' AND column_name = 'location';

-- Check 3: Verify spatial index exists
SELECT 'Checking spatial index...' as check_status;

SELECT
  indexname,
  CASE
    WHEN indexname LIKE '%location%gist%' THEN '✅ GiST index exists'
    ELSE '❌ GiST index missing'
  END as status
FROM pg_indexes
WHERE tablename = 'tutors' AND indexname LIKE '%location%';

-- Check 4: Verify RLS is enabled
SELECT 'Checking Row Level Security...' as check_status;

SELECT
  tablename,
  CASE
    WHEN rowsecurity THEN '✅ RLS Enabled'
    ELSE '❌ RLS Disabled'
  END as status
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('profiles', 'tutors', 'students')
ORDER BY tablename;

-- Check 5: Count RLS policies
SELECT 'Checking RLS policies...' as check_status;

SELECT
  tablename,
  COUNT(*) as policy_count,
  CASE
    WHEN COUNT(*) > 0 THEN '✅ Has policies'
    ELSE '❌ No policies'
  END as status
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('profiles', 'tutors', 'students')
GROUP BY tablename
ORDER BY tablename;

-- Check 6: Test spatial function
SELECT 'Testing spatial function...' as check_status;

DO $$
BEGIN
  PERFORM search_tutors_nearby(23.7461, 90.3742, 5000, 'all');
  RAISE NOTICE '✅ Spatial function works correctly';
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING '❌ Spatial function error: %', SQLERRM;
END $$;

-- Check 7: Verify function permissions
SELECT 'Checking function permissions...' as check_status;

SELECT
  routine_name,
  CASE
    WHEN routine_name IS NOT NULL THEN '✅ Function exists'
    ELSE '❌ Function missing'
  END as status
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN ('search_tutors_nearby', 'set_tutor_location', 'is_admin')
ORDER BY routine_name;

-- Final status
SELECT
  '🎉 Deployment verification complete!' as final_status,
  'Check the results above for any ❌ or ⚠️  warnings' as next_steps;

-- Quick performance test (if you have test data)
-- SELECT COUNT(*) as tutors_with_location FROM tutors WHERE location IS NOT NULL;

SELECT 'To add test tutor data, run:' as test_data_info;
SELECT $test$
-- Example test data insertion (optional):
INSERT INTO profiles (id, username, role) VALUES
('550e8400-e29b-41d4-a716-446655440001', 'test_tutor_1', 'tutor');

INSERT INTO tutors (id, primary_area, varsity_verified, location) VALUES
('550e8400-e29b-41d4-a716-446655440001', 'Dhaka', true,
  ST_SetSRID(ST_MakePoint(90.4125181, 23.8103), 4326)::geography);

-- Then test the spatial query:
-- SELECT * FROM search_tutors_nearby(23.7461, 90.3742, 10000, 'all');
$test$ as example_test_data;