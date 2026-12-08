import { sql } from 'drizzle-orm';
import { db } from '@/app/db/client';

export const dynamic = 'force-dynamic';

/**
 * Uptime check (used by .github/workflows/uptime.yml): is the site up AND can
 * it reach the database? Says nothing else about the system.
 */
export async function GET() {
  const t = Date.now();
  try {
    await Promise.race([
      db.execute(sql`select 1`),
      new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 8000)),
    ]);
    return Response.json({ ok: true, db: 'ok', ms: Date.now() - t }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json({ ok: false, db: 'unreachable', ms: Date.now() - t }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
