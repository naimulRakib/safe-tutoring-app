// Report, block, suspend, hide a review, delete an account, legal pages: in a real browser.
//   node --env-file=.env.local e2e/trust-safety.mjs     (E2E_BASE defaults to http://localhost:3100)
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { onInterrupt, removeStale } from './_cleanup.mjs';
const require = createRequire(process.cwd() + '/package.json');
const { createClient } = require('@supabase/supabase-js');
const postgres = require('postgres');
const BASE = process.env.E2E_BASE ?? 'http://localhost:3100';
const MS = 20000;
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
await removeStale(admin, sql);
const ids = [];
onInterrupt(async () => { for (const id of ids) await admin.auth.admin.deleteUser(id).catch(() => {}); await sql.end({ timeout: 2 }); });
const stamp = Date.now(), PW = 'E2e-test-pass-123';
let passed = 0, failed = 0;
const step = async (name, fn) => { try { await fn(); passed++; console.log(`  ok    ${name}`); } catch (e) { failed++; console.log(`  FAIL  ${name}\n        ${String(e.message).split('\n')[0]}`); } };
const see = (page, text, ms = MS) => page.getByText(text, { exact: false }).first().waitFor({ timeout: ms });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });

try {
  const mk = async (role, name) => {
    const { data, error } = await admin.auth.admin.createUser({ email: `e2e-ts-${name.split(' ')[1].toLowerCase()}-${stamp}@example.com`, password: PW, email_confirm: true, user_metadata: { role, full_name: name } });
    if (error) throw error; ids.push(data.user.id); return data.user;
  };
  const S = await mk('student', 'Safety Student'), T = await mk('tutor', 'Safety Tutor'), A = await mk('student', 'Safety Admin');
  const area = (await sql`select id from app.areas where name_en = 'Mirpur 10'`)[0].id;
  for (const u of [S, T, A]) await sql`update app.profiles set area_id = ${area} where id = ${u.id}`;
  await sql`update app.profiles set is_admin = true where id = ${A.id}`;
  const [post] = await sql`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week, status) values (${S.id}, 'Safety test', ${area}, 'ssc', 3, 'closed') returning id`;
  const [app] = await sql`insert into app.applications (post_id, tutor_id, message, status) values (${post.id}, ${T.id}, 'hi', 'accepted') returning id`;
  const chat = `${BASE}/chat/${app.id}`;

  const login = async (u, viewport) => {
    const ctx = await browser.newContext(viewport ? { viewport } : {});
    const p = await ctx.newPage(); p.setDefaultTimeout(MS);
    p.on('dialog', (d) => d.accept());
    await p.goto(`${BASE}/login`); await p.fill('input[type=email]', u.email); await p.fill('input[type=password]', PW);
    await p.getByRole('button', { name: /^(log in|লগ ইন|initialize session)$/i }).click(); await p.waitForURL(/\/(student|tutor|profile|home|admin)/);
    return p;
  };
  const sp = await login(S), tp = await login(T), ap = await login(A);
  const safety = (p) => p.getByTestId('safety');

  console.log('\nReporting');
  await step('the student reports the tutor from the conversation', async () => {
    await sp.goto(chat); await safety(sp).locator('summary').click();
    await safety(sp).locator('select[name=reason]').selectOption('harassment');
    await safety(sp).locator('textarea[name=details]').fill('Keeps calling late at night');
    await safety(sp).getByRole('button', { name: 'Send report' }).click();
    await see(sp, 'An admin will look at your report');
  });
  await step('the admin is notified and sees the report with the details and the numbers', async () => {
    await ap.goto(`${BASE}/notifications`); await see(ap, 'New report: harassment');
    await ap.goto(`${BASE}/admin`); await ap.getByTestId('admin-stats').waitFor();
    const r = await ap.getByTestId('report').filter({ hasText: 'Safety Tutor' }).innerText();
    if (!/Harassment/.test(r) || !/Keeps calling late at night/.test(r) || !/Reported by Safety Student/.test(r)) throw new Error(r);
  });

  console.log('\nBlocking');
  await step('the student blocks the tutor: the chat closes for both', async () => {
    await sp.goto(chat); await safety(sp).locator('summary').click();
    await safety(sp).getByRole('button', { name: 'Block Safety Tutor' }).click();
    await see(sp, 'You blocked Safety Tutor');
    await tp.goto(chat); await see(tp, 'You cannot message this person');
    if (await tp.locator('textarea[name=body]').count()) throw new Error('tutor still has a message box');
  });
  await step('the profile lists blocked people; unblocking opens the chat again', async () => {
    await sp.goto(`${BASE}/profile`); await sp.getByTestId('blocked-list').getByText('Safety Tutor').waitFor();
    await sp.getByTestId('blocked-list').getByRole('button', { name: 'Unblock' }).click();
    await sp.getByTestId('blocked-list').waitFor({ state: 'detached' });
    await tp.reload(); await tp.locator('textarea[name=body]').waitFor();
  });

  console.log('\nSuspending');
  await step('a suspension needs a note', async () => {
    await ap.goto(`${BASE}/admin`);
    await ap.getByTestId('report').filter({ hasText: 'Safety Tutor' }).getByRole('button', { name: /^Suspend/ }).click();
    await see(ap, 'Write the reason for the suspension');
  });
  await step('the admin suspends the tutor from the report', async () => {
    const card = ap.getByTestId('report').filter({ hasText: 'Safety Tutor' });
    await card.locator('input[name=note]').fill('Repeated harassment reports');
    await card.getByRole('button', { name: /^Suspend/ }).click();
    await ap.getByTestId('suspended-list').getByText('Safety Tutor').waitFor();
  });
  await step('the tutor is sent to "your account is suspended" with the reason', async () => {
    await tp.goto(`${BASE}/tutor`); await tp.waitForURL(/\/suspended/);
    if (!/Repeated harassment reports/.test(await tp.getByTestId('suspended-reason').innerText())) throw new Error('no reason');
  });
  await step('...and disappears from the public tutor list and profile', async () => {
    const anon = await (await browser.newContext()).newPage();
    const r = await anon.goto(`${BASE}/tutors/${T.id}`); await anon.getByText(/isn.t here/i).waitFor();
    if (r.status() !== 404) throw new Error('status ' + r.status());
    await anon.goto(`${BASE}/tutors`); if (await anon.getByText('Safety Tutor').count()) throw new Error('still listed');
  });
  await step('lifting the suspension lets the tutor back in', async () => {
    await ap.getByTestId('suspended-list').getByRole('button', { name: 'Lift suspension' }).click();
    await ap.getByTestId('suspended-list').waitFor({ state: 'detached' });
    await tp.goto(`${BASE}/tutor`); await tp.waitForURL(/\/tutor$/);
  });

  console.log('\nHiding a review');
  await sql`insert into app.reviews (application_id, rating, comment) values (${app.id}, 1, 'Abusive words here')`;
  await step('the admin hides an abusive review: gone from the tutor\'s page', async () => {
    await ap.goto(`${BASE}/admin`);
    const row = ap.getByTestId('admin-reviews').locator('li').filter({ hasText: 'Abusive words here' });
    await row.getByRole('button', { name: 'Hide' }).click();
    await ap.getByTestId('admin-reviews').locator('li').filter({ hasText: 'Abusive words here' }).getByRole('button', { name: 'Show again' }).waitFor();
    const anon = await (await browser.newContext()).newPage(); await anon.goto(`${BASE}/tutors/${T.id}`);
    await anon.getByRole('heading', { name: /Safety Tutor/ }).waitFor();
    if (await anon.getByText('Abusive words here').count()) throw new Error('still shown');
  });

  console.log('\nDeleting an account');
  await step('deleting needs DELETE typed exactly', async () => {
    await sp.goto(`${BASE}/profile`); await sp.getByTestId('delete-account').locator('summary').click();
    await sp.locator('input[name=confirm]').fill('delete');
    await sp.getByRole('button', { name: 'Delete my account' }).click();
    await see(sp, 'Type DELETE');
  });
  await step('the student deletes their account and is signed out', async () => {
    await sp.locator('input[name=confirm]').fill('DELETE');
    await sp.getByRole('button', { name: 'Delete my account' }).click();
    await sp.waitForURL(/\/goodbye/); await sp.getByTestId('goodbye').waitFor();
  });
  await step('the personal data is wiped and the login is retired', async () => {
    const [p] = await sql`select full_name, phone, deleted_at from app.profiles where id = ${S.id}`;
    const [u] = await sql`select email, banned_until from auth.users where id = ${S.id}`;
    if (p.full_name !== 'Deleted user' || !p.deleted_at || !u.email.startsWith('deleted-') || !u.banned_until) throw new Error(JSON.stringify({ ...p, ...u }));
    const q = await (await browser.newContext()).newPage(); q.setDefaultTimeout(MS);
    await q.goto(`${BASE}/login`); await q.fill('input[type=email]', S.email); await q.fill('input[type=password]', PW);
    await q.getByRole('button', { name: /^(log in|লগ ইন|initialize session)$/i }).click();
    await q.waitForTimeout(3000);
    if (!q.url().includes('/login')) throw new Error('could still sign in: ' + q.url());
  });
  await step('the tutor still has the conversation, now with "Deleted user"', async () => {
    await tp.goto(chat); await see(tp, 'Deleted user');
  });

  console.log('\nTerms and privacy');
  await step('sign-up links to the Terms and Privacy pages, which load', async () => {
    const p = await (await browser.newContext()).newPage();
    await p.goto(`${BASE}/signup`);
    await p.getByRole('link', { name: 'Terms' }).first().click(); await p.waitForURL(/\/terms/); await see(p, 'Terms of use');
    await p.goto(`${BASE}/privacy`); await see(p, 'Who can see what');
  });
  await step('profile and admin pages fit a 390 px phone', async () => {
    const mp = await login(A, { width: 390, height: 844 });
    for (const path of ['/profile', '/admin']) {
      await mp.goto(BASE + path); await mp.waitForLoadState('networkidle');
      const over = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) throw new Error(`${path} is ${over}px too wide`);
    }
  });
} finally {
  await browser.close();
  for (const id of ids) await admin.auth.admin.deleteUser(id).catch(() => {});
  await sql.end();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
