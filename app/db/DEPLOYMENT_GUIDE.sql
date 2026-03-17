-- ============================================================
-- QUICK DEPLOYMENT GUIDE
-- ============================================================

-- Step 1: Fix column type issue (run this first)
\i app/db/migrations/001_fix_tutor_location_type.sql

-- Step 2: Implement RLS security (run this second)
\i app/db/migrations/002_implement_rls_policies_fixed.sql

-- Step 3: Verify deployment
\i app/db/test_deployment.sql

-- ============================================================
-- TROUBLESHOOTING
-- ============================================================

-- If you get "geometry vs geography" errors:
-- 1. Check current column type:
SELECT
  column_name,
  data_type,
  udt_name
FROM information_schema.columns
WHERE table_name = 'tutors' AND column_name = 'location';

-- 2. If it shows geometry, manually convert:
ALTER TABLE tutors
ALTER COLUMN location TYPE geography(Point, 4326)
USING location::geography;

-- 3. Recreate the index:
DROP INDEX IF EXISTS idx_tutors_location_gist;
CREATE INDEX idx_tutors_location_gist ON tutors USING gist(location);

-- ============================================================
-- PRODUCTION CHECKLIST
-- ============================================================

-- ✅ Column is geography(Point, 4326) - ensures metre-based calculations
-- ✅ GiST index exists - ensures spatial queries perform well
-- ✅ RLS policies active - protects user data
-- ✅ Functions use SECURITY DEFINER - maintains proper permissions
-- ✅ Sensitive data filtered - NID/verification docs protected
-- ✅ Connection pooling configured - max:1, prepare:false, port 6543

-- Ready for production! 🚀