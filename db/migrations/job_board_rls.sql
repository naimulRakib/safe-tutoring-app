-- ============================================================
-- JOB BOARD: Table definitions, RLS policies, and public view
-- Run in Supabase SQL Editor after initial schema migration
-- ============================================================

-- ============================================================
-- TABLE CREATION
-- ============================================================

CREATE TABLE IF NOT EXISTS tuition_jobs (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id        uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject           text        NOT NULL,
  location          text        NOT NULL,
  hourly_rate       integer     NOT NULL,
  description       text        NOT NULL,
  status            text        NOT NULL DEFAULT 'open'
                                CHECK (status IN ('open', 'reviewing', 'closed')),
  application_count integer     NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS job_applications (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id     uuid        NOT NULL REFERENCES tuition_jobs(id) ON DELETE CASCADE,
  tutor_id   uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message    text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (job_id, tutor_id)
);

-- ============================================================
-- ENABLE ROW LEVEL SECURITY
-- These ALTER TABLE statements are mandatory; without them the
-- policies below are parsed but never evaluated.
-- ============================================================

ALTER TABLE tuition_jobs     ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_applications ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- tuition_jobs POLICIES
-- ============================================================

-- Drop any pre-existing policies so this migration is idempotent
DROP POLICY IF EXISTS "Students select own jobs"  ON tuition_jobs;
DROP POLICY IF EXISTS "Students insert own jobs"  ON tuition_jobs;
DROP POLICY IF EXISTS "Students update own jobs"  ON tuition_jobs;
DROP POLICY IF EXISTS "Students delete own jobs"  ON tuition_jobs;

-- Students see only their own rows.  Tutors access via the
-- tuition_jobs_public VIEW, never this base table directly.
CREATE POLICY "Students select own jobs" ON tuition_jobs
  FOR SELECT
  USING (auth.uid() = student_id);

-- INSERT is gated on both identity match AND role claim so a tutor
-- cannot fabricate a job posting by spoofing the student_id column.
CREATE POLICY "Students insert own jobs" ON tuition_jobs
  FOR INSERT
  WITH CHECK (
    auth.uid() = student_id
    AND auth.jwt() ->> 'role' = 'student'
  );

-- Only the owning student may modify their job.
CREATE POLICY "Students update own jobs" ON tuition_jobs
  FOR UPDATE
  USING   (auth.uid() = student_id)
  WITH CHECK (auth.uid() = student_id);

CREATE POLICY "Students delete own jobs" ON tuition_jobs
  FOR DELETE
  USING (auth.uid() = student_id);

-- ============================================================
-- tuition_jobs_public VIEW
-- Tutors query this view exclusively.  The view intentionally
-- omits student_id and all PII columns.  The WHERE clause
-- restricts rows to open jobs at the definition level, so no
-- amount of clever querying can expose non-open or sensitive data.
-- ============================================================

DROP VIEW IF EXISTS tuition_jobs_public;

CREATE VIEW tuition_jobs_public AS
  SELECT
    id,
    subject,
    location,
    hourly_rate,
    description,
    created_at
  FROM tuition_jobs
  WHERE status = 'open';

-- Revoke broad access and grant only to authenticated callers.
-- The anon role must never be able to read job listings.
REVOKE ALL ON tuition_jobs_public FROM PUBLIC;
REVOKE ALL ON tuition_jobs_public FROM anon;
GRANT  SELECT ON tuition_jobs_public TO authenticated;

-- ============================================================
-- job_applications POLICIES
-- ============================================================

DROP POLICY IF EXISTS "Tutors select own applications"           ON job_applications;
DROP POLICY IF EXISTS "Students select applications for own jobs" ON job_applications;
DROP POLICY IF EXISTS "Tutors insert own applications"           ON job_applications;

-- Tutors may only read their own application rows.
-- The role check prevents a student from querying this policy path.
CREATE POLICY "Tutors select own applications" ON job_applications
  FOR SELECT
  USING (
    auth.uid() = tutor_id
    AND auth.jwt() ->> 'role' = 'tutor'
  );

-- Students may read application rows only for jobs they own.
-- The EXISTS sub-query enforces ownership without exposing other
-- students' job IDs; RLS on tuition_jobs would further restrict
-- the sub-query if it were evaluated under the student's context.
CREATE POLICY "Students select applications for own jobs" ON job_applications
  FOR SELECT
  USING (
    auth.jwt() ->> 'role' = 'student'
    AND EXISTS (
      SELECT 1
      FROM tuition_jobs
      WHERE tuition_jobs.id         = job_applications.job_id
        AND tuition_jobs.student_id = auth.uid()
    )
  );

-- Tutors may only insert applications attributed to themselves.
-- The role claim check ensures students cannot submit applications.
CREATE POLICY "Tutors insert own applications" ON job_applications
  FOR INSERT
  WITH CHECK (
    auth.uid() = tutor_id
    AND auth.jwt() ->> 'role' = 'tutor'
  );

-- ============================================================
-- GRANT base table DML to authenticated (RLS restricts further)
-- ============================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON tuition_jobs     TO authenticated;
GRANT SELECT, INSERT                 ON job_applications TO authenticated;

-- ============================================================
-- VERIFICATION
-- ============================================================

SELECT
  tablename,
  CASE WHEN rowsecurity THEN '✅ RLS Enabled' ELSE '❌ RLS Disabled' END AS rls_status
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('tuition_jobs', 'job_applications')
ORDER BY tablename;

SELECT
  tablename,
  policyname,
  cmd AS operation,
  qual AS using_expr
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('tuition_jobs', 'job_applications')
ORDER BY tablename, policyname;

SELECT '🔒 Job Board RLS Implementation Complete!' AS final_status;
