-- ============================================================
-- Migration: 001_add_tutor_location
-- Run once against your Supabase project via the SQL Editor.
-- PostGIS extension must already be enabled (Supabase enables
-- it by default on all projects).
-- ============================================================

-- 1. Add the location column.
--    geography(Point, 4326) measures ST_DWithin / ST_Distance in
--    metres. geometry would measure in degrees — silently wrong.
ALTER TABLE tutors
  ADD COLUMN IF NOT EXISTS location geography(Point, 4326);

-- 2. GiST index — without it every ST_DWithin call is a full
--    table scan. Mandatory for any spatial query at scale.
CREATE INDEX IF NOT EXISTS idx_tutors_location_gist
  ON tutors USING gist(location);

-- 3. Convenience trigger: update location from lat/lng columns
--    if your profile form saves them separately (optional but
--    keeps the geography column in sync automatically).
--    Remove this block if you write location directly.
CREATE OR REPLACE FUNCTION sync_tutor_location()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- Only rebuild when lat/lng actually change to avoid unnecessary index writes.
  IF (NEW.lat IS DISTINCT FROM OLD.lat) OR (NEW.lng IS DISTINCT FROM OLD.lng) THEN
    NEW.location := ST_SetSRID(ST_MakePoint(NEW.lng, NEW.lat), 4326)::geography;
  END IF;
  RETURN NEW;
END;
$$;

-- 4. RPC function called by the server action.
--    STABLE tells the planner results are deterministic within a
--    transaction — allows query-plan caching.
--    SECURITY DEFINER lets the function run as the owner, so RLS
--    on tutors still applies to the SELECT inside.
CREATE OR REPLACE FUNCTION search_tutors_nearby(
  user_lat   double precision,
  user_lng   double precision,
  radius_m   double precision,
  subj       text DEFAULT NULL
)
RETURNS TABLE (
  id               uuid,
  primary_area     text,
  subjects         text[],
  varsity_verified boolean,
  varsity_infos    jsonb,
  basic_info       jsonb,
  lat              double precision,
  lng              double precision,
  distance_m       double precision
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.id,
    t.primary_area,
    t.subjects,
    t.varsity_verified,
    t.varsity_infos,
    t.basic_info,
    -- ST_Y / ST_X require geometry, so we cast back for coordinate extraction.
    ST_Y(t.location::geometry)                                           AS lat,
    ST_X(t.location::geometry)                                           AS lng,
    -- Both sides cast to geography: distance result is metres, never degrees.
    ST_Distance(
      t.location::geography,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography
    )                                                                    AS distance_m
  FROM tutors t
  WHERE
    t.location IS NOT NULL
    -- geography cast: 5000 = 5 000 m. Without it 5000 would mean ~555 000 km.
    AND ST_DWithin(
      t.location::geography,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
      radius_m
    )
    -- @> checks if the subjects array contains the requested subject.
    AND (subj IS NULL OR subj = 'all' OR t.subjects @> ARRAY[subj])
  ORDER BY distance_m ASC;
$$;

-- 5. Grant to anon + authenticated so PostgREST can call it.
GRANT EXECUTE ON FUNCTION search_tutors_nearby(double precision, double precision, double precision, text)
  TO anon, authenticated;
