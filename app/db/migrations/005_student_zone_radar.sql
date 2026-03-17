-- ============================================================
-- Migration: 005_student_zone_radar
--
-- SECURITY DEFINER function that lets tutors discover students
-- in their zone without direct RLS-blocked table access.
--
-- Actual students table columns (verified against schema):
--   basic_info      jsonb  — full_name, class_level, grade, etc.
--   tuition_details jsonb  — subject, class, budget_min/max, subjects[]
--   tutor_priority  jsonb  — preferred_area, preferred_areas[], etc.
--   primary_area    text   — top-level column (NOT nested in jsonb)
--   is_looking_for_tutor boolean
--
-- Run in Supabase SQL Editor AFTER 004_add_job_zones.sql.
-- ============================================================

DROP FUNCTION IF EXISTS get_students_for_tutor_zone(uuid);

CREATE OR REPLACE FUNCTION get_students_for_tutor_zone(p_tutor_id uuid)
RETURNS TABLE (
  id              uuid,
  display_name    text,       -- first name only, last name withheld
  grade_level     text,       -- e.g. "Class 10", "A Level", "HSC"
  subjects_needed text[],     -- subjects the student needs help with
  preferred_areas text[],     -- areas the student is willing to travel to
  budget_min      integer,    -- monthly budget lower bound (BDT)
  budget_max      integer,    -- monthly budget upper bound (BDT)
  primary_area    text,       -- zone name for ZONE_CENTROIDS client map pin
  match_type      text,       -- 'PRIMARY' | 'OPTIONAL'
  match_rank      integer     -- 1 = same zone, 3 = preferred zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH tutor_zone AS (
    SELECT primary_area FROM tutors WHERE id = p_tutor_id LIMIT 1
  )

  -- ── PRIMARY: student's home area = tutor's zone ────────────────────────────
  SELECT
    s.id,

    -- First name only (splits on space; falls back to username)
    split_part(
      COALESCE(
        NULLIF(s.basic_info->>'full_name', ''),
        NULLIF(s.basic_info->>'name', ''),
        p.username,
        'Student'
      ), ' ', 1
    ) AS display_name,

    -- Grade / class level — checked across tuition_details then basic_info
    COALESCE(
      NULLIF(s.tuition_details->>'class', ''),
      NULLIF(s.tuition_details->>'class_level', ''),
      NULLIF(s.tuition_details->>'class_pref', ''),
      NULLIF(s.basic_info->>'class_level', ''),
      NULLIF(s.basic_info->>'grade', '')
    ) AS grade_level,

    -- Subjects array — handles both array and single-string storage shapes
    CASE
      WHEN s.tuition_details ? 'subjects' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
      WHEN s.tuition_details ? 'subject' THEN
        ARRAY[ s.tuition_details->>'subject' ]
      ELSE
        ARRAY[]::text[]
    END AS subjects_needed,

    -- Preferred zones the student is open to — sourced from tutor_priority
    CASE
      WHEN s.tutor_priority ? 'preferred_areas' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tutor_priority->'preferred_areas'))
      WHEN s.tutor_priority ? 'preferred_area' THEN
        ARRAY[ s.tutor_priority->>'preferred_area' ]
      ELSE
        ARRAY[]::text[]
    END AS preferred_areas,

    -- Budget bounds — tuition_details carries the budget fields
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

    -- primary_area is a top-level column on students (not inside jsonb)
    COALESCE(s.primary_area, p.primary_area) AS primary_area,

    'PRIMARY'::text AS match_type,
    1               AS match_rank

  FROM students s
  JOIN profiles p ON s.id = p.id
  CROSS JOIN tutor_zone tz
  WHERE
    s.is_looking_for_tutor = true
    AND COALESCE(s.primary_area, p.primary_area) = tz.primary_area

  UNION ALL

  -- ── OPTIONAL: tutor's zone is in the student's preferred_areas list ─────────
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
        ARRAY[ s.tuition_details->>'subject' ]
      ELSE
        ARRAY[]::text[]
    END AS subjects_needed,

    CASE
      WHEN s.tutor_priority ? 'preferred_areas' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tutor_priority->'preferred_areas'))
      WHEN s.tutor_priority ? 'preferred_area' THEN
        ARRAY[ s.tutor_priority->>'preferred_area' ]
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
    3                AS match_rank

  FROM students s
  JOIN profiles p ON s.id = p.id
  CROSS JOIN tutor_zone tz
  WHERE
    s.is_looking_for_tutor = true
    -- tutor's zone appears in student's preferred_areas JSON array
    AND s.tutor_priority->'preferred_areas' ? tz.primary_area
    -- exclude students already in the PRIMARY branch
    AND COALESCE(s.primary_area, p.primary_area) IS DISTINCT FROM tz.primary_area

  ORDER BY match_rank ASC;
$$;

-- Allow authenticated users (tutors) to call this function
GRANT EXECUTE ON FUNCTION get_students_for_tutor_zone(uuid) TO authenticated;

SELECT 'Migration 005: get_students_for_tutor_zone() added ✅' AS status;
