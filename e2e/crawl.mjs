// Crawl the site as a visitor, a student, a tutor and an admin: follow every same-site link
// (2 levels deep), and report console errors, page crashes, failed requests and broken pages.
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { onInterrupt, removeStale } from './_cleanup.mjs';
const require = createRequire(process.cwd() + '/package.json');
const { createClient } = require('@supabase/supabase-js');
const postgres = require('postgres');
const BASE = process.env.E2E_BASE ?? 'http://localhost:3100';
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
await removeStale(admin, sql);
const ids = [];
onInterrupt(async () => { for (const id of ids) await admin.auth.admin.deleteUser(id).catch(() => {}); await sql.end({ timeout: 2 }); });
const stamp = Date.now(), PW = 'E2e-test-pass-123';
const problems = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
try {
  const mk = async (role, n) => { const { data, error } = await admin.auth.admin.createUser({ email: `e2e-crawl-${n}-${stamp}@example.com`, password: PW, email_confirm: true, user_metadata: { role, full_name: 'Crawl ' + n } }); if (error) throw error; ids.push(data.user.id); return data.user; };
  const S = await mk('student', 'student'), T = await mk('tutor', 'tutor'), A = await mk('student', 'admin');
  const area = (await sql`select id from app.areas where name_en = 'Mirpur 10'`)[0].id;
  const math = (await sql`select id from app.subjects where name_en = 'Mathematics'`)[0].id;
  for (const u of [S, T, A]) await sql`update app.profiles set area_id = ${area} where id = ${u.id}`;
  await sql`update app.profiles set is_admin = true where id = ${A.id}`;
  await sql`insert into app.tutor_subjects values (${T.id}, ${math})`;
  const [post] = await sql`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week) values (${S.id}, 'Crawl request', ${area}, 'ssc', 3) returning id`;
  await sql`insert into app.post_subjects values (${post.id}, ${math})`;
  await sql`insert into app.applications (post_id, tutor_id, message) values (${post.id}, ${T.id}, 'hello')`;

  const crawl = async (who, user) => {
    const ctx = await browser.newContext({ permissions: ['geolocation'], geolocation: { latitude: 23.81, longitude: 90.37 } });
    const p = await ctx.newPage(); p.setDefaultTimeout(30000);
    const note = (kind, msg) => problems.push(`[${who}] ${kind}: ${msg}`);
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) note('console error', `${p.url().replace(BASE, '')} -> ${m.text().slice(0, 180)}`); });
    p.on('pageerror', (e) => note('page crash', `${p.url().replace(BASE, '')} -> ${e.message.slice(0, 180)}`));
    p.on('response', (r) => { const u = r.url(); if (u.startsWith(BASE) && r.status() >= 400 && !u.includes('_rsc')) note(`HTTP ${r.status()}`, u.replace(BASE, '')); });
    if (user) {
      await p.goto(`${BASE}/login`); await p.fill('input[type=email]', user.email); await p.fill('input[type=password]', PW);
      await p.getByRole('button', { name: /^(log in|লগ ইন|initialize session)$/i }).click(); await p.waitForURL(/\/(student|tutor|profile|home)/);
    }
    const seen = new Set(); let queue = [user ? '/home' : '/']; let visited = 0;
    for (let depth = 0; depth < 3 && queue.length; depth++) {
      const next = [];
      for (const path of queue) {
        if (seen.has(path)) continue; seen.add(path); visited++;
        const resp = await p.goto(BASE + path, { waitUntil: 'networkidle' }).catch((e) => { note('navigation failed', `${path} ${e.message.slice(0, 80)}`); return null; });
        if (resp && resp.status() >= 400) note(`page ${resp.status()}`, path);
        const body = (await p.locator('body').innerText().catch(() => '')).slice(0, 4000);
        if (/Application error|Internal Server Error|This page could not be found|Something went wrong/i.test(body)) note('error text on page', `${path}: ${body.match(/Application error[^\n]*|Internal Server Error|This page could not be found|Something went wrong[^\n]*/i)?.[0]}`);
        const links = await p.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href')));
        for (const h of links) if (h && h.startsWith('/') && !h.startsWith('//') && !seen.has(h.split('#')[0])) next.push(h.split('#')[0]);
      }
      queue = [...new Set(next)].slice(0, 40);
    }
    console.log(`${who.padEnd(8)} visited ${visited} pages`);
    await ctx.close();
  };
  await crawl('visitor', null);
  await crawl('student', S);
  await crawl('tutor', T);
  await crawl('admin', A);
  // A link to something that does not exist
  const p = await (await browser.newContext()).newPage();
  const r = await p.goto(`${BASE}/this-page-does-not-exist`);
  console.log(`unknown page -> HTTP ${r.status()}, says: "${(await p.locator('body').innerText()).slice(0, 80).replace(/\n/g, ' ')}"`);
  const r2 = await p.goto(`${BASE}/tutors/00000000-0000-4000-a000-000000000000`);
  console.log(`missing tutor -> HTTP ${r2.status()}`);
} finally {
  await browser.close();
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  // A cached public page (homepage is refreshed every 60 s) may still link to a tutor
  // that a test run just deleted. That's expected; anything else is a real problem.
  const gone = new Set();
  for (const id of new Set(problems.flatMap((x) => x.match(/\/tutors\/([0-9a-f-]{36})/)?.[1] ?? [])))
    if (!(await sql`select 1 from app.profiles where id = ${id}`).length) gone.add(id);
  const isGone = (x) => [...gone].some((id) => x.includes(id));
  if (gone.size) console.log(`(note: cached page still linked to ${gone.size} deleted test tutor(s); they now get the friendly 404)`);
  problems.splice(0, problems.length, ...problems.filter((x) => !isGone(x)));
  process.exitCode = problems.length ? 1 : 0;
  console.log(problems.length ? `\n${problems.length} PROBLEM(S):\n` + [...new Set(problems)].map((x) => '  ' + x).join('\n') : '\nNo console errors, crashes, failed requests or broken pages.');
  await sql.end();
}
