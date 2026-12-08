/**
 * lib/auth.ts — server-only identity guard for the student and tutor portals.
 *
 * Call requireUser() FIRST in every server action / route handler and use the
 * id it returns. Never trust an id sent by the client: a 'use server' export
 * is a public endpoint that accepts any argument (that is exactly how
 * app/actions/nearby-students.ts leaked data before the Phase 0 fix).
 *
 * Identity comes from the Supabase session cookie, validated with getUser()
 * (a server round-trip, not just reading the cookie). The role is read from
 * app.profiles, never from anything the client sends.
 */
import 'server-only';
import { cache } from 'react';
import { eq, sql as sqlText } from 'drizzle-orm';
import { createClient } from '@/app/utils/supabase/server';
import { db } from '@/app/db/client';
import { profiles, type Role } from '@/db/schema';

export class AuthError extends Error {
  constructor(message: string, readonly status: 401 | 403 = 401) {
    super(message);
    this.name = 'AuthError';
  }
}

/** The account is suspended by an admin: pages send the person to /suspended. */
export class SuspendedError extends AuthError {
  constructor() { super('Your account is suspended.', 403); this.name = 'SuspendedError'; }
}

export type AuthedUser = { id: string; role: Role; email: string | null; isAdmin: boolean; suspendedReason: string | null };

/**
 * The signed-in auth user, or null.
 *
 * cache() makes this run ONCE per request: the layout, the page and any server
 * action all ask who is signed in, and each ask is a network call to Supabase
 * Auth. Sharing the answer within one request removes the repeats.
 */
export const getAuthUser = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
});

/**
 * New signups get their profile from a database trigger. Accounts created
 * before that trigger existed (the original v1 users) have none, so create it
 * on first visit. The role is whatever they chose at signup ('tutor' in their
 * signup metadata) and defaults to student — the same rule the trigger uses.
 * Inserting through the owner connection is safe here: it only ever creates
 * the caller's OWN row, and only when none exists.
 */
async function ensureProfile(user: { id: string; user_metadata?: Record<string, unknown> }): Promise<Role> {
  const wanted: Role = user.user_metadata?.role === 'tutor' ? 'tutor' : 'student';
  await db.execute(
    // Same two inserts the signup trigger makes; ON CONFLICT keeps it idempotent.
    wanted === 'tutor'
      ? sqlText`with p as (insert into app.profiles (id, role) values (${user.id}, 'tutor') on conflict (id) do nothing returning id)
                insert into app.tutor_details (profile_id) select id from p on conflict (profile_id) do nothing`
      : sqlText`with p as (insert into app.profiles (id, role) values (${user.id}, 'student') on conflict (id) do nothing returning id)
                insert into app.student_details (profile_id) select id from p on conflict (profile_id) do nothing`,
  );
  const [row] = await db.select({ role: profiles.role }).from(profiles).where(eq(profiles.id, user.id)).limit(1);
  return row.role;
}

/** Who is signed in and what role they have — looked up once per request (see getAuthUser). */
const resolveUser = cache(async (): Promise<AuthedUser | null> => {
  const user = await getAuthUser();
  if (!user) return null;

  const [existing] = await db
    .select({ role: profiles.role, isAdmin: profiles.isAdmin, suspendedAt: profiles.suspendedAt, suspendedReason: profiles.suspendedReason, deletedAt: profiles.deletedAt })
    .from(profiles)
    .where(eq(profiles.id, user.id))
    .limit(1);
  if (existing?.deletedAt) return null;   // a deleted account is never signed in again
  const role = existing?.role ?? (await ensureProfile(user));
  return {
    id: user.id, role, email: user.email ?? null, isAdmin: existing?.isAdmin ?? false,
    suspendedReason: existing?.suspendedAt ? (existing.suspendedReason ?? 'No reason given.') : null,
  };
});

export async function requireUser(opts?: { role?: Role; allowSuspended?: boolean }): Promise<AuthedUser> {
  const user = await resolveUser();
  if (!user) throw new AuthError('Please sign in first.', 401);
  if (user.suspendedReason !== null && !opts?.allowSuspended) throw new SuspendedError();
  if (opts?.role && user.role !== opts.role) {
    throw new AuthError(`This page is only for ${opts.role}s.`, 403);
  }
  return user;
}

/** Only admins (set by the owner with `npm run admin:grant`); anyone else gets a 403. */
export async function requireAdmin(): Promise<AuthedUser> {
  const user = await requireUser();
  if (!user.isAdmin) throw new AuthError('This page is only for admins.', 403);
  return user;
}

export const requireStudent = () => requireUser({ role: 'student' });
export const requireTutor = () => requireUser({ role: 'tutor' });
