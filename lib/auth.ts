/**
 * lib/auth.ts — server-only identity guard for the student and tutor portals.
 *
 * Call requireUser() FIRST in every server action / route handler and use the
 * id it returns. Never trust an id sent by the client: a 'use server' export
 * is a public endpoint that accepts any argument (that is exactly how
 * app/actions/nearby-students.ts leaked data before the Phase 0 fix).
 *
 * The role is read from app.profiles on every call (through the server-side
 * Drizzle client), not from anything the client sends.
 */

import { eq } from 'drizzle-orm';
import { createClient } from '@/app/utils/supabase/server';
import { db } from '@/app/db/client';
import { profiles, type Role } from '@/db/schema';

export class AuthError extends Error {
  constructor(message: string, readonly status: 401 | 403 = 401) {
    super(message);
    this.name = 'AuthError';
  }
}

export type AuthedUser = { id: string; role: Role };

export async function requireUser(opts?: { role?: Role }): Promise<AuthedUser> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new AuthError('Please sign in first.', 401);

  const [profile] = await db
    .select({ role: profiles.role })
    .from(profiles)
    .where(eq(profiles.id, user.id))
    .limit(1);

  if (!profile) throw new AuthError('No profile found for this account.', 403);
  if (opts?.role && profile.role !== opts.role) {
    throw new AuthError(`This page is only for ${opts.role}s.`, 403);
  }

  return { id: user.id, role: profile.role };
}

export const requireStudent = () => requireUser({ role: 'student' });
export const requireTutor = () => requireUser({ role: 'tutor' });
