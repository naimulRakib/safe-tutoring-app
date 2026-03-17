'use server';

/**
 * cancelDealAction

.ts
 *
 * Server Action: Cancel an application/contact for both parties.
 * Rejects the application, cancels appointments, and rejects bridge job_applications.
 *
 * Security: User must be sender or receiver of the application.
 */

import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { createClient } from '@/app/utils/supabase/server';
import { db } from '@/app/db/client';
import { jobApplications } from '@/app/db/schema';
import { revalidateTag } from 'next/cache';

const InputSchema = z.object({
  applicationId: z.string().uuid('Invalid application ID.'),
});

export async function cancelDealAction(applicationId: string): Promise<void> {
  // ── auth check ──────────────────────────────────────────────────────────────
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthenticated');

  // ── input validation ────────────────────────────────────────────────────────
  const parsed = InputSchema.safeParse({ applicationId });
  if (!parsed.success) throw new Error(parsed.error.issues[0].message);
  const validAppId = parsed.data.applicationId;

  // ── fetch application to verify user is sender or receiver ──────────────────
  const { data: app } = await supabase
    .from('applications')
    .select('id, sender_id, receiver_id, status')
    .eq('id', validAppId)
    .single();

  if (!app) throw new Error('Application not found');
  if (app.sender_id !== user.id && app.receiver_id !== user.id) {
    throw new Error('Forbidden: you are not part of this contact');
  }

  // ── reject the application ──────────────────────────────────────────────────
  await supabase
    .from('applications')
    .update({ status: 'rejected' })
    .eq('id', validAppId);

  // ── cancel associated appointments ──────────────────────────────────────────
  await supabase
    .from('appointments')
    .update({ status: 'cancelled' })
    .eq('application_id', validAppId)
    .neq('status', 'cancelled');

  // ── if bridge exists, reject job_applications too ───────────────────────────
  const jobApps = await db
    .select({ id: jobApplications.id })
    .from(jobApplications)
    .where(eq(jobApplications.bridge_application_id, validAppId));

  if (jobApps && jobApps.length > 0) {
    for (const jobApp of jobApps) {
      await db
        .update(jobApplications)
        .set({ status: 'rejected' })
        .where(eq(jobApplications.id, jobApp.id));
    }
  }

  revalidateTag('job-feed', {});
}
