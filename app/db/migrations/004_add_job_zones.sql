-- ============================================================
-- Migration: 004_add_job_zones
--
-- Adds zone-based location columns to tuition_jobs so that:
--   • Students can pick their own neighbourhood when posting.
--   • Students can list multiple preferred teaching zones.
--   • Tutors' radar matches jobs by zone, not just GPS radius.
--
-- Changes:
--   • tuition_jobs.student_area  TEXT (nullable, the poster's zone)
--   • tuition_jobs.preferred_areas TEXT[] (nullable, extra desired zones)
--   • B-tree index on student_area for equality queries
--   • GIN   index on preferred_areas for @> (contains) array queries
--   • Supabase RPC get_jobs_for_tutor_zone(p_tutor_id uuid)
--
-- Run in Supabase SQL Editor AFTER 003_add_job_location.
-- ============================================================

-- ── New columns ───────────────────────────────────────────────────────────────

-- GPS columns (added by 003 if that migration was run — safe to re-apply)
ALTER TABLE tuition_jobs ADD COLUMN IF NOT EXISTS lat  double precision;
ALTER TABLE tuition_jobs ADD COLUMN IF NOT EXISTS lng  double precision;

-- Zone-based columns (new in this migration)
ALTER TABLE tuition_jobs
  ADD COLUMN IF NOT EXISTS student_area    TEXT;

ALTER TABLE tuition_jobs
  ADD COLUMN IF NOT EXISTS preferred_areas TEXT[];

-- ── Indexes ──────────────────────────────────────────────────────────────────

-- B-tree on student_area for fast equality joins
CREATE INDEX IF NOT EXISTS idx_tuition_jobs_student_area
  ON tuition_jobs(student_area)
  WHERE student_area IS NOT NULL;

-- GIN on preferred_areas for array-containment (@>) queries
CREATE INDEX IF NOT EXISTS idx_tuition_jobs_preferred_areas
  ON tuition_jobs USING gin(preferred_areas);

-- ── Backfill: copy existing text location into student_area ──────────────────
-- Safe no-op if both columns are already populated.
UPDATE tuition_jobs
  SET student_area = location
  WHERE student_area IS NULL
    AND location IS NOT NULL
    AND location <> '';

-- ============================================================
-- Supabase RPC: get_jobs_for_tutor_zone
--
-- Returns open tuition jobs that match a tutor's primary area,
-- split into:
--   PRIMARY  (match_rank=1) — student's own area = tutor's area
--   OPTIONAL (match_rank=3) — tutor's area is in student's
--                             preferred_areas list
--
-- The returned shape mirrors the object consumed by MapDisplay /
-- RadarSidebar so no client-side remapping is needed:
--   name        = subject
--   budget      = hourly_rate
--   lat / lng   = GPS coords (may be NULL — client uses ZONE_CENTROIDS)
--   primary_area = student_area
--   is_job      = true  (tells MapDisplay to render jobIcon)
--
-- SECURITY DEFINER: runs as function owner so it can read
-- tuition_jobs even via the anon role.
-- ============================================================

CREATE OR REPLACE FUNCTION get_jobs_for_tutor_zone(p_tutor_id uuid)
RETURNS TABLE (
  id               uuid,
  name             text,
  budget           integer,
  lat              double precision,
  lng              double precision,
  primary_area     text,
  description      text,
  created_at       timestamptz,
  match_type       text,
  match_rank       integer,
  is_job           boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH tutor_area AS (
    SELECT primary_area FROM tutors WHERE id = p_tutor_id LIMIT 1
  )

  -- PRIMARY: student's own area matches the tutor's area exactly
  SELECT
    j.id,
    j.subject        AS name,
    j.hourly_rate    AS budget,
    j.lat,
    j.lng,
    j.student_area   AS primary_area,
    j.description,
    j.created_at,
    'PRIMARY'        AS match_type,
    1                AS match_rank,
    true             AS is_job
  FROM tuition_jobs j
  CROSS JOIN tutor_area t
  WHERE j.status = 'open'
    AND j.student_area IS NOT NULL
    AND j.student_area = t.primary_area

  UNION ALL

  -- OPTIONAL: tutor's area is inside the student's preferred_areas list
  SELECT
    j.id,
    j.subject        AS name,
    j.hourly_rate    AS budget,
    j.lat,
    j.lng,
    j.student_area   AS primary_area,
    j.description,
    j.created_at,
    'OPTIONAL'       AS match_type,
    3                AS match_rank,
    true             AS is_job
  FROM tuition_jobs j
  CROSS JOIN tutor_area t
  WHERE j.status = 'open'
    AND j.preferred_areas IS NOT NULL
    AND j.preferred_areas @> ARRAY[t.primary_area]
    -- exclude rows already returned in the PRIMARY branch above
    AND (j.student_area IS DISTINCT FROM t.primary_area)

  ORDER BY match_rank ASC;
$$;

GRANT EXECUTE ON FUNCTION get_jobs_for_tutor_zone(uuid) TO authenticated;

-- Confirmation
SELECT 'Migration 004: tuition_jobs zone columns + get_jobs_for_tutor_zone() added ✅' AS status;
