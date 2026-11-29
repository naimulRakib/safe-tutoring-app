import type { Config } from 'drizzle-kit';

/**
 * drizzle-kit config — used ONLY for `npx drizzle-kit studio` (browsing data).
 *
 * The database is built from hand-written SQL in db/sql/ (source of truth),
 * applied with `npm run db:apply`. Do NOT run drizzle-kit generate or push:
 * they would try to rewrite the schema from db/schema/index.ts, which is only
 * a TypeScript mirror for typed queries.
 *
 * Studio needs DIRECT_URL (session pooler, port 5432), not the transaction
 * pooler in DATABASE_URL.
 */
export default {
  schema: './db/schema/index.ts',
  dialect: 'postgresql',
  schemaFilter: ['app'],
  dbCredentials: { url: process.env.DIRECT_URL! },
} satisfies Config;
