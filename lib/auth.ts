/**
 * lib/auth.ts
 *
 * Server-only identity guard for v2 server actions and route handlers.
 * One rule, learned the hard way in the Phase 0 audit of the v1 code:
 *
 *   A `'use server'` export is a callable endpoint with whatever argument
 *   the caller sends, regardless of what today's pages pass in. Trusting
 *   a client-supplied id (tutorId, studentId, ...) instead of the
 *   session is exactly how app/actions/nearby-students.ts leaked every
 *   student's exact GPS to any caller who knew the RPC existed.
 *
 * requireUser() is the one place that re-derives identity from the
 * cookie-backed Supabase session. Every v2 server action should call it
 * FIRST and use the id/role it returns — never an id received as an
 * argument — exactly like admin/layout.tsx (Phase 0) and
 * nearby-students.ts (Phase 0 fix) now do by hand.
 */

import { createClient } from '@/app/utils/supabase/server';
import type { Profile } from '@/db/schema';

export class AuthError extends Error {
  constructor(message: string, readonly status: 401 | 403 = 401) {
    super(message);
    this.name = 'AuthError';
  }
}

export type AuthedUser = {
  id: string;
  role: Profile['role'];
};

/**
 * Throws AuthError(401) if there is no session, or AuthError(403) if
 * `role` is given and doesn't match the caller's profiles.role.
 *
 * Reads `role` straight from the database rather than trusting anything
 * client-supplied (a JWT claim, a form field) — role changes take effect
 * immediately, and a stale/forged client value can never grant access.
 */
export async function requireUser(opts?: { role?: Profile['role'] }): Promise<AuthedUser> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    throw new AuthError('Sign-in required.', 401);
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (error || !profile) {
    throw new AuthError('No profile for this account.', 403);
  }

  if (opts?.role && profile.role !== opts.role) {
    throw new AuthError(`This action requires the "${opts.role}" role.`, 403);
  }

  return { id: user.id, role: profile.role as Profile['role'] };
}

/** Convenience wrapper for admin-only server actions and route handlers. */
export async function requireAdmin(): Promise<AuthedUser> {
  return requireUser({ role: 'admin' });
}
