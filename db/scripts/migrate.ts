/**
 * db/scripts/migrate.ts — bring an EXISTING database up to date, in place.
 *
 *   npm run db:migrate
 *
 * Applies each migration in db/sql/migrations/ that has not been recorded in
 * app.schema_migrations, in order, each in its own transaction (a failing
 * migration changes nothing and stops the run). Never drops tables or data.
 * An already-applied migration whose file has since CHANGED is an error: edit
 * history by adding a new migration, not by rewriting an old one.
 */
import postgres from 'postgres';
import { readMigrations } from './migrations';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set.');
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await sql.unsafe(`create table if not exists app.schema_migrations (
      name text primary key, sha256 text not null, applied_at timestamptz not null default now())`);
    const done = new Map((await sql<{ name: string; sha256: string }[]>`select name, sha256 from app.schema_migrations`).map((r) => [r.name, r.sha256]));

    let applied = 0;
    for (const m of readMigrations()) {
      const seen = done.get(m.name);
      if (seen) {
        if (seen !== m.sha256) throw new Error(`${m.name} was already applied but its file has changed. Add a new migration instead.`);
        continue;
      }
      await sql.begin(async (tx) => {
        await tx.unsafe(m.sql);
        await tx.unsafe('insert into app.schema_migrations (name, sha256) values ($1, $2)', [m.name, m.sha256]);
      });
      console.log(`applied ${m.name}`);
      applied++;
    }
    console.log(applied ? `Done: ${applied} migration(s) applied.` : 'Already up to date.');
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error('FAILED, that migration changed nothing:', err.message);
  process.exit(1);
});
