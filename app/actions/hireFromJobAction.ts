'use server';

/**
 * hireFromJobAction.ts
 *
 * Server Action: Student hires a tutor from an accepted job application.
 * Marks the job as 'hired', sets hired_tutor_id, rejects remaining applications.
 *
 * Security: student must own the parent job. Application must be 'accepted'.
 */

import { eq, and, ne } from 'drizzle-orm';
import { z } from 'zod';
import { createClient } from '@/app/utils/supabase/server';
import { db } from '@/app/db/client';
import { tuitionJobs, jobApplications } from '@/app/db/schema';
import { revalidateTag } from 'next/cache';

const InputSchema = z.object({
  jobApplicationId: z.string().uuid('Invalid application ID.'),
});

export async function hireFromJobAction(
  jobApplicationId: string,
): Promise<void> {
  // ── auth check ──────────────────────────────────────────────────────────────
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthenticated');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();
  if ((profile?.role as string | undefined) !== 'student') {
    throw new Error('Forbidden: only students can hire tutors');
  }

  // ── input validation ────────────────────────────────────────────────────────
  const parsed = InputSchema.safeParse({ jobApplicationId });
  if (!parsed.success) throw new Error(parsed.error.issues[0].message);
  const validId = parsed.data.jobApplicationId;

  // ── fetch + verify ──────────────────────────────────────────────────────────
  const [application] = await db
    .select({
      id:                     jobApplications.id,
      job_id:                 jobApplications.job_id,
      tutor_id:               jobApplications.tutor_id,
      status:                 jobApplications.status,
      bridge_application_id:  jobApplications.bridge_application_id,
      job_student_id:         tuitionJobs.student_id,
      job_status:             tuitionJobs.status,
    })
    .from(jobApplications)
    .innerJoin(tuitionJobs, eq(tuitionJobs.id, jobApplications.job_id))
    .where(eq(jobApplications.id, validId));

  if (!application) throw new Error('Application not found.');
  if (application.job_student_id !== user.id) throw new Error('Forbidden.');
  if (application.status !== 'accepted') {
    throw new Error('Can only hire from an accepted application.');
  }

  // ── hire in transaction ─────────────────────────────────────────────────────
  await db.transaction(async (tx) => {
    // Mark this application as hired
    await tx
      .update(jobApplications)
      .set({ status: 'hired' })
      .where(eq(jobApplications.id, validId));

    // Mark the job as hired
    await tx
      .update(tuitionJobs)
      .set({
        status: 'hired',
        hired_tutor_id: application.tutor_id,
      })
      .where(eq(tuitionJobs.id, application.job_id));

    // Reject all other applications for this job
    await tx
      .update(jobApplications)
      .set({ status: 'rejected' })
      .where(
        and(
          eq(jobApplications.job_id, application.job_id),
          ne(jobApplications.id, validId),
          ne(jobApplications.status, 'rejected'),
        ),
      );
  });

  // ── reject bridge records + cancel appointments for other applications ──────
  const otherApps = await db
    .select({
      bridge_application_id: jobApplications.bridge_application_id,
    })
    .from(jobApplications)
    .where(
      and(
        eq(jobApplications.job_id, application.job_id),
        ne(jobApplications.id, validId),
      ),
    );

  for (const app of otherApps) {
    if (app.bridge_application_id) {
      await supabase
        .from('applications')
        .update({ status: 'rejected' })
        .eq('id', app.bridge_application_id);

      // Cancel any appointments for rejected applications
      await supabase
        .from('appointments')
        .update({ status: 'cancelled' })
        .eq('application_id', app.bridge_application_id)
        .neq('status', 'cancelled');
    }
  }

  // ── set hired tutor's appointment to 'hired' ─────────────────────────────
  if (application.bridge_application_id) {
    await supabase
      .from('appointments')
      .update({ status: 'hired' })
      .eq('application_id', application.bridge_application_id)
      .neq('status', 'cancelled');
  }

  revalidateTag('job-feed', {});
}
