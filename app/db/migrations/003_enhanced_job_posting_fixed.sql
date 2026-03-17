-- ============================================================
-- Migration: 003_enhanced_job_posting_fixed
-- Enhanced job posting with budget ranges, time preferences, and subjects array
-- Run this in Supabase SQL Editor to add new job posting fields
-- ============================================================

-- Add new columns to tuition_jobs table
ALTER TABLE tuition_jobs ADD COLUMN IF NOT EXISTS subjects text[];
ALTER TABLE tuition_jobs ADD COLUMN IF NOT EXISTS budget_min integer;
ALTER TABLE tuition_jobs ADD COLUMN IF NOT EXISTS budget_max integer;
ALTER TABLE tuition_jobs ADD COLUMN IF NOT EXISTS hours_per_class decimal(3,1);
ALTER TABLE tuition_jobs ADD COLUMN IF NOT EXISTS days_per_week integer;
ALTER TABLE tuition_jobs ADD COLUMN IF NOT EXISTS location_accuracy double precision;

-- Update existing jobs to have backwards compatibility
UPDATE tuition_jobs
SET
  subjects = ARRAY[subject],
  budget_min = hourly_rate,
  budget_max = hourly_rate + 200,
  hours_per_class = 1,
  days_per_week = 3
WHERE subjects IS NULL;

-- Add check constraints for data integrity
DO $$
BEGIN
  -- Add constraints if they don't exist
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.constraint_column_usage
    WHERE constraint_name = 'check_subjects_not_empty'
  ) THEN
    ALTER TABLE tuition_jobs ADD CONSTRAINT check_subjects_not_empty
      CHECK (array_length(subjects, 1) > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.constraint_column_usage
    WHERE constraint_name = 'check_budget_range'
  ) THEN
    ALTER TABLE tuition_jobs ADD CONSTRAINT check_budget_range
      CHECK (budget_min > 0 AND budget_max >= budget_min);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.constraint_column_usage
    WHERE constraint_name = 'check_hours_per_class'
  ) THEN
    ALTER TABLE tuition_jobs ADD CONSTRAINT check_hours_per_class
      CHECK (hours_per_class > 0 AND hours_per_class <= 10);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.constraint_column_usage
    WHERE constraint_name = 'check_days_per_week'
  ) THEN
    ALTER TABLE tuition_jobs ADD CONSTRAINT check_days_per_week
      CHECK (days_per_week >= 1 AND days_per_week <= 7);
  END IF;
END $$;

-- Drop existing function first to avoid return type conflict
DROP FUNCTION IF EXISTS get_jobs_for_tutor_zone(uuid);

-- Create enhanced function to get jobs for tutors with enhanced matching
CREATE OR REPLACE FUNCTION get_jobs_for_tutor_zone(p_tutor_id uuid)
RETURNS TABLE (
  id               uuid,
  subjects         text[],
  student_area     text,
  preferred_areas  text[],
  budget_min       integer,
  budget_max       integer,
  hours_per_class  decimal(3,1),
  days_per_week    integer,
  description      text,
  created_at       timestamptz,
  lat              double precision,
  lng              double precision,
  distance_metres  double precision,
  match_type      text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

-- Drop existing search function if it exists
DROP FUNCTION IF EXISTS search_jobs_nearby(double precision, double precision, double precision, uuid);

-- Create function to search jobs by location with enhanced filtering
CREATE OR REPLACE FUNCTION search_jobs_nearby(
  tutor_lat   double precision,
  tutor_lng   double precision,
  radius_m    double precision,
  p_tutor_id  uuid DEFAULT NULL
)
RETURNS TABLE (
  id               uuid,
  subjects         text[],
  student_area     text,
  preferred_areas  text[],
  budget_min       integer,
  budget_max       integer,
  hours_per_class  decimal(3,1),
  days_per_week    integer,
  description      text,
  created_at       timestamptz,
  lat              double precision,
  lng              double precision,
  distance_metres  double precision
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

-- Grant permissions for the functions
GRANT EXECUTE ON FUNCTION get_jobs_for_tutor_zone(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION search_jobs_nearby(double precision, double precision, double precision, uuid) TO authenticated;

-- Update tuition_jobs_public view to include new fields
DROP VIEW IF EXISTS tuition_jobs_public;
CREATE VIEW tuition_jobs_public AS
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
  -- Calculate weekly and monthly estimates
  (COALESCE(j.budget_min, j.hourly_rate) * COALESCE(j.hours_per_class, 1) * COALESCE(j.days_per_week, 3)) as weekly_min,
  (COALESCE(j.budget_max, j.hourly_rate + 200) * COALESCE(j.hours_per_class, 1) * COALESCE(j.days_per_week, 3)) as weekly_max,
  (COALESCE(j.budget_min, j.hourly_rate) * COALESCE(j.hours_per_class, 1) * COALESCE(j.days_per_week, 3) * 4) as monthly_min,
  (COALESCE(j.budget_max, j.hourly_rate + 200) * COALESCE(j.hours_per_class, 1) * COALESCE(j.days_per_week, 3) * 4) as monthly_max
FROM tuition_jobs j
WHERE j.status = 'open';

-- Grant access to the updated view
GRANT SELECT ON tuition_jobs_public TO anon, authenticated;

-- Create index for better performance on the new fields
CREATE INDEX IF NOT EXISTS idx_tuition_jobs_subjects ON tuition_jobs USING GIN(subjects);
CREATE INDEX IF NOT EXISTS idx_tuition_jobs_budget_range ON tuition_jobs(budget_min, budget_max);
CREATE INDEX IF NOT EXISTS idx_tuition_jobs_time_prefs ON tuition_jobs(hours_per_class, days_per_week);

-- Verify the updates
SELECT 'Enhanced job posting schema migration completed! ✅' as status;