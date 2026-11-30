/**
 * db/scripts/apply.ts
 *
 * Builds the `app` schema FROM SCRATCH: db/sql/01..03 then every file in
 * db/sql/migrations/, in ONE transaction: either everything applies, or nothing
 * changes.
 *
 * 01_schema.sql starts with `drop schema app cascade`, so this script refuses
 * to run if the app schema already has users or posts. Pass --force-reset only
 * if you really mean to delete them.
 *
 *   npx tsx --env-file=.env.local db/scripts/apply.ts
 *
 * Uses DATABASE_URL with prepare: false (same as app/db/client.ts).
 */

import postgres from 'postgres';
import { readBaseline, readMigrations } from './migrations';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set.');
  const forceReset = process.argv.includes('--force-reset');

  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });

  try {
    const [{ has_profiles }] = await sql<{ has_profiles: boolean }[]>`
      select to_regclass('app.profiles') is not null as has_profiles`;

    if (has_profiles) {
      const [{ users }] = await sql.unsafe<{ users: number }[]>(
        `select count(*)::int as users from app.profiles`,
      );
      const [{ has_posts }] = await sql<{ has_posts: boolean }[]>`
        select to_regclass('app.tuition_posts') is not null as has_posts`;
      const posts = has_posts
        ? (await sql.unsafe<{ n: number }[]>(`select count(*)::int as n from app.tuition_posts`))[0].n
        : 0;
      if ((users > 0 || posts > 0) && !forceReset) {
        throw new Error(
          `app schema has ${users} profiles and ${posts} posts. Refusing to rebuild ` +
            `(it would delete them). Re-run with --force-reset only if you mean it.`,
        );
      }
    }

    await sql.begin(async (tx) => {
      for (const file of readBaseline()) {
        await tx.unsafe(file.sql);
        console.log(`applied ${file.name}`);
      }
      for (const m of readMigrations()) {
        await tx.unsafe(m.sql);
        await tx.unsafe('insert into app.schema_migrations (name, sha256) values ($1, $2)', [m.name, m.sha256]);
        console.log(`applied migration ${m.name}`);
      }
    });

    console.log('Done: app schema rebuilt.');
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error('FAILED, nothing was changed:', err.message);
  process.exit(1);
});
