'use server';

/**
 * closeJobWithoutHiringAction.ts
 *
 * Server Action: Student closes a job without hiring anyone.
 * Increments the student's not_hiring_count and rejects all applications.
 *
 * Security: student must own the job.
 */

import { eq, and, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createClient } from '@/app/utils/supabase/server';
import { db } from '@/app/db/client';
import { tuitionJobs, jobApplications, profiles } from '@/app/db/schema';
import { revalidateTag } from 'next/cache';

const InputSchema = z.object({
  jobId: z.string().uuid('Invalid job ID.'),
});

export async function closeJobWithoutHiringAction(
  jobId: string,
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
    throw new Error('Forbidden: only students can close their own jobs');
  }

  // ── input validation ────────────────────────────────────────────────────────
  const parsed = InputSchema.safeParse({ jobId });
  if (!parsed.success) throw new Error(parsed.error.issues[0].message);
  const validJobId = parsed.data.jobId;

  // ── verify ownership ────────────────────────────────────────────────────────
  const [job] = await db
    .select({
      id:         tuitionJobs.id,
      status:     tuitionJobs.status,
      student_id: tuitionJobs.student_id,
    })
    .from(tuitionJobs)
    .where(
      and(
        eq(tuitionJobs.id, validJobId),
        eq(tuitionJobs.student_id, user.id),
      ),
    );

  if (!job) throw new Error('Job not found.');
  if (job.status === 'closed' || job.status === 'hired') {
    throw new Error(`Job is already ${job.status}.`);
  }

  // ── close job + reject all applications ─────────────────────────────────────
  await db.transaction(async (tx) => {
    // Close the job
    await tx
      .update(tuitionJobs)
      .set({ status: 'closed' })
      .where(eq(tuitionJobs.id, validJobId));

    // Reject all non-rejected applications
    await tx
      .update(jobApplications)
      .set({ status: 'rejected' })
      .where(
        and(
          eq(jobApplications.job_id, validJobId),
          ne(jobApplications.status, 'rejected'),
        ),
      );

    // Increment not_hiring_count for the student
    await tx
      .update(profiles)
      .set({
        not_hiring_count: sql`COALESCE(${profiles.not_hiring_count}, 0) + 1`,
      })
      .where(eq(profiles.id, user.id));
  });

  // ── reject bridge records + cancel appointments ────────────────────────────
  const apps = await db
    .select({ bridge_application_id: jobApplications.bridge_application_id })
    .from(jobApplications)
    .where(eq(jobApplications.job_id, validJobId));

  for (const app of apps) {
    if (app.bridge_application_id) {
      await supabase
        .from('applications')
        .update({ status: 'rejected' })
        .eq('id', app.bridge_application_id);

      // Cancel any associated appointments
      await supabase
        .from('appointments')
        .update({ status: 'cancelled' })
        .eq('application_id', app.bridge_application_id)
        .neq('status', 'cancelled');
    }
  }

  revalidateTag('job-feed', {});
}
