'use server';

/**
 * rejectJobApplicationAction.ts
 *
 * Server Action: Student rejects a tutor's job application.
 * Security: student must own the parent job.
 */

import { eq, and } from 'drizzle-orm';
import { z } from 'zod';
import { createClient } from '@/app/utils/supabase/server';
import { db } from '@/app/db/client';
import { tuitionJobs, jobApplications } from '@/app/db/schema';
import { revalidateTag } from 'next/cache';

const InputSchema = z.object({
  jobApplicationId: z.string().uuid('Invalid application ID.'),
});

export async function rejectJobApplicationAction(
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
    throw new Error('Forbidden: only students can reject applications');
  }

  // ── input validation ────────────────────────────────────────────────────────
  const parsed = InputSchema.safeParse({ jobApplicationId });
  if (!parsed.success) throw new Error(parsed.error.issues[0].message);
  const validId = parsed.data.jobApplicationId;

  // ── fetch + verify ownership ────────────────────────────────────────────────
  const [application] = await db
    .select({
      id:                     jobApplications.id,
      status:                 jobApplications.status,
      bridge_application_id:  jobApplications.bridge_application_id,
      job_student_id:         tuitionJobs.student_id,
    })
    .from(jobApplications)
    .innerJoin(tuitionJobs, eq(tuitionJobs.id, jobApplications.job_id))
    .where(eq(jobApplications.id, validId));

  if (!application) throw new Error('Application not found.');
  if (application.job_student_id !== user.id) throw new Error('Forbidden.');
  if (application.status === 'rejected' || application.status === 'hired') {
    throw new Error(`Cannot reject: application is already ${application.status}.`);
  }

  // ── update status ───────────────────────────────────────────────────────────
  await db
    .update(jobApplications)
    .set({ status: 'rejected' })
    .where(eq(jobApplications.id, validId));

  // ── update bridge record + cancel appointments ─────────────────────────────
  if (application.bridge_application_id) {
    await supabase
      .from('applications')
      .update({ status: 'rejected' })
      .eq('id', application.bridge_application_id);

    // Cancel any associated appointments
    await supabase
      .from('appointments')
      .update({ status: 'cancelled' })
      .eq('application_id', application.bridge_application_id)
      .neq('status', 'cancelled');
  }

  revalidateTag('job-feed', {});
}
