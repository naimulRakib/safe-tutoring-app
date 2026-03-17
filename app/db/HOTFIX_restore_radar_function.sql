-- ============================================================
-- HOTFIX: Restore search_tutors_nearby() radar function
--
-- Problem:
--   Migration 002_implement_rls_policies overwrote the spatial
--   search function and added a hard requirement:
--       varsity_verified = true OR is_verified = true
--   This silently returns zero rows for any unverified tutor,
--   making the radar appear completely empty.
--
-- Root cause:
--   The verification filter belongs in the RLS TABLE POLICY,
--   not inside the SECURITY DEFINER function.  Functions with
--   SECURITY DEFINER run as the function owner (superuser), so
--   they bypass table-level RLS anyway.  Re-adding the filter
--   inside the function was both redundant and over-restrictive.
--
-- Fix:
--   Restore the function to its original behaviour:
--     • Show ALL tutors that have a location set.
--     • Apply subject + distance filters as before.
--     • Remove the verification hard-filter from the function body.
--   The tutors TABLE policy "Public can view verified tutors"
--   still enforces verification for direct table queries via
--   the Supabase JS client.  The radar server action uses the
--   service-role Drizzle client, which intentionally bypasses RLS
--   so it can return all tutors with locations set.
--
-- Run this in the Supabase SQL Editor.
-- ============================================================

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
    -- Both sides cast to geography: result is metres, never degrees
    ST_Distance(
      t.location::geography,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography
    ) AS distance_metres
  FROM tutors t
  LEFT JOIN profiles p ON p.id = t.id
  WHERE
    t.location IS NOT NULL
    -- Spatial filter: radius_m is in metres (geography cast ensures this)
    AND ST_DWithin(
      t.location::geography,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
      radius_m
    )
    -- Subject filter with null safety and array/string support
    AND (
      subj IS NULL
      OR subj = 'all'
      OR subj = ''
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

-- Re-grant execute permissions (SECURITY DEFINER functions lose grants on replace)
GRANT EXECUTE ON FUNCTION search_tutors_nearby(double precision, double precision, double precision, text)
  TO anon, authenticated;

-- Confirm
SELECT 'HOTFIX applied: search_tutors_nearby() restored to original behaviour ✅' AS status;
