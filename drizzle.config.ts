import type { Config } from 'drizzle-kit';

/**
 * drizzle-kit config.
 *
 * WHY DIRECT_URL, NOT DATABASE_URL:
 * The app runs on DATABASE_URL (Supavisor transaction pooler, port 6543),
 * which disables prepared statements — drizzle-kit's migrate/push/studio
 * commands need those, so they always go through DIRECT_URL (session
 * pooler or direct connection, port 5432) instead. See app/db/client.ts
 * for the same distinction on the app side.
 *
 * WHY db/schema/ (Postgres schema "app"), NOT app/db/schema.ts ("public"):
 * app/db/schema.ts is v1's schema, covering 4 of the live database's 17
 * `public`-schema tables (see docs/legacy-sql/phase0_snapshot_before_
 * lockdown.sql for the full live shape) — it is left alone, still used
 * by the v1 server actions. db/schema/ is the v2 rewrite (ScholarGrid v2
 * plan §3), built in its own Postgres schema ("app") so it is fully
 * additive and reversible until a deliberate, verified cutover.
 *
 * WHY MIGRATIONS GO TO db/migrations, NOT app/db/migrations:
 * app/db/migrations/ holds 14 overlapping, partially-conflicting
 * hand-written SQL files (see REFACTORING.md and the Phase 0 audit). It
 * is being archived to docs/legacy-sql/, not extended. db/migrations/
 * already holds the Phase 0 lockdown SQL; drizzle-kit-generated
 * migrations and the hand-written RLS/function migration that follows
 * each one both live there, in one numbered sequence.
 */

export default {
  schema: './db/schema/*.ts',
  out: './db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    // Session pooler / direct connection — NOT the DATABASE_URL transaction
    // pooler. Must support prepared statements.
    url: process.env.DIRECT_URL!,
  },
  strict: true,
  verbose: true,
} satisfies Config;
