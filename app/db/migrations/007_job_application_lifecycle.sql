-- ============================================================
-- Migration: 007_job_application_lifecycle
--
-- Adds lifecycle columns to job_applications and tuition_jobs
-- to enable the full apply → accept → chat → hire flow.
--
-- Changes:
--   • job_applications.status           text (pending/accepted/rejected/hired)
--   • job_applications.bridge_application_id  uuid FK → applications
--   • tuition_jobs.hired_tutor_id       uuid
--   • profiles.not_hiring_count         integer
--   • Indexes for fast lookups
--   • RLS policies for student/tutor access
--
-- Run in Supabase SQL Editor AFTER 006_smart_student_radar_with_coords.
-- ============================================================

-- ── 1. job_applications: add status column ──────────────────────────────────

ALTER TABLE job_applications
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending';

-- Add CHECK constraint safely
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.constraint_column_usage
    WHERE constraint_name = 'job_applications_status_check'
  ) THEN
    ALTER TABLE job_applications ADD CONSTRAINT job_applications_status_check
      CHECK (status IN ('pending', 'accepted', 'rejected', 'hired'));
  END IF;
END $$;

-- ── 2. job_applications: bridge to Supabase applications table ──────────────

ALTER TABLE job_applications
  ADD COLUMN IF NOT EXISTS bridge_application_id uuid;

-- ── 3. tuition_jobs: track hired tutor ──────────────────────────────────────

ALTER TABLE tuition_jobs
  ADD COLUMN IF NOT EXISTS hired_tutor_id uuid;

-- ── 4. profiles: not-hiring count for students ──────────────────────────────

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS not_hiring_count integer NOT NULL DEFAULT 0;

-- ── 5. Indexes ──────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_job_applications_status
  ON job_applications(status);

CREATE INDEX IF NOT EXISTS idx_job_applications_job_id
  ON job_applications(job_id);

CREATE INDEX IF NOT EXISTS idx_job_applications_tutor_id
  ON job_applications(tutor_id);

CREATE INDEX IF NOT EXISTS idx_tuition_jobs_hired_tutor
  ON tuition_jobs(hired_tutor_id)
  WHERE hired_tutor_id IS NOT NULL;

-- ── 6. RLS policies ────────────────────────────────────────────────────────

-- Students can update applications for their own jobs (accept/reject/hire)
DROP POLICY IF EXISTS "Students update applications for own jobs" ON job_applications;
CREATE POLICY "Students update applications for own jobs" ON job_applications
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM tuition_jobs
      WHERE tuition_jobs.id = job_applications.job_id
        AND tuition_jobs.student_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM tuition_jobs
      WHERE tuition_jobs.id = job_applications.job_id
        AND tuition_jobs.student_id = auth.uid()
    )
  );

-- Students can read applications for their own jobs
DROP POLICY IF EXISTS "Students select applications for own jobs" ON job_applications;
CREATE POLICY "Students select applications for own jobs" ON job_applications
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM tuition_jobs
      WHERE tuition_jobs.id = job_applications.job_id
        AND tuition_jobs.student_id = auth.uid()
    )
  );

-- Tutors can read their own applications
DROP POLICY IF EXISTS "Tutors select own applications" ON job_applications;
CREATE POLICY "Tutors select own applications" ON job_applications
  FOR SELECT
  USING (auth.uid() = tutor_id);

-- Tutors can insert their own applications
DROP POLICY IF EXISTS "Tutors insert own applications" ON job_applications;
CREATE POLICY "Tutors insert own applications" ON job_applications
  FOR INSERT
  WITH CHECK (auth.uid() = tutor_id);

-- Grant permissions
GRANT SELECT, INSERT, UPDATE ON job_applications TO authenticated;

-- ── 7. Verification ────────────────────────────────────────────────────────

SELECT 'Migration 007: Job application lifecycle columns added!' AS status;
