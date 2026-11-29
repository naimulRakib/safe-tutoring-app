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
 * WHY schema.ts STAYS WHERE IT IS FOR NOW:
 * app/db/schema.ts currently covers only 4 of the 17 live tables (see
 * docs/legacy-sql/phase0_snapshot_before_lockdown.sql for the full live
 * shape). Pointing drizzle-kit at it today and running `generate` would
 * produce a migration that tries to (re)create tables Postgres already
 * has. The schema v2 rewrite (ScholarGrid v2 plan, Phase 1) replaces this
 * file wholesale before any `generate`/`migrate` is run for real — this
 * config exists so that work has the right tool already wired up.
 *
 * WHY MIGRATIONS GO TO drizzle/migrations, NOT app/db/migrations:
 * app/db/migrations/ holds 14 years^Wmonths of hand-written, overlapping,
 * partially-conflicting SQL (see REFACTORING.md and the Phase 0 audit).
 * It is being archived to docs/legacy-sql/, not extended. All
 * drizzle-kit-generated migrations from here on go in a clean folder.
 */

export default {
  schema: './app/db/schema.ts',
  out: './drizzle/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    // Session pooler / direct connection — NOT the DATABASE_URL transaction
    // pooler. Must support prepared statements.
    url: process.env.DIRECT_URL!,
  },
  strict: true,
  verbose: true,
} satisfies Config;
