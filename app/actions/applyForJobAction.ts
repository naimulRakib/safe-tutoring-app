'use server';

/**
 * app/actions/applyForJobAction.ts
 *
 * Server Action: applyForJobAction(jobId, message)
 *
 * Authorization layer 2 of 3 (application-level).
 * tutorId is ALWAYS read from the server-side Supabase session —
 * never from function parameters, request body, or client cookies.
 * A client-supplied tutorId would allow any authenticated user to
 * submit an application on behalf of any other tutor.
 *
 * Concurrency safety:
 *   SELECT … FOR UPDATE on the tuitionJobs row serialises concurrent
 *   applications.  Without this lock, READ COMMITTED isolation allows
 *   two concurrent requests to both pass the application_count < 5
 *   check before either increments the counter (TOCTOU race).
 *
 * Transaction steps (in order):
 *   1. FOR UPDATE row lock on tuition_jobs row
 *   2. Verify job exists and status = 'open'
 *   3. Duplicate-application guard (jobId + tutorId)
 *   4. Cap check: application_count >= 5 → reject
 *   5. INSERT into job_applications
 *   6. Bridge: INSERT into Supabase 'applications' table (for notifications)
 *   7. INCREMENT application_count (server-side expression only)
 *   8. CASE: if new count = 5, set status = 'reviewing' in same UPDATE
 */

import { revalidateTag } from 'next/cache';
import { eq, and, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createClient } from '@/app/utils/supabase/server';
import { db } from '@/app/db/client';
import { tuitionJobs, jobApplications } from '@/app/db/schema';

// ── env guard ────────────────────────────────────────────────────────────────
if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
  throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set.');
}
if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set.');
}

// ── input schema ──────────────────────────────────────────────────────────────

const ApplyInputSchema = z.object({
  jobId:   z.string().uuid('jobId must be a valid UUID.'),
  message: z.string().min(10, 'Message must be at least 10 characters.').max(2000),
});

// ── action ────────────────────────────────────────────────────────────────────

export async function applyForJobAction(
  jobId:   string,
  message: string,
): Promise<void> {
  // ── identity: read tutorId from server session ONLY ───────────────────────
  // Auth check runs before input validation so auth errors surface first.
  // Never accept tutorId as a parameter.  This is the critical security
  // invariant: the caller cannot influence which tutor is being applied as.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Unauthenticated');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();
  if ((profile?.role as string | undefined) !== 'tutor') {
    throw new Error('Forbidden');
  }

  const tutorId = user.id;

  // ── input validation ───────────────────────────────────────────────────────
  const parsed = ApplyInputSchema.safeParse({ jobId, message });
  if (!parsed.success) {
    throw new Error(parsed.error.issues.map((issue) => issue.message).join('; '));
  }
  const { jobId: validJobId, message: validMessage } = parsed.data;

  // ── transactional apply ───────────────────────────────────────────────────
  try {
    await db.transaction(async (tx) => {
      // STEP 1 ─ Acquire FOR UPDATE row lock.
      const [job] = await tx
        .select({
          id:                tuitionJobs.id,
          status:            tuitionJobs.status,
          application_count: tuitionJobs.application_count,
          student_id:        tuitionJobs.student_id,
        })
        .from(tuitionJobs)
        .where(eq(tuitionJobs.id, validJobId))
        .for('update');

      // STEP 2 ─ Verify the job is open.
      // Do not rely on RLS alone: RLS silently filters rows and cannot
      // surface a meaningful error message back to the caller.
      if (!job || job.status !== 'open') {
        throw new Error('This job is no longer accepting applications.');
      }

      // STEP 3 ─ Duplicate application guard.
      const [existingApp] = await tx
        .select({ id: jobApplications.id })
        .from(jobApplications)
        .where(
          and(
            eq(jobApplications.job_id,   validJobId),
            eq(jobApplications.tutor_id, tutorId),
          ),
        );

      if (existingApp) {
        throw new Error('You have already applied for this job.');
      }

      // STEP 4 ─ Cap check.
      // Use application_count from the locked row — never issue a second
      // read, as that would race against the lock we already hold.
      if (job.application_count >= 5) {
        throw new Error('Maximum applications reached.');
      }

      // STEP 5 ─ Insert application.
      await tx.insert(jobApplications).values({
        job_id:   validJobId,
        tutor_id: tutorId,
        message:  validMessage,
        status:   'pending',
      });

      // STEP 6 ─ Bridge: create record in Supabase 'applications' table.
      // This makes the application appear in the student's ProposalList/notifications.
      const { data: bridgeApp } = await supabase
        .from('applications')
        .insert({
          sender_id:   tutorId,
          receiver_id: job.student_id,
          message:     validMessage,
          status:      'pending',
          match_score: 0,
        })
        .select('id')
        .single();

      // Link bridge back to job_applications using the unique (job_id, tutor_id) pair
      if (bridgeApp) {
        await tx
          .update(jobApplications)
          .set({ bridge_application_id: bridgeApp.id })
          .where(
            and(
              eq(jobApplications.job_id, validJobId),
              eq(jobApplications.tutor_id, tutorId),
            ),
          );
      }

      // STEP 7 + 8 ─ Increment counter; conditionally promote status.
      await tx
        .update(tuitionJobs)
        .set({
          application_count: sql`${tuitionJobs.application_count} + 1`,
          status: sql`CASE
            WHEN ${tuitionJobs.application_count} + 1 = 5
            THEN 'reviewing'
            ELSE ${tuitionJobs.status}
          END`,
        })
        .where(eq(tuitionJobs.id, validJobId));
    });
  } catch (error) {
    console.error('[applyForJobAction] transaction error:', error);
    throw error;
  }

  // Bust the tutor job-feed cache so the next render reflects any status
  // change (e.g. job transitioning from 'open' to 'reviewing' disappears
  // from the public feed).
  // Second arg {} = default CacheLifeConfig (Next.js 16 requirement).
  revalidateTag('job-feed', {});
}
