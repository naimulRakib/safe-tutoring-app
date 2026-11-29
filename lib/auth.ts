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

export type AuthedUser = { id: string; role: Role; email: string | null };

/** The signed-in auth user, or null. */
export async function getAuthUser() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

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

export async function requireUser(opts?: { role?: Role }): Promise<AuthedUser> {
  const user = await getAuthUser();
  if (!user) throw new AuthError('Please sign in first.', 401);

  const [existing] = await db
    .select({ role: profiles.role })
    .from(profiles)
    .where(eq(profiles.id, user.id))
    .limit(1);
  const role = existing?.role ?? (await ensureProfile(user));

  if (opts?.role && role !== opts.role) {
    throw new AuthError(`This page is only for ${opts.role}s.`, 403);
  }
  return { id: user.id, role, email: user.email ?? null };
}

export const requireStudent = () => requireUser({ role: 'student' });
export const requireTutor = () => requireUser({ role: 'tutor' });
