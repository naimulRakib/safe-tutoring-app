-- ============================================================
-- RLS Testing Script
-- Run these queries to test Row Level Security policies
-- ============================================================

-- Test 1: Public can view verified tutors (should return only verified)
SELECT
  id, username, primary_area, varsity_verified,
  verification->>'is_verified' as is_verified
FROM tutors t
LEFT JOIN profiles p ON p.id = t.id
WHERE location IS NOT NULL;

-- Test 2: Check spatial search respects RLS
SELECT * FROM search_tutors_nearby(23.7461, 90.3742, 5000, 'all');

-- Test 3: Verify sensitive data is filtered for public
-- (should not show NID or sensitive verification docs)
SELECT
  id,
  verification,
  CASE
    WHEN verification ? 'nid_url' THEN 'EXPOSED: NID URL visible to public!'
    ELSE 'SAFE: NID URL properly filtered'
  END as nid_security_check
FROM tutors
LIMIT 5;

-- Test 4: Check profile access (run as authenticated user)
-- SET role authenticated;
-- SELECT * FROM profiles WHERE role = 'tutor';

-- Test 5: Test unauthorized access (should be blocked)
-- Attempt to access another user's profile
-- SELECT * FROM profiles WHERE id != auth.uid();

-- Test 6: Verify location data security
-- Check if exact coordinates are exposed appropriately
SELECT
  id,
  primary_area,
  ST_Y(location::geometry) as lat,
  ST_X(location::geometry) as lng,
  'Location precision check' as security_note
FROM tutors
WHERE location IS NOT NULL
LIMIT 3;

-- ============================================================
-- RLS Policy Verification
-- ============================================================

-- List all policies to verify they're active
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;