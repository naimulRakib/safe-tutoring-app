// The buttons that act on the page you are already on: Not interested, Close request, Withdraw.
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { onInterrupt, removeStale } from './_cleanup.mjs';
const PROJECT = process.cwd(); // run from the project root
const BASE = process.env.E2E_BASE ?? 'http://localhost:3100';
const require = createRequire(PROJECT + '/package.json');
const { createClient } = require('@supabase/supabase-js');
const postgres = require('postgres');
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
await removeStale(admin, sql);
onInterrupt(async () => { for (const id of ids) await admin.auth.admin.deleteUser(id).catch(() => {}); await sql.end({ timeout: 2 }); });
const stamp = Date.now(), PW = 'E2e-test-pass-123', ids = [];
let passed = 0, failed = 0;
const step = async (name, fn) => { try { await fn(); passed++; console.log(`  ok    ${name}`); } catch (e) { failed++; console.log(`  FAIL  ${name}\n        ${String(e.message).split('\n')[0]}`); } };
const seen = async (page, text, ms = Number(process.env.E2E_MS ?? 5000)) => { const t = Date.now(); await page.getByText(text, { exact: false }).first().waitFor({ timeout: ms }); console.log(`        ("${text}" appeared after ${Date.now() - t} ms)`); };

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
try {
  const mk = async (role, name) => { const { data, error } = await admin.auth.admin.createUser({ email: `e2e-btn-${role}-${name}-${stamp}@example.com`, password: PW, email_confirm: true, user_metadata: { role, full_name: `Btn ${name}` } }); if (error) throw error; ids.push(data.user.id); return data.user; };
  const S = await mk('student', 'Student'), T1 = await mk('tutor', 'TutorOne'), T2 = await mk('tutor', 'TutorTwo');
  const [area] = await sql`select id from app.areas limit 1`;
  const post = async (title) => (await sql`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week) values (${S.id}, ${title}, ${area.id}, 'ssc', 2) returning id`)[0].id;
  const apply = async (postId, tutor) => (await sql`insert into app.applications (post_id, tutor_id, message) values (${postId}, ${tutor.id}, 'hello') returning id`)[0].id;
  const pA = await post('Post A'), pB = await post('Post B');
  await apply(pA, T1); await apply(pA, T2); await apply(pB, T1);
  for (const u of [S, T1]) await sql`update app.profiles set full_name = ${'Btn ' + u.email.split('-')[3]}, area_id = ${area.id} where id = ${u.id}`;

  const login = async (u) => { const p = await (await browser.newContext()).newPage(); p.setDefaultTimeout(20000); await p.goto(`${BASE}/login`); await p.fill('input[type=email]', u.email); await p.fill('input[type=password]', PW); await p.getByRole('button', { name: /^(log in|লগ ইন|initialize session)$/i }).click(); await p.waitForURL(/\/(profile|student|tutor)/); return p; };
  const sp = await login(S), tp = await login(T1);

  console.log('\nStudent, on one request page');
  await sp.goto(`${BASE}/student/posts/${pA}`);
  await step('"Not interested" updates the page at once, with no redirect or stuck button', async () => {
    const before = sp.url();
    await sp.getByRole('button', { name: /not interested/i }).first().click();
    await seen(sp, 'Not selected');
    if (sp.url() !== before) throw new Error('URL changed: ' + sp.url());
    if (await sp.getByRole('button', { name: /please wait/i }).count()) throw new Error('a button is stuck on "Please wait…"');
  });
  await step('"Close request" updates the page at once and rejects the remaining applicant', async () => {
    sp.once('dialog', (d) => d.accept());
    await sp.getByRole('button', { name: /close request/i }).click();
    await seen(sp, 'Closed');
    const r = await sql`select status from app.applications where post_id = ${pA} order by status`;
    if (!r.every((x) => x.status === 'rejected')) throw new Error(JSON.stringify(r));
    if (await sp.getByRole('button', { name: /close request|accept tutor|not interested/i }).count()) throw new Error('action buttons are still shown on a closed request');
  });

  console.log('\nTutor, on the applications page');
  await tp.goto(`${BASE}/tutor/applications`);
  await step('"Withdraw" updates the page at once', async () => {
    tp.once('dialog', (d) => d.accept());
    const before = tp.url();
    await tp.getByRole('button', { name: /withdraw/i }).first().click();
    await seen(tp, 'Withdrawn');
    if (tp.url() !== before) throw new Error('URL changed: ' + tp.url());
    const [r] = await sql`select count(*)::int n from app.applications where post_id = ${pB} and status = 'withdrawn'`;
    if (r.n !== 1) throw new Error('database did not record the withdrawal');
  });
} finally {
  await browser.close();
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  const [left] = await sql`select (select count(*)::int from app.tuition_posts) posts`;
  console.log(`\ncleanup: leftover posts=${left.posts}`);
  await sql.end();
  console.log(`${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
