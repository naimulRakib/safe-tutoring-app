// A phone-sized browser (iPhone 14 size), logged in, on the live site: speed + layout problems.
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
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
try {
  const mk = async (role, name) => { const { data, error } = await admin.auth.admin.createUser({ email: `e2e-mob-${role}-${stamp}@example.com`, password: PW, email_confirm: true, user_metadata: { role, full_name: name } }); if (error) throw error; ids.push(data.user.id); return data.user; };
  const S = await mk('student', 'Mobile Student Name'), T = await mk('tutor', 'Mobile Tutor With A Fairly Long Name');
  const [area] = await sql`select id from app.areas where name_en = 'Mirpur 10'`;
  const [math] = await sql`select id from app.subjects where name_en = 'Mathematics'`;
  await sql`update app.profiles set area_id = ${area.id}, phone = '01700000077', gender = 'male' where id = ${S.id}`;
  await sql`update app.profiles set area_id = ${area.id}, phone = '01800000077', gender = 'male' where id = ${T.id}`;
  await sql`update app.tutor_details set institution = 'Bangladesh University of Engineering and Technology', bio = 'I teach maths and physics to SSC and HSC students with a lot of practice problems.', rate_min = 3000, rate_max = 5000 where profile_id = ${T.id}`;
  await sql`insert into app.tutor_subjects values (${T.id}, ${math.id})`;
  await sql`update app.profiles set show_on_map = true, location = app.pt(23.8085, 90.3702), location_updated_at = now() where id = ${T.id}`;
  const [post] = await sql`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week, budget_min, budget_max, details) values (${S.id}, 'Needaverygoodmathematicsandphysicstutorformysscexampreparation1234567890', ${area.id}, 'ssc', 3, 3000, 4500, 'Prefer evenings. Focus on algebra, geometry and mechanics.') returning id`;
  await sql`insert into app.post_subjects values (${post.id}, ${math.id})`;
  const [ap] = await sql`insert into app.applications (post_id, tutor_id, message) values (${post.id}, ${T.id}, 'Hello, I would love to help. I have taught SSC maths for three years.') returning id`;
  await sql`insert into app.messages (application_id, sender_id, body) values (${ap.id}, ${T.id}, 'Hello! https://example.com/a/very/long/link/without/any/spaces/that/keeps/going/and/going/forever/and/ever')`;

  const results = [];
  const visit = async (page, label, path) => {
    const t0 = Date.now();
    const resp = await page.goto(`${BASE}${path}`, { waitUntil: 'load' });
    const ms = Date.now() - t0;
    const overflow = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    const tooWide = overflow.scroll > overflow.client + 1;
    // Anything wider than the screen that is not inside an intentionally scrolling nav?
    const offenders = tooWide ? await page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && !e.closest('nav')).slice(0, 3).map(e => e.tagName + '.' + String(e.className).slice(0, 40))) : [];
    const smallTargets = await page.evaluate(() => [...document.querySelectorAll('a, button')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 32) && !e.closest('nav'); }).length);
    results.push({ label, status: resp?.status(), ms, horizontalScroll: tooWide, offenders, smallTapTargets: smallTargets });
    await page.screenshot({ path: `e2e-shots/mobile-${label}.png`, fullPage: true });
  };
  const login = async (u) => { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const p = await ctx.newPage(); p.setDefaultTimeout(30000); await p.goto(`${BASE}/login`); await p.fill('input[type=email]', u.email); await p.fill('input[type=password]', PW); await p.getByRole('button', { name: /^(log in|লগ ইন|initialize session)$/i }).click(); await p.waitForURL(/\/(student|tutor|profile|home)/); return p; };
  const anon = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await visit(anon, 'landing', '/');
  await visit(anon, 'login', '/login');
  await visit(anon, 'signup', '/signup');
  await visit(anon, 'tutors', '/tutors');
  await visit(anon, 'tutor-profile', `/tutors/${T.id}`);
  const sp = await login(S), tp = await login(T);
  await visit(sp, 's-requests', '/student');
  await visit(sp, 's-newpost', '/student/posts/new');
  await visit(sp, 's-post', `/student/posts/${post.id}`);
  await visit(sp, 's-chat', `/chat/${ap.id}`);
  await visit(sp, 's-profile', '/profile');
  await visit(sp, 's-map', '/map');
  await visit(sp, 's-classes', '/classes');
  await sql`update app.profiles set is_admin = true where id = ${S.id}`; // to check the admin page's layout too (the account is deleted at the end)
  await visit(sp, 's-admin', '/admin');
  await visit(sp, 's-tutor-invite', `/tutors/${T.id}`);
  await visit(tp, 't-feed', '/tutor');
  await visit(tp, 't-post', `/tutor/posts/${post.id}`);
  await visit(tp, 't-apps', '/tutor/applications');
  await visit(tp, 't-profile', '/profile');
  await visit(tp, 't-map', '/map');
  await visit(tp, 't-classes', '/classes');
  console.log('page'.padEnd(14), 'status', 'load ms', 'sideways-scroll', 'small tap targets');
  for (const r of results) console.log(r.label.padEnd(14), String(r.status).padEnd(6), String(r.ms).padEnd(7), (r.horizontalScroll ? 'YES ' + JSON.stringify(r.offenders) : 'no').padEnd(15), r.smallTapTargets);
  const times = results.map(r => r.ms).sort((a, b) => a - b);
  console.log(`\nslowest ${times.at(-1)} ms, median ${times[Math.floor(times.length / 2)]} ms`);
} finally {
  await browser.close();
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  await sql.end();
}
