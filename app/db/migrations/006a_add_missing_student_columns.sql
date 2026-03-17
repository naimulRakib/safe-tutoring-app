-- ============================================================
-- Migration 006a: Ensure Students Table Indexes for Radar
-- ============================================================
--
-- From inspection of the live database, the students table already has:
--   ✅ primary_area text
--   ✅ tuition_details jsonb
--   ✅ tutor_priority jsonb
--   ✅ is_looking_for_tutor boolean
--   ✅ location geography(Point, 4326)  ← WKB data confirmed present
--
-- This migration ensures spatial and radar indexes exist for performance.
-- The IF NOT EXISTS guards make it safe to re-run.
-- ============================================================

-- Ensure the location column uses geography type (safe no-op if already correct)
ALTER TABLE students
  ADD COLUMN IF NOT EXISTS primary_area          text,
  ADD COLUMN IF NOT EXISTS tuition_details       jsonb,
  ADD COLUMN IF NOT EXISTS tutor_priority        jsonb,
  ADD COLUMN IF NOT EXISTS is_looking_for_tutor  boolean DEFAULT false;

-- Spatial index on students.location for fast proximity queries
CREATE INDEX IF NOT EXISTS idx_students_location_gist
  ON students USING gist(location);

-- Index for radar visibility flag
CREATE INDEX IF NOT EXISTS idx_students_looking_for_tutor
  ON students(is_looking_for_tutor) WHERE is_looking_for_tutor = true;

-- Index for zone-based matching
CREATE INDEX IF NOT EXISTS idx_students_primary_area
  ON students(primary_area) WHERE primary_area IS NOT NULL;

SELECT 'Migration 006a: Student radar indexes ensured ✅' AS status;