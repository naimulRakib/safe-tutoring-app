# Running ScholarGrid safely

## What runs automatically

| What | When | Where to look |
|---|---|---|
| **CI**: types, lint, unit tests, a build with no database keys | every pull request and push to `main` | the PR's "Checks" tab |
| **CI database check**: a throwaway Supabase is started on the CI machine, the schema is built from scratch, then all row-level-security checks, the TypeScript-schema check and the fresh-build check run | same | same. **Never touches the live database** and needs no secrets |
| **Uptime**: `GET /api/health` (site up + database reachable) | every 30 minutes | Actions → Uptime. A failed run emails the repo owner |

Merge only when CI is green.

## Staging database (one-time setup, needs your Supabase account)

Today the browser tests (`e2e/`) run against the live database with throwaway
`e2e-…@example.com` accounts. That works, but for a moment test tutors can appear
on the public homepage. A second Supabase project fixes it:

1. supabase.com → **New project**, e.g. `scholargrid-staging`, region **South Asia (Mumbai)**.
2. Create `.env.staging` in the project folder (git ignores every `.env*` file) with the
   same four names as `.env.local`, filled with the **staging** project's values:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
   `DATABASE_URL` (pooler, port 6543), plus `APP_SECRET`.
3. Build its schema: `ENV_FILE=.env.staging npm run db:apply`
4. Vercel → project **scholar-grid** → Settings → Environment Variables: add the
   staging values for the **Preview** environment only. Every PR then gets a
   working preview link backed by staging.
5. Run the browser tests against a preview link instead of live:
   `E2E_BASE=https://<preview-url> node --env-file=.env.staging e2e/portal.mjs`

All `npm run db:*` scripts accept `ENV_FILE=…` the same way.

## Changing the database

1. Add `db/sql/migrations/NNN_name.sql` (never edit an applied one; `db:migrate` refuses).
2. Mirror new tables/columns in `db/schema/index.ts`, add checks to `db/tests/rls-check.ts`.
3. Open a PR: CI builds it from scratch and runs the checks.
4. After merging: `npm run db:migrate` (live), then `npm run db:test` and `npm run db:docs`.
