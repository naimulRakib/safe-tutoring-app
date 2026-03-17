-- ============================================================
-- Migration: 003_add_job_location
--
-- Adds spatial columns to tuition_jobs so tutors can scan the
-- radar and discover nearby student job postings.
--
-- Changes:
--   • tuition_jobs.lat          double precision (nullable)
--   • tuition_jobs.lng          double precision (nullable)
--   • tuition_jobs.location_geo geography(Point, 4326) (nullable)
--   • GiST index on location_geo
--   • search_jobs_nearby() PostGIS function
--
-- Nullability is intentional: jobs posted without a geo-cookie
-- present (e.g. from desktop before location permission) will
-- simply not appear in the tutor radar. The text 'location'
-- field still shows the area name on the job board list view.
--
-- Run in Supabase SQL Editor AFTER 002_implement_rls_policies.
-- ============================================================

-- Enable PostGIS if not already enabled (safe to re-run)
CREATE EXTENSION IF NOT EXISTS postgis;

-- Add coordinate columns (nullable — posted without GPS is OK)
ALTER TABLE tuition_jobs ADD COLUMN IF NOT EXISTS lat double precision;
ALTER TABLE tuition_jobs ADD COLUMN IF NOT EXISTS lng double precision;

-- Add geography column derived from lat/lng for spatial queries
ALTER TABLE tuition_jobs
  ADD COLUMN IF NOT EXISTS location_geo geography(Point, 4326);

-- GiST spatial index — mandatory for O(log n) ST_DWithin performance
CREATE INDEX IF NOT EXISTS idx_tuition_jobs_location_gist
  ON tuition_jobs USING gist(location_geo);

-- Backfill location_geo from lat/lng for any existing rows that already
-- have coordinates (safe no-op if no rows have lat/lng yet)
UPDATE tuition_jobs
SET location_geo = ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
WHERE lat IS NOT NULL AND lng IS NOT NULL AND location_geo IS NULL;

-- ============================================================
-- SPATIAL SEARCH FUNCTION FOR JOB LISTINGS
--
-- Returns open tuition jobs posted within radius_m of the
-- calling tutor's GPS position, sorted by distance ascending.
--
-- SECURITY DEFINER: runs as function owner (superuser), so it
-- can read tuition_jobs even when called by the anon role.
-- All input params flow through PostGIS functions — never
-- string-interpolated — so there is no injection surface.
-- ============================================================

CREATE OR REPLACE FUNCTION search_jobs_nearby(
  tutor_lat  double precision,
  tutor_lng  double precision,
  radius_m   double precision,
  subj       text DEFAULT NULL
)
RETURNS TABLE (
  id               uuid,
  subject          text,
  location         text,
  hourly_rate      integer,
  description      text,
  status           text,
  created_at       timestamptz,
  job_lat          double precision,
  job_lng          double precision,
  distance_metres  double precision
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION search_jobs_nearby(double precision, double precision, double precision, text)
  TO anon, authenticated;

-- Confirmation
SELECT 'Migration 003: tuition_jobs spatial columns + search_jobs_nearby() added ✅' AS status;
