/**
 * db/scripts/apply.ts
 *
 * Builds the `app` schema from db/sql/01_schema.sql, 02_security.sql and
 * 03_seed.sql, in ONE transaction: either everything applies, or nothing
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

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';

const FILES = ['01_schema.sql', '02_security.sql', '03_seed.sql'];
const SQL_DIR = join(process.cwd(), 'db', 'sql');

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
      for (const file of FILES) {
        await tx.unsafe(readFileSync(join(SQL_DIR, file), 'utf8'));
        console.log(`applied ${file}`);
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
