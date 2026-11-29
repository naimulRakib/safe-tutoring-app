/**
 * db/tests/schema-drift.ts
 *
 * Fails if db/schema/index.ts (the TypeScript mirror) and the real `app`
 * schema disagree on any table or column. Run after every change to
 * db/sql/*.sql.
 *
 *   npx tsx --env-file=.env.local db/tests/schema-drift.ts
 */

import postgres from 'postgres';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import * as schema from '../schema';

async function main() {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
  try {
    const rows = await sql<{ table_name: string; column_name: string }[]>`
      select c.table_name, c.column_name
      from information_schema.columns c
      join pg_tables t on t.schemaname = c.table_schema and t.tablename = c.table_name
      where c.table_schema = 'app'`;

    const real = new Map<string, Set<string>>();
    for (const r of rows) {
      if (!real.has(r.table_name)) real.set(r.table_name, new Set());
      real.get(r.table_name)!.add(r.column_name);
    }

    const problems: string[] = [];
    const mirrored = new Set<string>();

    for (const value of Object.values(schema)) {
      if (!(value instanceof PgTable)) continue;
      const { name, columns } = getTableConfig(value);
      mirrored.add(name);
      const dbCols = real.get(name);
      if (!dbCols) {
        problems.push(`table ${name} is in TypeScript but not in the database`);
        continue;
      }
      const tsCols = new Set(columns.map((c) => c.name));
      for (const c of tsCols) if (!dbCols.has(c)) problems.push(`${name}.${c} is in TypeScript but not in the database`);
      for (const c of dbCols) if (!tsCols.has(c)) problems.push(`${name}.${c} is in the database but not in TypeScript`);
    }
    for (const t of real.keys()) if (!mirrored.has(t)) problems.push(`table ${t} is in the database but not in TypeScript`);

    if (problems.length) {
      problems.forEach((p) => console.log(' - ' + p));
      console.log(`\n${problems.length} mismatches`);
      process.exitCode = 1;
    } else {
      console.log(`Schema mirror OK: ${mirrored.size} tables match the database.`);
    }
  } finally {
    await sql.end();
  }
}

main();
