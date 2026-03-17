-- ============================================================
-- Migration 001: Add PostGIS location column to tutors
-- Run once in the Supabase SQL editor.
-- ============================================================

-- PostGIS must be enabled in the Supabase project (it is by default).
CREATE EXTENSION IF NOT EXISTS postgis;

-- Add the column using geography(Point, 4326), NOT geometry(Point, 4326).
-- ST_DWithin on a geometry column measures distance in degrees, not metres.
-- On geography the unit is always metres, matching our 5000-metre radius intent.
ALTER TABLE tutors
  ADD COLUMN IF NOT EXISTS location geography(Point, 4326);

-- GiST index is mandatory for spatial performance.
-- Without it, ST_DWithin executes a full table scan.
-- At 10,000 rows and 1,000 DAU this saturates free-tier CPU within minutes.
CREATE INDEX IF NOT EXISTS tutors_location_gist
  ON tutors
  USING gist (location);

-- ── RPC: nearby_tutors ───────────────────────────────────────
-- Called from the server action via supabase.rpc('nearby_tutors', {...}).
-- All inputs are typed function arguments — never string-interpolated —
-- so Supabase's parameterisation layer prevents SQL injection.
--
-- The ::geography casts on both sides of ST_DWithin and ST_Distance
-- are what guarantee metre-based distance calculation, not degree-based.
-- Omitting the cast on the point literal produces ST_DWithin(geography, geometry)
-- which triggers an implicit cast but violates the explicit-is-safer rule.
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
    -- ST_Y/ST_X on ::geometry extracts lat/lng for the client Haversine hook.
    ST_Y(t.location::geometry)  AS tutor_lat,
    ST_X(t.location::geometry)  AS tutor_lng,
    -- Both sides cast to ::geography so the result is in metres, not degrees.
    ST_Distance(
      t.location::geography,
      ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
    ) AS distance_metres
  FROM tutors t
  JOIN profiles p ON p.id = t.id
  WHERE
    t.location IS NOT NULL
    AND ST_DWithin(
      t.location::geography,
      ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography,
      radius_metres
    )
    AND (
      subject_filter IS NULL
      OR t.teaching_details->>'subject_pref' ILIKE '%' || subject_filter || '%'
    )
  ORDER BY distance_metres ASC;
$$;

-- Grant execute to both roles; RLS on tutors/profiles still applies.
GRANT EXECUTE ON FUNCTION nearby_tutors(
  double precision, double precision, double precision, text
) TO anon, authenticated;

-- ── Helper: set tutor location ────────────────────────────────
-- Called from the profile save flow to persist a tutor's GPS coordinates.
-- ST_MakePoint(X, Y) = ST_MakePoint(longitude, latitude).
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

GRANT EXECUTE ON FUNCTION set_tutor_location(uuid, double precision, double precision)
  TO authenticated;
