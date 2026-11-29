/**
 * lib/portal/db.ts — run SQL as a specific signed-in user (or as anonymous).
 *
 * Every portal page and action goes through withUser(). It opens a
 * transaction, sets the same two things PostgREST sets for a logged-in
 * request (the JWT claims and the `authenticated` role), then runs your
 * callback. The database's own row-level security therefore applies to every
 * query — a bug in a page cannot read or write more than that user may.
 *
 * Server-only. Never call it with an id that came from the client: take the
 * id from requireUser() (lib/auth.ts).
 */
import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import { db } from '@/app/db/client';

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function withUser<T>(userId: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    // ONE statement sets both the JWT claims and the role (set_config(..., true)
    // is the transaction-local form, same as SET LOCAL). Every round trip to the
    // database costs real time when the server and database are far apart, so
    // this saves one per query compared with two separate statements.
    const claims = userId ? JSON.stringify({ sub: userId, role: 'authenticated' }) : '';
    await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true),
                                set_config('role', ${userId ? 'authenticated' : 'anon'}, true)`);
    return fn(tx);
  });
}

/** Run a query and return its rows. */
export async function rows<T>(tx: Tx, query: SQL): Promise<T[]> {
  return Array.from(await tx.execute(query)) as T[];
}

/** First row or null. */
export async function one<T>(tx: Tx, query: SQL): Promise<T | null> {
  return (await rows<T>(tx, query))[0] ?? null;
}

/** Turn a database error into a short message that is safe to show a user. */
export function friendlyError(err: unknown, overrides: Record<string, string> = {}): string {
  const e = err as { cause?: { code?: string; message?: string }; code?: string; message?: string };
  const code = e?.cause?.code ?? e?.code;
  const msg = e?.cause?.message ?? e?.message ?? '';
  if (code && overrides[code]) return overrides[code];
  switch (code) {
    case 'P0001': return msg;                                     // our own readable exceptions
    case '42501': return "You don't have permission to do that.";  // RLS / grants
    case '23505': return 'That has already been done.';            // unique violation
    case '23503': return 'That item no longer exists, or it is not available to you.';
    case '23514':                                                  // check constraint
    case '22001':
    case '22P02': return 'Some of the values you entered are not valid. Please check and try again.';
    default:
      console.error('[portal] unexpected database error:', err);
      return 'Something went wrong. Please try again.';
  }
}
