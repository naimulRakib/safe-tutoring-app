/**
 * db/scripts/migrations.ts — shared by apply.ts, migrate.ts and verify-fresh.ts.
 *
 * The database is defined by the three baseline files (db/sql/01..03) PLUS every
 * file in db/sql/migrations/, applied in name order. A fresh build runs all of
 * them; an existing database (which may hold real users) only runs the ones it
 * has not seen, so nothing is ever rebuilt or deleted.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SQL_DIR = join(process.cwd(), 'db', 'sql');
export const BASELINE = ['01_schema.sql', '02_security.sql', '03_seed.sql'];

export type Migration = { name: string; sql: string; sha256: string };

export function readMigrations(): Migration[] {
  const dir = join(SQL_DIR, 'migrations');
  return readdirSync(dir)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f))
    .sort()
    .map((name) => {
      const sql = readFileSync(join(dir, name), 'utf8');
      return { name, sql, sha256: createHash('sha256').update(sql).digest('hex') };
    });
}

export const readBaseline = () => BASELINE.map((f) => ({ name: f, sql: readFileSync(join(SQL_DIR, f), 'utf8') }));
