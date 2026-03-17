'use server';

/**
 * acceptJobApplicationAction.ts
 *
 * Server Action: Student accepts a tutor's job application.
 * Bridges into the Supabase applications/appointments system for chat flow.
 *
 * Security: student must own the parent job. userId from session only.
 */

import { eq, and, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createClient } from '@/app/utils/supabase/server';
import { db } from '@/app/db/client';
import { tuitionJobs, jobApplications, profiles } from '@/app/db/schema';
import { revalidateTag } from 'next/cache';

const InputSchema = z.object({
  jobApplicationId: z.string().uuid('Invalid application ID.'),
});

export async function acceptJobApplicationAction(
  jobApplicationId: string,
): Promise<{ tutorId: string; tutorName: string; bridgeApplicationId: string }> {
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
    throw new Error('Forbidden: only students can accept applications');
  }

  // ── input validation ────────────────────────────────────────────────────────
  const parsed = InputSchema.safeParse({ jobApplicationId });
  if (!parsed.success) throw new Error(parsed.error.issues[0].message);
  const validId = parsed.data.jobApplicationId;

  // ── fetch application + verify ownership ────────────────────────────────────
  const [application] = await db
    .select({
      id:                     jobApplications.id,
      job_id:                 jobApplications.job_id,
      tutor_id:               jobApplications.tutor_id,
      status:                 jobApplications.status,
      bridge_application_id:  jobApplications.bridge_application_id,
      job_student_id:         tuitionJobs.student_id,
    })
    .from(jobApplications)
    .innerJoin(tuitionJobs, eq(tuitionJobs.id, jobApplications.job_id))
    .where(eq(jobApplications.id, validId));

  if (!application) throw new Error('Application not found.');
  if (application.job_student_id !== user.id) throw new Error('Forbidden.');
  if (application.status !== 'pending') {
    throw new Error(`Cannot accept: application is already ${application.status}.`);
  }

  // ── update job_applications status ──────────────────────────────────────────
  await db
    .update(jobApplications)
    .set({ status: 'accepted' })
    .where(eq(jobApplications.id, validId));

  // ── bridge: update or create Supabase applications + appointments ───────────
  let bridgeId = application.bridge_application_id;

  if (bridgeId) {
    // Update existing bridge record
    await supabase
      .from('applications')
      .update({ status: 'accepted' })
      .eq('id', bridgeId);
  } else {
    // Create bridge record (edge case: old application without bridge)
    const { data: newBridge } = await supabase
      .from('applications')
      .insert({
        sender_id:   application.tutor_id,
        receiver_id: user.id,
        message:     'Accepted job application',
        status:      'accepted',
        match_score: 0,
      })
      .select('id')
      .single();

    if (newBridge) {
      bridgeId = newBridge.id;
      await db
        .update(jobApplications)
        .set({ bridge_application_id: bridgeId })
        .where(eq(jobApplications.id, validId));
    }
  }

  // Create appointment for negotiation
  if (bridgeId) {
    const { data: existingAppt } = await supabase
      .from('appointments')
      .select('id')
      .eq('application_id', bridgeId)
      .maybeSingle();

    if (!existingAppt) {
      await supabase.from('appointments').insert({
        application_id: bridgeId,
        status: 'negotiating',
      });
    }
  }

  // ── get tutor name for chat redirect ────────────────────────────────────────
  const [tutorProfile] = await db
    .select({ username: profiles.username })
    .from(profiles)
    .where(eq(profiles.id, application.tutor_id));

  revalidateTag('job-feed', {});

  return {
    tutorId: application.tutor_id,
    tutorName: tutorProfile?.username || 'Tutor',
    bridgeApplicationId: bridgeId || '',
  };
}
