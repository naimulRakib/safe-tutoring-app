/**
 * app/db/client.ts — the one database connection for server code.
 *
 * - max: 1: Vercel runs many small processes; one connection each keeps the
 *   Supabase connection limit safe.
 * - prepare: false: the Supavisor pooler (port 6543) does not support
 *   prepared statements.
 * - Opened LAZILY on first use, not when this file is imported. So
 *   `next build` works without database keys (Vercel previews, CI); a page that
 *   really needs the database then fails at request time and shows the
 *   friendly error page.
 * - Hosted Supabase must use the pooler port 6543. A local database (CI,
 *   `supabase start`) may use any port.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Add it to .env.local with port 6543 (Supavisor pooler).');
  if (/supabase\.(com|co)/.test(url) && !url.includes(':6543/')) {
    throw new Error('DATABASE_URL must use port 6543 (Supavisor pooler), not 5432. Update it in .env.local.');
  }
  return drizzle(postgres(url, { max: 1, prepare: false, idle_timeout: 20, max_lifetime: 1800 }));
}

type Db = ReturnType<typeof connect>;
let instance: Db | null = null;

export function getDbClient(): Db {
  return (instance ??= connect());
}

/** Same object as getDbClient(), usable as `db.transaction(...)`; connects on first use. */
export const db = new Proxy({} as Db, {
  get(_t, prop) {
    const real = getDbClient();
    const v = Reflect.get(real, prop, real);
    return typeof v === 'function' ? v.bind(real) : v;
  },
});
