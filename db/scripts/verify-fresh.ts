/**
 * db/scripts/verify-fresh.ts — proves "baseline + migrations" really builds the
 * database you are running.
 *
 *   npm run db:verify-fresh
 *
 * Takes a fingerprint of the live `app` schema (columns, functions, views,
 * policies, indexes, grants), then — inside ONE transaction that is ALWAYS
 * rolled back — rebuilds the schema from scratch and fingerprints that too.
 * If they differ, a fresh install would not match production. Real data is
 * never lost (the rebuild is rolled back), but it briefly locks the app tables,
 * so run it when nobody is mid-request.
 */
import postgres from 'postgres';
import { readBaseline, readMigrations } from './migrations';

type Q = (strings: TemplateStringsArray) => Promise<Record<string, string>[]>;

async function fingerprint(q: Q): Promise<string[]> {
  const out: string[] = [];
  for (const r of await q`select table_name, column_name, udt_name, is_nullable, coalesce(column_default,'') d from information_schema.columns where table_schema='app' order by 1,2`)
    out.push(`column ${r.table_name}.${r.column_name} ${r.udt_name} null=${r.is_nullable} default=${r.d.replace(/\s+/g, ' ')}`);
  for (const r of await q`select p.proname, pg_get_function_identity_arguments(p.oid) a, p.prosecdef sd, pg_get_function_result(p.oid) res from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='app' order by 1,2`)
    out.push(`function ${r.proname}(${r.a}) returns ${r.res} definer=${r.sd}`);
  for (const r of await q`select viewname from pg_views where schemaname='app' order by 1`) out.push(`view ${r.viewname}`);
  for (const r of await q`select tablename, policyname, cmd from pg_policies where schemaname='app' order by 1,2`) out.push(`policy ${r.tablename} ${r.policyname} ${r.cmd}`);
  for (const r of await q`select tablename, indexname from pg_indexes where schemaname='app' order by 1,2`) out.push(`index ${r.tablename} ${r.indexname}`);
  for (const r of await q`select table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema='app' and grantee in ('anon','authenticated') order by 1,2,3`)
    out.push(`grant ${r.table_name} ${r.grantee} ${r.privilege_type}`);
  for (const r of await q`select table_name, column_name, grantee, privilege_type from information_schema.column_privileges where table_schema='app' and grantee in ('anon','authenticated') and privilege_type in ('SELECT','UPDATE','INSERT') order by 1,2,3,4`)
    out.push(`colgrant ${r.table_name}.${r.column_name} ${r.grantee} ${r.privilege_type}`);
  for (const r of await q`select p.proname, a.grantee from pg_proc p join pg_namespace n on n.oid=p.pronamespace, lateral (select (aclexplode(coalesce(p.proacl, acldefault('f', p.proowner)))).grantee::regrole::text grantee) a where n.nspname='app' and a.grantee in ('anon','authenticated','-') order by 1,2`)
    out.push(`fngrant ${r.proname} ${r.grantee}`);
  return out;
}

const ROLLBACK = Symbol('rollback');

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set.');
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const live = await fingerprint(sql as unknown as Q);
    let fresh: string[] = [];
    try {
      await sql.begin(async (tx) => {
        for (const f of readBaseline()) await tx.unsafe(f.sql);
        for (const m of readMigrations()) {
          await tx.unsafe(m.sql);
          await tx.unsafe('insert into app.schema_migrations (name, sha256) values ($1, $2)', [m.name, m.sha256]);
        }
        fresh = await fingerprint(tx as unknown as Q);
        throw ROLLBACK; // never keep the rebuild
      });
    } catch (e) {
      if (e !== ROLLBACK) throw e;
    }

    const missing = live.filter((x) => !fresh.includes(x));
    const extra = fresh.filter((x) => !live.includes(x));
    if (missing.length || extra.length) {
      console.log('A fresh build DIFFERS from the live database:');
      missing.slice(0, 25).forEach((x) => console.log('  only in live :', x));
      extra.slice(0, 25).forEach((x) => console.log('  only in fresh:', x));
      process.exitCode = 1;
    } else {
      console.log(`Fresh build matches the live database exactly (${live.length} facts compared; rebuild rolled back).`);
    }
  } finally {
    await sql.end();
  }
}

main().catch((err) => { console.error('FAILED:', err.message); process.exit(1); });
