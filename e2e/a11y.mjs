// Accessibility check (axe-core, WCAG 2.1 A/AA) of the main pages, as a visitor, a student, a tutor and an admin.
//   node --env-file=.env.local e2e/a11y.mjs        (E2E_BASE defaults to http://localhost:3100)
// Fails on "serious" or "critical" problems; lists the rest.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { onInterrupt, removeStale } from './_cleanup.mjs';
const require = createRequire(process.cwd() + '/package.json');
const { createClient } = require('@supabase/supabase-js');
const postgres = require('postgres');
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const BASE = process.env.E2E_BASE ?? 'http://localhost:3100';
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
await removeStale(admin, sql);
const ids = [];
onInterrupt(async () => { for (const id of ids) await admin.auth.admin.deleteUser(id).catch(() => {}); await sql.end({ timeout: 2 }); });
const stamp = Date.now(), PW = 'E2e-test-pass-123';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const serious = [], minor = [];

try {
  const mk = async (role, n) => { const { data, error } = await admin.auth.admin.createUser({ email: `e2e-a11y-${n}-${stamp}@example.com`, password: PW, email_confirm: true, user_metadata: { role, full_name: 'A11y ' + n } }); if (error) throw error; ids.push(data.user.id); return data.user; };
  const S = await mk('student', 'student'), T = await mk('tutor', 'tutor'), A = await mk('student', 'admin');
  const area = (await sql`select id from app.areas where name_en = 'Mirpur 10'`)[0].id;
  for (const u of [S, T, A]) await sql`update app.profiles set area_id = ${area} where id = ${u.id}`;
  await sql`update app.profiles set is_admin = true where id = ${A.id}`;
  const [post] = await sql`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week, status) values (${S.id}, 'A11y request', ${area}, 'ssc', 3, 'closed') returning id`;
  const [app] = await sql`insert into app.applications (post_id, tutor_id, message, status) values (${post.id}, ${T.id}, 'hi', 'accepted') returning id`;
  await sql`insert into app.messages (application_id, sender_id, body) values (${app.id}, ${T.id}, 'Hello')`;

  const audit = async (who, user, paths) => {
    const ctx = await browser.newContext({ permissions: ['geolocation'], geolocation: { latitude: 23.81, longitude: 90.37 } });
    const p = await ctx.newPage(); p.setDefaultTimeout(30000);
    if (user) {
      await p.goto(`${BASE}/login`); await p.fill('input[type=email]', user.email); await p.fill('input[type=password]', PW);
      await p.getByRole('button', { name: /^(log in|লগ ইন|initialize session)$/i }).click(); await p.waitForURL(/\/(student|tutor|profile|home|admin)/);
    }
    for (const path of paths) {
      await p.goto(BASE + path); await p.waitForLoadState('networkidle');
      await p.evaluate(AXE);
      const res = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations
        .map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ') + (n.failureSummary ? ' :: ' + n.failureSummary.split('\n').slice(1, 2).join('') : '')) })));
      for (const v of res) (v.impact === 'serious' || v.impact === 'critical' ? serious : minor).push(`[${who}] ${path}  ${v.impact}  ${v.id}: ${v.help}\n      ${v.nodes.join('\n      ')}`);
      console.log(`  ${who.padEnd(8)} ${path.padEnd(40)} ${res.length ? res.map((v) => `${v.id}(${v.impact})`).join(', ') : 'clean'}`);
    }
    await ctx.close();
  };
  await audit('visitor', null, ['/', '/login', '/signup', '/forgot-password', '/tutors', `/tutors/${T.id}`, '/terms', '/privacy', '/nope']);
  await audit('student', S, ['/student', '/student/posts/new', `/student/posts/${post.id}`, `/chat/${app.id}`, '/classes', '/notifications', '/profile', '/map']);
  await audit('tutor', T, ['/tutor', '/tutor/applications', `/chat/${app.id}`, '/profile']);
  await audit('admin', A, ['/admin']);
} finally {
  await browser.close();
  for (const id of ids) await admin.auth.admin.deleteUser(id).catch(() => {});
  await sql.end();
  if (minor.length) console.log(`\n${minor.length} moderate/minor:\n  ` + [...new Set(minor)].join('\n  '));
  console.log(serious.length ? `\n${serious.length} SERIOUS/CRITICAL:\n  ` + [...new Set(serious)].join('\n  ') : '\nNo serious or critical accessibility problems.');
  process.exitCode = serious.length ? 1 : 0;
}
