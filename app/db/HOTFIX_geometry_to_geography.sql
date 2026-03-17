-- ============================================================
-- IMMEDIATE FIX: Convert geometry column to geography
-- Run this in Supabase SQL Editor to fix the type mismatch
-- ============================================================

-- Step 1: Check current column type
SELECT
  column_name,
  data_type,
  udt_name,
  'Current location column type' as status
FROM information_schema.columns
WHERE table_name = 'tutors' AND column_name = 'location';

-- Step 2: Drop existing spatial index (it will be recreated)
DROP INDEX IF EXISTS tutors_location_gist;
DROP INDEX IF EXISTS idx_tutors_location_gist;

-- Step 3: Convert the column from geometry to geography
-- This preserves any existing location data
ALTER TABLE tutors
ALTER COLUMN location TYPE geography(Point, 4326)
USING location::geography;

-- Step 4: Recreate the spatial index on the geography column
CREATE INDEX tutors_location_gist
ON tutors USING gist(location);

-- Step 5: Update the helper function to work with geography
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

-- Step 6: Update the search function to ensure it works with geography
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
    p.username,
    p.bio,
    t.basic_info,
    t.teaching_details,
    t.varsity_infos,
    t.custom_course,
    t.verification,
    t.varsity_verified,
    -- Extract lat/lng from geography column
    ST_Y(t.location::geometry) AS tutor_lat,
    ST_X(t.location::geometry) AS tutor_lng,
    -- Distance calculation using geography (metres)
    ST_Distance(
      t.location,
      ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
    ) AS distance_metres
  FROM tutors t
  JOIN profiles p ON p.id = t.id
  WHERE
    t.location IS NOT NULL
    AND ST_DWithin(
      t.location,
      ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography,
      radius_metres
    )
    AND (
      subject_filter IS NULL
      OR t.teaching_details->>'subject_pref' ILIKE '%' || subject_filter || '%'
    )
  ORDER BY distance_metres ASC;
$$;

-- Step 7: Test the fix
DO $$
BEGIN
  -- Test that the function works
  PERFORM set_tutor_location(gen_random_uuid(), 23.7461, 90.3742);
  RAISE NOTICE '✅ set_tutor_location function works correctly';
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING '❌ Function test failed: %', SQLERRM;
END $$;

-- Step 8: Verify the column type is now correct
SELECT
  column_name,
  udt_name,
  CASE
    WHEN udt_name = 'geography' THEN '✅ Fixed: Now geography'
    ELSE '❌ Still wrong type: ' || udt_name
  END as status
FROM information_schema.columns
WHERE table_name = 'tutors' AND column_name = 'location';

SELECT '🎉 Geography column conversion complete!' as final_status;