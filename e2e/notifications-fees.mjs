// Notifications (bell + page) and the monthly fee record, in a real browser.
//   node --env-file=.env.local e2e/notifications-fees.mjs     (E2E_BASE defaults to http://localhost:3100)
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
    const { data, error } = await admin.auth.admin.createUser({ email: `e2e-nf-${role}-${stamp}@example.com`, password: PW, email_confirm: true, user_metadata: { role, full_name: name } });
    if (error) throw error; ids.push(data.user.id); return data.user;
  };
  const S = await mk('student', 'Notice Student'), T = await mk('tutor', 'Notice Tutor');
  const area = (await sql`select id from app.areas where name_en = 'Mirpur 10'`)[0].id;
  for (const u of [S, T]) await sql`update app.profiles set area_id = ${area} where id = ${u.id}`;
  const [post] = await sql`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week) values (${S.id}, 'Notices test', ${area}, 'ssc', 3) returning id`;
  // The tutor applies (a database trigger, not the page, writes the notification).
  const [app] = await sql`insert into app.applications (post_id, tutor_id, message) values (${post.id}, ${T.id}, 'I can teach maths') returning id`;
  const chat = `${BASE}/chat/${app.id}`;

  const login = async (u, viewport) => {
    const ctx = await browser.newContext(viewport ? { viewport } : {});
    const p = await ctx.newPage(); p.setDefaultTimeout(MS);
    p.on('dialog', (d) => d.accept());
    await p.goto(`${BASE}/login`); await p.fill('input[type=email]', u.email); await p.fill('input[type=password]', PW);
    await p.getByRole('button', { name: /^(log in|লগ ইন|initialize session)$/i }).click(); await p.waitForURL(/\/(student|tutor|profile|home)/);
    return p;
  };
  const bell = async (p) => (await p.getByTestId('bell-count').count()) ? Number(await p.getByTestId('bell-count').innerText()) : 0;
  const sp = await login(S), tp = await login(T);
  const send = async (p, text) => {
    await p.fill('textarea[name=body]', text); await p.locator('form:has(textarea[name=body]) button[type=submit]').click();
    await see(p, text);
  };

  console.log('\nNotifications');
  await step('the student\'s bell shows the new application', async () => { await sp.goto(`${BASE}/student`); if (await bell(sp) !== 1) throw new Error('bell ' + await bell(sp)); });
  await step('a message from the tutor adds one', async () => {
    await tp.goto(chat); await send(tp, 'Hello, when shall we start?');
    await sp.reload(); if (await bell(sp) !== 2) throw new Error('bell ' + await bell(sp));
  });
  await step('more messages do not pile up: one unread notice per conversation', async () => {
    await send(tp, 'I live nearby.'); await send(tp, 'Maths and physics both fine.');
    const [r] = await sql`select count(*)::int n, max(body) body from app.notifications where user_id = ${S.id} and kind = 'message' and read_at is null`;
    if (r.n !== 1 || r.body !== 'Maths and physics both fine.') throw new Error(JSON.stringify(r));
  });
  await step('the notifications page lists them as new, links to the conversation, then marks them read', async () => {
    await sp.getByTestId('bell').click(); await sp.waitForURL(/\/notifications/);
    const t = await sp.getByTestId('notifications').innerText();
    if (!/Notice Tutor applied to your request/.test(t) || !/New message from Notice Tutor/.test(t)) throw new Error(t);
    if (await sp.locator('[data-new=true]').count() !== 2) throw new Error('new: ' + await sp.locator('[data-new=true]').count());
    if (await sp.locator(`[data-testid=notifications] a[href="/chat/${app.id}"]`).count() !== 2) throw new Error('links');
    await sp.reload();
    if (await bell(sp) !== 0 || await sp.locator('[data-new=true]').count() !== 0) throw new Error('still unread');
  });
  await step('opening the conversation marks its new message notice read', async () => {
    await send(tp, 'Are you there?');
    await sp.goto(`${BASE}/student`); if (await bell(sp) !== 1) throw new Error('bell before ' + await bell(sp));
    await sp.goto(chat); await sp.goto(`${BASE}/student`);
    if (await bell(sp) !== 0) throw new Error('bell after ' + await bell(sp));
  });
  await step('accepting the tutor notifies the tutor', async () => {
    await sp.goto(chat); await sp.getByRole('button', { name: 'Accept tutor' }).click();
    await sp.locator('[data-testid=agreement]').waitFor();
    await tp.goto(`${BASE}/notifications`); await see(tp, 'Notice Student accepted');
  });

  console.log('\nAgreed terms -> monthly fee record');
  const card = (p) => p.getByTestId('agreement');
  await step('the student proposes Tk 5,000 and the tutor accepts', async () => {
    await sp.goto(chat);
    await card(sp).locator('input[name=fee]').fill('5000');
    await card(sp).getByText('Sun', { exact: true }).click();
    await card(sp).getByRole('button', { name: 'Send terms' }).click();
    await sp.locator('[data-testid=agreement][data-status="proposed-by-me"]').waitFor();
    await tp.goto(`${BASE}/notifications`); await see(tp, 'Notice Student proposed tuition terms');
    await tp.goto(chat); await card(tp).getByRole('button', { name: 'Accept terms' }).click();
    await tp.locator('[data-testid=agreement][data-status=active]').waitFor();
  });
  const month = (p) => p.locator('[data-testid=fee-month]').first();
  await step('this month is listed as "not paid yet" for both', async () => {
    await tp.getByTestId('fee-ledger').waitFor();
    await sp.goto(chat); await sp.getByTestId('fee-ledger').waitFor();
    if (await month(sp).getAttribute('data-status') !== 'due') throw new Error(await month(sp).getAttribute('data-status'));
  });
  await step('the student marks it paid (Tk 5,000 by bKash): it waits for the tutor', async () => {
    await month(sp).getByRole('button', { name: 'I have paid' }).click();
    await sp.locator('[data-testid=fee-month][data-status=paid]').waitFor();
    await see(sp, 'waiting for the tutor');
  });
  await step('the tutor is notified and answers "not received"; the student sees it', async () => {
    await tp.goto(`${BASE}/notifications`); await see(tp, 'Notice Student marked a fee as paid');
    await tp.goto(chat); await month(tp).getByRole('button', { name: 'Not received' }).click();
    await tp.locator('[data-testid=fee-month][data-status=disputed]').waitFor();
    await sp.reload(); await see(sp, 'Tutor says Tk 5,000 was not received');
  });
  await step('the student marks it again (cash), the tutor confirms: settled', async () => {
    await month(sp).locator('select[name=method]').selectOption('cash');
    await month(sp).getByRole('button', { name: 'Mark paid again' }).click();
    await sp.locator('[data-testid=fee-month][data-status=paid]').waitFor();
    await tp.reload(); await month(tp).getByRole('button', { name: 'Received', exact: true }).click();
    await tp.locator('[data-testid=fee-month][data-status=confirmed]').waitFor();
    await sp.reload(); await see(sp, 'Received Tk 5,000 (Cash) ✓');
    if (await month(sp).getByRole('button').count() !== 0) throw new Error('a settled month still has buttons');
  });
  await step('the student was told it was confirmed', async () => {
    await sp.goto(`${BASE}/notifications`); await see(sp, 'Notice Tutor confirmed your payment');
  });

  console.log('\nInstallable app + phone screen');
  await step('the app manifest and its icons load', async () => {
    const r = await fetch(`${BASE}/manifest.webmanifest`); const m = await r.json();
    if (r.status !== 200 || m.short_name !== 'ScholarGrid' || m.display !== 'standalone') throw new Error(JSON.stringify(m));
    for (const i of m.icons) { const x = await fetch(BASE + i.src); if (x.status !== 200 || !/image\/png/.test(x.headers.get('content-type'))) throw new Error(i.src); }
  });
  await step('notifications and the fee record fit a 390 px phone', async () => {
    const mp = await login(S, { width: 390, height: 844 });
    for (const path of ['/notifications', `/chat/${app.id}`]) {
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
