-- ============================================================
-- Migration: 001_add_tutor_location_drizzle
-- Run once against your Supabase project via SQL Editor or Drizzle migration.
-- PostGIS extension must already be enabled (Supabase enables it by default).
--
-- This migration uses raw SQL to create the PostGIS function that will be
-- called from the Drizzle-powered server action.
-- ============================================================

-- Enable PostGIS if not already enabled
CREATE EXTENSION IF NOT EXISTS postgis;

-- Ensure tables exist (these should already exist from your original schema)
DO $$
BEGIN
  -- Check if profiles table exists
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'profiles') THEN
    CREATE TABLE profiles (
      id uuid PRIMARY KEY,
      username text,
      bio text,
      role text
    );
  END IF;

  -- Check if tutors table exists
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'tutors') THEN
    CREATE TABLE tutors (
      id uuid PRIMARY KEY,
      primary_area text,
      basic_info jsonb,
      teaching_details jsonb,
      varsity_infos jsonb,
      custom_course jsonb,
      verification jsonb,
      varsity_verified boolean DEFAULT false
    );
  END IF;
END $$;

-- Add location column if not exists
-- geography(Point, 4326) measures ST_DWithin/ST_Distance in metres, not degrees
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'tutors' AND column_name = 'location'
  ) THEN
    ALTER TABLE tutors ADD COLUMN location geography(Point, 4326);
  END IF;
END $$;

-- GiST index — mandatory for spatial performance at scale
CREATE INDEX IF NOT EXISTS idx_tutors_location_gist
  ON tutors USING gist(location);

-- Raw SQL function for spatial query with proper parameterization
-- All arguments are passed through Drizzle sql template placeholders
-- The ::geography casts guarantee metre-based distance calculation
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
    -- Both sides cast to geography: distance result is metres, never degrees
    ST_Distance(
      t.location::geography,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography
    ) AS distance_metres
  FROM tutors t
  LEFT JOIN profiles p ON p.id = t.id
  WHERE
    t.location IS NOT NULL
    -- geography cast: radius_m is metres. Without cast it would be ~degrees
    AND ST_DWithin(
      t.location::geography,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
      radius_m
    )
    -- Array and JSONB subject filtering using @> operator and ILIKE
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

-- Grant execute permissions for both anon and authenticated users
GRANT EXECUTE ON FUNCTION search_tutors_nearby(double precision, double precision, double precision, text)
  TO anon, authenticated;