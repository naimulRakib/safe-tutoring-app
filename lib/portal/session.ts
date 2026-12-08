/**
 * lib/portal/session.ts — guards for pages (they redirect; actions throw).
 */
import 'server-only';
import { redirect } from 'next/navigation';
import { AuthError, SuspendedError, requireAdmin, requireUser, type AuthedUser } from '@/lib/auth';
import type { Role } from '@/db/schema';

/** For pages: signed-out -> /login, wrong role -> /home (which sends them to their own portal). */
export async function requirePage(role?: Role): Promise<AuthedUser> {
  try {
    return await requireUser(role ? { role } : undefined);
  } catch (err) {
    if (err instanceof SuspendedError) redirect('/suspended');
    if (err instanceof AuthError) redirect(err.status === 401 ? '/login' : '/home');
    throw err;
  }
}

/** For admin pages: signed-out -> /login, not an admin -> /home. */
export async function requireAdminPage(): Promise<AuthedUser> {
  try {
    return await requireAdmin();
  } catch (err) {
    if (err instanceof SuspendedError) redirect('/suspended');
    if (err instanceof AuthError) redirect(err.status === 401 ? '/login' : '/home');
    throw err;
  }
}

export const portalHome = (role: Role) => (role === 'tutor' ? '/tutor' : '/student');
