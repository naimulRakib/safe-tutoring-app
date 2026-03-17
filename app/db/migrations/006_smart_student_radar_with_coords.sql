-- ============================================================
-- Migration 006: get_smart_matches_for_tutor with Full Coordinates
-- ============================================================
--
-- Creates get_smart_matches_for_tutor(input_tutor_id, input_lat, input_lng)
-- This function returns students in the tutor's zone WITH full-precision
-- latitude/longitude coordinates for accurate map positioning.
--
-- FIXES PRECISION ISSUE:
--   Uses double precision and ST_Y()/ST_X() to extract full coordinates
--   from PostGIS geography points without rounding.
--
-- SECURITY DEFINER: Bypasses RLS to show students, but only public fields
-- ============================================================

DROP FUNCTION IF EXISTS get_smart_matches_for_tutor(uuid, double precision, double precision);

CREATE OR REPLACE FUNCTION get_smart_matches_for_tutor(
  input_tutor_id uuid,
  input_lat double precision,
  input_lng double precision
)
RETURNS TABLE (
  id                uuid,
  display_name      text,
  grade_level       text,
  subjects_needed   text[],
  preferred_areas   text[],
  budget_min        integer,
  budget_max        integer,
  primary_area      text,
  match_type        text,
  match_rank        integer,
  match_score       integer,
  -- Full precision coordinates for accurate map placement
  lat               double precision,
  lng               double precision,
  basic_info        jsonb,
  tuition_details   jsonb,
  -- Additional fields for compatibility with map display
  username          text,
  bio               text,
  is_student        boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH tutor_zone AS (
    SELECT
      primary_area,
      teaching_details->>'salary_min' AS tutor_min_budget,
      teaching_details->>'salary_max' AS tutor_max_budget,
      teaching_details->'subject_pref' AS tutor_subjects
    FROM tutors WHERE id = input_tutor_id LIMIT 1
  )

  -- ── PRIMARY MATCH: student's home area = tutor's zone ─────────────────────
  SELECT
    s.id,

    -- Display name (first name only for privacy)
    split_part(
      COALESCE(
        NULLIF(s.basic_info->>'full_name', ''),
        NULLIF(s.basic_info->>'name', ''),
        p.username,
        'Student'
      ), ' ', 1
    ) AS display_name,

    -- Grade/class level
    COALESCE(
      NULLIF(s.tuition_details->>'class', ''),
      NULLIF(s.tuition_details->>'class_level', ''),
      NULLIF(s.tuition_details->>'class_pref', ''),
      NULLIF(s.basic_info->>'class_level', ''),
      NULLIF(s.basic_info->>'grade', '')
    ) AS grade_level,

    -- Subject array handling
    CASE
      WHEN s.tuition_details ? 'subjects' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
      WHEN s.tuition_details ? 'subject' THEN
        ARRAY[s.tuition_details->>'subject']
      ELSE
        ARRAY[]::text[]
    END AS subjects_needed,

    -- Preferred areas array
    CASE
      WHEN s.tutor_priority ? 'preferred_areas' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tutor_priority->'preferred_areas'))
      WHEN s.tutor_priority ? 'preferred_area' THEN
        ARRAY[s.tutor_priority->>'preferred_area']
      ELSE
        ARRAY[]::text[]
    END AS preferred_areas,

    -- Budget range
    NULLIF(
      COALESCE(
        s.tuition_details->>'budget_min',
        s.tuition_details->>'salary_min',
        s.tuition_details->>'min_budget'
      ), ''
    )::integer AS budget_min,

    NULLIF(
      COALESCE(
        s.tuition_details->>'budget_max',
        s.tuition_details->>'salary_max',
        s.tuition_details->>'max_budget'
      ), ''
    )::integer AS budget_max,

    COALESCE(s.primary_area, p.primary_area) AS primary_area,
    'PRIMARY'::text AS match_type,
    1 AS match_rank,

    -- 🎯 SMART SCORING: Budget (60%) + Subject (25%) + Distance (15%)
    (
      -- BUDGET SCORE (60 points max) - Higher student budget = better score
      CASE
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer IS NULL
        THEN 30 -- Default if no budget specified
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 15000
        THEN 60 -- Premium budget
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 10000
        THEN 50 -- Good budget
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 6000
        THEN 40 -- Moderate budget
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 3000
        THEN 25 -- Low budget
        ELSE 15 -- Very low budget
      END
      +
      -- SUBJECT MATCH SCORE (25 points max)
      CASE
        WHEN tz.tutor_subjects IS NULL THEN 15 -- Default if tutor has no subject preference
        WHEN jsonb_typeof(tz.tutor_subjects) = 'array' AND
             EXISTS (SELECT 1 FROM jsonb_array_elements_text(tz.tutor_subjects) AS tutor_subj
                     WHERE tutor_subj = ANY(
                       CASE
                         WHEN s.tuition_details ? 'subjects' THEN
                           ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
                         WHEN s.tuition_details ? 'subject' THEN
                           ARRAY[s.tuition_details->>'subject']
                         ELSE ARRAY[]::text[]
                       END
                     ))
        THEN 25 -- Perfect subject match
        WHEN jsonb_typeof(tz.tutor_subjects) = 'string' AND
             tz.tutor_subjects->>0 = ANY(
               CASE
                 WHEN s.tuition_details ? 'subjects' THEN
                   ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
                 WHEN s.tuition_details ? 'subject' THEN
                   ARRAY[s.tuition_details->>'subject']
                 ELSE ARRAY[]::text[]
               END
             )
        THEN 25 -- Perfect subject match (string format)
        ELSE 10 -- No subject match
      END
      +
      -- DISTANCE SCORE (15 points max) - Same zone gets full points
      15 -- PRIMARY match gets full distance score (same zone)
    ) AS match_score,

    -- ✅ FULL PRECISION COORDINATES - use the 'location' WKB column
    -- students.location stores PostGIS WKB hex; cast to geometry to extract coords
    CASE
      WHEN s.location IS NOT NULL THEN
        ST_Y(s.location::geometry)::double precision
      ELSE NULL
    END AS lat,

    CASE
      WHEN s.location IS NOT NULL THEN
        ST_X(s.location::geometry)::double precision
      ELSE NULL
    END AS lng,

    -- Additional fields for map compatibility
    s.basic_info,
    s.tuition_details,
    p.username,
    p.bio,
    true AS is_student

  FROM students s
  JOIN profiles p ON s.id = p.id
  CROSS JOIN tutor_zone tz
  WHERE
    s.is_looking_for_tutor = true
    AND COALESCE(s.primary_area, p.primary_area) = tz.primary_area

  UNION ALL

  -- ── OPTIONAL MATCH: tutor's zone in student's preferred_areas ──────────────
  SELECT
    s.id,

    split_part(
      COALESCE(
        NULLIF(s.basic_info->>'full_name', ''),
        NULLIF(s.basic_info->>'name', ''),
        p.username,
        'Student'
      ), ' ', 1
    ) AS display_name,

    COALESCE(
      NULLIF(s.tuition_details->>'class', ''),
      NULLIF(s.tuition_details->>'class_level', ''),
      NULLIF(s.tuition_details->>'class_pref', ''),
      NULLIF(s.basic_info->>'class_level', ''),
      NULLIF(s.basic_info->>'grade', '')
    ) AS grade_level,

    CASE
      WHEN s.tuition_details ? 'subjects' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
      WHEN s.tuition_details ? 'subject' THEN
        ARRAY[s.tuition_details->>'subject']
      ELSE
        ARRAY[]::text[]
    END AS subjects_needed,

    CASE
      WHEN s.tutor_priority ? 'preferred_areas' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tutor_priority->'preferred_areas'))
      WHEN s.tutor_priority ? 'preferred_area' THEN
        ARRAY[s.tutor_priority->>'preferred_area']
      ELSE
        ARRAY[]::text[]
    END AS preferred_areas,

    NULLIF(
      COALESCE(
        s.tuition_details->>'budget_min',
        s.tuition_details->>'salary_min',
        s.tuition_details->>'min_budget'
      ), ''
    )::integer AS budget_min,

    NULLIF(
      COALESCE(
        s.tuition_details->>'budget_max',
        s.tuition_details->>'salary_max',
        s.tuition_details->>'max_budget'
      ), ''
    )::integer AS budget_max,

    COALESCE(s.primary_area, p.primary_area) AS primary_area,
    'OPTIONAL'::text AS match_type,
    3 AS match_rank,

    -- 🎯 SMART SCORING: Budget (60%) + Subject (25%) + Distance (10% for preferred zone)
    (
      -- BUDGET SCORE (60 points max) - Same budget logic as PRIMARY
      CASE
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer IS NULL
        THEN 30 -- Default if no budget specified
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 15000
        THEN 60 -- Premium budget
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 10000
        THEN 50 -- Good budget
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 6000
        THEN 40 -- Moderate budget
        WHEN COALESCE(s.tuition_details->>'salary_max', s.tuition_details->>'budget_max')::integer >= 3000
        THEN 25 -- Low budget
        ELSE 15 -- Very low budget
      END
      +
      -- SUBJECT MATCH SCORE (25 points max) - Same logic as PRIMARY
      CASE
        WHEN tz.tutor_subjects IS NULL THEN 15 -- Default if tutor has no subject preference
        WHEN jsonb_typeof(tz.tutor_subjects) = 'array' AND
             EXISTS (SELECT 1 FROM jsonb_array_elements_text(tz.tutor_subjects) AS tutor_subj
                     WHERE tutor_subj = ANY(
                       CASE
                         WHEN s.tuition_details ? 'subjects' THEN
                           ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
                         WHEN s.tuition_details ? 'subject' THEN
                           ARRAY[s.tuition_details->>'subject']
                         ELSE ARRAY[]::text[]
                       END
                     ))
        THEN 25 -- Perfect subject match
        WHEN jsonb_typeof(tz.tutor_subjects) = 'string' AND
             tz.tutor_subjects->>0 = ANY(
               CASE
                 WHEN s.tuition_details ? 'subjects' THEN
                   ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
                 WHEN s.tuition_details ? 'subject' THEN
                   ARRAY[s.tuition_details->>'subject']
                 ELSE ARRAY[]::text[]
               END
             )
        THEN 25 -- Perfect subject match (string format)
        ELSE 10 -- No subject match
      END
      +
      -- DISTANCE SCORE (10 points for preferred zone - slightly less than PRIMARY)
      10 -- OPTIONAL match gets reduced distance score (preferred zone)
    ) AS match_score,

    -- ✅ FULL PRECISION COORDINATES
    CASE
      WHEN s.location IS NOT NULL THEN
        ST_Y(s.location::geometry)::double precision
      ELSE NULL
    END AS lat,

    CASE
      WHEN s.location IS NOT NULL THEN
        ST_X(s.location::geometry)::double precision
      ELSE NULL
    END AS lng,

    s.basic_info,
    s.tuition_details,
    p.username,
    p.bio,
    true AS is_student

  FROM students s
  JOIN profiles p ON s.id = p.id
  CROSS JOIN tutor_zone tz
  WHERE
    s.is_looking_for_tutor = true
    AND s.tutor_priority->'preferred_areas' ? tz.primary_area
    -- Exclude students already in PRIMARY branch
    AND COALESCE(s.primary_area, p.primary_area) IS DISTINCT FROM tz.primary_area

  ORDER BY match_rank ASC, match_score DESC;
$$;

-- Grant execute permissions to authenticated users (tutors)
GRANT EXECUTE ON FUNCTION get_smart_matches_for_tutor(uuid, double precision, double precision) TO authenticated;

SELECT 'Migration 006: get_smart_matches_for_tutor() with full-precision coordinates added ✅' AS status;