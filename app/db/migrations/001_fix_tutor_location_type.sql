-- ============================================================
-- Migration: 001_fix_tutor_location_type
-- Fixes geographical type mismatch and ensures proper PostGIS setup
-- Run this BEFORE 002_implement_rls_policies.sql
-- ============================================================

-- Enable PostGIS if not already enabled
CREATE EXTENSION IF NOT EXISTS postgis;

-- Check current column type and convert if needed
DO $$
DECLARE
    current_type text;
BEGIN
    -- Get current column type
    SELECT data_type INTO current_type
    FROM information_schema.columns
    WHERE table_name = 'tutors' AND column_name = 'location';

    -- If column exists and is geometry, convert to geography
    IF current_type IS NOT NULL THEN
        RAISE NOTICE 'Found existing location column of type: %', current_type;

        -- Drop existing index if it exists
        DROP INDEX IF EXISTS idx_tutors_location_gist;
        DROP INDEX IF EXISTS tutors_location_gist;

        -- Convert geometry to geography if needed
        IF current_type = 'USER-DEFINED' THEN
            -- Check if it's geometry by trying to access it
            BEGIN
                PERFORM ST_SRID(location) FROM tutors LIMIT 1;
                RAISE NOTICE 'Converting geometry column to geography';

                -- Convert existing geometry data to geography
                ALTER TABLE tutors
                ALTER COLUMN location TYPE geography(Point, 4326)
                USING location::geography;

            EXCEPTION WHEN OTHERS THEN
                RAISE NOTICE 'Column may already be geography type';
            END;
        END IF;
    ELSE
        -- Create new geography column if it doesn't exist
        ALTER TABLE tutors ADD COLUMN location geography(Point, 4326);
    END IF;
END $$;

-- Ensure proper GiST index on geography column
CREATE INDEX IF NOT EXISTS idx_tutors_location_gist
  ON tutors USING gist(location);

-- ============================================================
-- FIXED SPATIAL QUERY FUNCTION
-- ============================================================

-- Drop and recreate the function with proper geography handling
DROP FUNCTION IF EXISTS search_tutors_nearby(double precision, double precision, double precision, text);
DROP FUNCTION IF EXISTS nearby_tutors(double precision, double precision, double precision, text);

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
    COALESCE(p.username, 'Anonymous') as username,
    p.bio,
    t.basic_info,
    t.teaching_details,
    t.varsity_infos,
    t.custom_course,
    t.verification,
    COALESCE(t.varsity_verified, false) as varsity_verified,
    -- Extract coordinates from geography column
    ST_Y(t.location::geometry) AS tutor_lat,
    ST_X(t.location::geometry) AS tutor_lng,
    -- Distance calculation using geography (metres)
    ST_Distance(
      t.location,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography
    ) AS distance_metres
  FROM tutors t
  LEFT JOIN profiles p ON p.id = t.id
  WHERE
    t.location IS NOT NULL
    -- Spatial filter using geography (metres)
    AND ST_DWithin(
      t.location,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
      radius_m
    )
    -- Subject filtering
    AND (
      subj IS NULL
      OR subj = 'all'
      OR subj = ''
      OR (
        CASE
          WHEN jsonb_typeof(t.teaching_details->'subject_pref') = 'array'
          THEN t.teaching_details->'subject_pref' @> to_jsonb(subj)
          WHEN t.teaching_details->'subject_pref' IS NOT NULL
          THEN t.teaching_details->>'subject_pref' ILIKE '%' || subj || '%'
          ELSE false
        END
      )
    )
  ORDER BY distance_metres ASC
  LIMIT 50; -- Reasonable limit for performance
$$;

-- Helper function to set tutor location (geography type)
CREATE OR REPLACE FUNCTION set_tutor_location(
  tutor_id uuid,
  lat      double precision,
  lng      double precision
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE tutors
  SET location = ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
  WHERE id = tutor_id;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION search_tutors_nearby(double precision, double precision, double precision, text)
  TO anon, authenticated;

GRANT EXECUTE ON FUNCTION set_tutor_location(uuid, double precision, double precision)
  TO authenticated;

-- ============================================================
-- VERIFICATION AND TESTING
-- ============================================================

-- Verify the column type is now geography
DO $$
DECLARE
    geography_count integer;
BEGIN
    -- Check if location column is properly set as geography
    SELECT COUNT(*) INTO geography_count
    FROM information_schema.columns
    WHERE table_name = 'tutors'
    AND column_name = 'location'
    AND udt_name = 'geography';

    IF geography_count = 1 THEN
        RAISE NOTICE '✅ Location column is properly configured as geography(Point, 4326)';
    ELSE
        RAISE WARNING '❌ Location column type verification failed';
    END IF;
END $$;

-- Test the spatial function
SELECT 'Testing spatial function...' as status;

-- This should work without errors if everything is set up correctly
SELECT COUNT(*) as tutor_count, 'tutors with location data' as description
FROM tutors
WHERE location IS NOT NULL;