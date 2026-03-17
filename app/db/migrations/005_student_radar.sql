-- ============================================================
-- Migration 005: Student Radar for Tutors
-- ============================================================
--
-- Creates get_students_for_tutor_zone(p_tutor_id) — a SECURITY DEFINER
-- function that lets tutors discover students looking for tutoring in
-- their zone, without exposing personal information.
--
-- WHY SECURITY DEFINER:
--   RLS on the students table blocks tutors from reading any student rows
--   except their own. SECURITY DEFINER runs with the function-owner's
--   privileges, bypassing RLS. ONLY public-safe fields are returned.
--
-- PRIVACY CONTRACT:
--   ✓ display_name    — first name only (no surname)
--   ✓ primary_area    — zone name, NOT GPS coords
--   ✓ grade_level     — class / year (e.g. "Class 8")
--   ✓ subjects_needed — array of subjects student wants tutored
--   ✓ preferred_areas — zones the student is willing to travel to
--   ✓ budget_min/max  — budget range in BDT
--   ✗ last_name       — NOT returned
--   ✗ phone / mobile  — NOT returned
--   ✗ NID / docs      — NOT returned
--   ✗ exact GPS       — NOT returned; use ZONE_CENTROIDS on frontend
--
-- MATCH LOGIC:
--   rank 1 / PRIMARY  — student's home area = tutor's registered area
--   rank 2 / OPTIONAL — tutor's area appears in student's preferred_areas
-- ============================================================

DROP FUNCTION IF EXISTS get_students_for_tutor_zone(uuid);

CREATE OR REPLACE FUNCTION get_students_for_tutor_zone(p_tutor_id uuid)
RETURNS TABLE (
  id              uuid,
  display_name    text,
  grade_level     text,
  subjects_needed text[],
  preferred_areas text[],
  budget_min      integer,
  budget_max      integer,
  primary_area    text,
  match_type      text,
  match_rank      integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH tutor_info AS (
    SELECT t.primary_area
    FROM tutors t
    WHERE t.id = p_tutor_id
    LIMIT 1
  )

  -- ── RANK 1 / PRIMARY: student's home area = tutor's area ──────────────────
  SELECT
    p.id,

    -- First name only: try basic_info.first_name, fallback to username
    COALESCE(
      NULLIF(s.basic_info->>'first_name', ''),
      SPLIT_PART(NULLIF(s.basic_info->>'full_name', ''), ' ', 1),
      p.username,
      'Student'
    )                                                               AS display_name,

    -- Class / grade level
    COALESCE(
      NULLIF(s.tuition_details->>'class', ''),
      NULLIF(s.tuition_details->>'class_level', ''),
      NULLIF(s.tuition_details->>'class_pref', ''),
      NULLIF(s.basic_info->>'class_level', '')
    )                                                               AS grade_level,

    -- Subjects as an array; handles both text and jsonb array storage
    CASE
      WHEN s.tuition_details ? 'subjects' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
      WHEN s.tuition_details->>'subject' IS NOT NULL THEN
        ARRAY[s.tuition_details->>'subject']
      ELSE
        ARRAY[]::text[]
    END                                                             AS subjects_needed,

    -- Preferred teaching areas the student is open to
    CASE
      WHEN s.tutor_priority ? 'preferred_areas' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tutor_priority->'preferred_areas'))
      WHEN s.tutor_priority->>'preferred_area' IS NOT NULL THEN
        ARRAY[s.tutor_priority->>'preferred_area']
      ELSE
        ARRAY[]::text[]
    END                                                             AS preferred_areas,

    NULLIF(
      COALESCE(s.tuition_details->>'budget_min', s.tuition_details->>'salary_min'),
      ''
    )::integer                                                      AS budget_min,

    NULLIF(
      COALESCE(s.tuition_details->>'budget_max', s.tuition_details->>'salary_max'),
      ''
    )::integer                                                      AS budget_max,

    COALESCE(s.primary_area, p.primary_area)                       AS primary_area,

    'PRIMARY'                                                       AS match_type,
    1                                                               AS match_rank

  FROM students s
  JOIN profiles p ON p.id = s.id
  CROSS JOIN tutor_info ti
  WHERE
    s.is_looking_for_tutor = true
    AND COALESCE(s.primary_area, p.primary_area) = ti.primary_area

  UNION ALL

  -- ── RANK 2 / OPTIONAL: tutor's area is in student's preferred_areas ────────
  SELECT
    p.id,
    COALESCE(
      NULLIF(s.basic_info->>'first_name', ''),
      SPLIT_PART(NULLIF(s.basic_info->>'full_name', ''), ' ', 1),
      p.username,
      'Student'
    )                                                               AS display_name,
    COALESCE(
      NULLIF(s.tuition_details->>'class', ''),
      NULLIF(s.tuition_details->>'class_level', ''),
      NULLIF(s.tuition_details->>'class_pref', ''),
      NULLIF(s.basic_info->>'class_level', '')
    )                                                               AS grade_level,
    CASE
      WHEN s.tuition_details ? 'subjects' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tuition_details->'subjects'))
      WHEN s.tuition_details->>'subject' IS NOT NULL THEN
        ARRAY[s.tuition_details->>'subject']
      ELSE
        ARRAY[]::text[]
    END                                                             AS subjects_needed,
    CASE
      WHEN s.tutor_priority ? 'preferred_areas' THEN
        ARRAY(SELECT jsonb_array_elements_text(s.tutor_priority->'preferred_areas'))
      WHEN s.tutor_priority->>'preferred_area' IS NOT NULL THEN
        ARRAY[s.tutor_priority->>'preferred_area']
      ELSE
        ARRAY[]::text[]
    END                                                             AS preferred_areas,
    NULLIF(
      COALESCE(s.tuition_details->>'budget_min', s.tuition_details->>'salary_min'),
      ''
    )::integer                                                      AS budget_min,
    NULLIF(
      COALESCE(s.tuition_details->>'budget_max', s.tuition_details->>'salary_max'),
      ''
    )::integer                                                      AS budget_max,
    COALESCE(s.primary_area, p.primary_area)                       AS primary_area,
    'OPTIONAL'                                                      AS match_type,
    2                                                               AS match_rank

  FROM students s
  JOIN profiles p ON p.id = s.id
  CROSS JOIN tutor_info ti
  WHERE
    s.is_looking_for_tutor = true
    AND (
      s.tutor_priority->>'preferred_area'    = ti.primary_area
      OR s.tutor_priority->'preferred_areas' ? ti.primary_area
    )
    -- Exclude students already captured as PRIMARY
    AND COALESCE(s.primary_area, p.primary_area) IS DISTINCT FROM ti.primary_area

  ORDER BY match_rank ASC;
$$;

GRANT EXECUTE ON FUNCTION get_students_for_tutor_zone(uuid) TO authenticated;

-- ── USAGE ────────────────────────────────────────────────────────────────────
-- SELECT * FROM get_students_for_tutor_zone('<tutor-uuid>');
