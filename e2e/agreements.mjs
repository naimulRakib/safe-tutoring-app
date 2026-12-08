// Tuition agreement, end to end in a real browser: propose -> counter-offer ->
// accept -> classes appear on the calendar -> end with a reason.
//   node --env-file=.env.local e2e/agreements.mjs        (E2E_BASE defaults to http://localhost:3100)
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
    const { data, error } = await admin.auth.admin.createUser({ email: `e2e-ag-${role}-${stamp}@example.com`, password: PW, email_confirm: true, user_metadata: { role, full_name: name } });
    if (error) throw error; ids.push(data.user.id); return data.user;
  };
  const S = await mk('student', 'Agreement Student'), T = await mk('tutor', 'Agreement Tutor');
  const area = (await sql`select id from app.areas where name_en = 'Mirpur 10'`)[0].id;
  for (const u of [S, T]) await sql`update app.profiles set area_id = ${area} where id = ${u.id}`;
  const [post] = await sql`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week, status) values (${S.id}, 'Agreement test', ${area}, 'ssc', 3, 'closed') returning id`;
  const [app] = await sql`insert into app.applications (post_id, tutor_id, message, status) values (${post.id}, ${T.id}, 'hi', 'accepted') returning id`;

  const login = async (u, viewport) => {
    const ctx = await browser.newContext(viewport ? { viewport } : {});
    const p = await ctx.newPage(); p.setDefaultTimeout(MS);
    p.on('dialog', (d) => d.accept());   // the "Are you sure?" confirmations
    await p.goto(`${BASE}/login`); await p.fill('input[type=email]', u.email); await p.fill('input[type=password]', PW);
    await p.getByRole('button', { name: /^(log in|লগ ইন|initialize session)$/i }).click(); await p.waitForURL(/\/(student|tutor|profile|home)/);
    return p;
  };
  const tp = await login(T), sp = await login(S);
  const chat = `${BASE}/chat/${app.id}`;
  const card = (p) => p.getByTestId('agreement');
  const status = async (p, s) => { await p.locator(`[data-testid=agreement][data-status="${s}"]`).waitFor(); };

  console.log('\nProposing terms');
  await step('the tutor sees "Agree the terms" in the conversation', async () => { await tp.goto(chat); await status(tp, 'none'); });
  await step('sending without choosing a day is refused, and what was typed stays', async () => {
    await card(tp).locator('input[name=fee]').fill('6000');
    await card(tp).getByRole('button', { name: 'Send terms' }).click();
    await see(tp, 'at least one day');
    if (await card(tp).locator('input[name=fee]').inputValue() !== '6000') throw new Error('fee was cleared');
  });
  await step('the tutor proposes Tk 6,000, Sat/Mon/Wed at 5 pm', async () => {
    for (const d of ['Sat', 'Mon', 'Wed']) await card(tp).getByText(d, { exact: true }).click();
    await card(tp).locator('input[name=time]').fill('17:00');
    await card(tp).getByRole('button', { name: 'Send terms' }).click();
    await status(tp, 'proposed-by-me'); await see(tp, 'Waiting for Agreement Student to accept');
  });

  console.log('\nCounter-offer');
  await step('the student sees the proposal with the fee and days', async () => {
    await sp.goto(chat); await status(sp, 'proposed-to-me');
    const t = await sp.getByTestId('agreement-terms').innerText();
    if (!/Tk 6,000/.test(t) || !/Sat, Mon, Wed/.test(t)) throw new Error(t);
  });
  await step('the student suggests Tk 5,500 instead (the form starts from the tutor\'s terms)', async () => {
    await card(sp).getByText('Suggest different terms').click();
    const fee = card(sp).locator('input[name=fee]');
    if (await fee.inputValue() !== '6000') throw new Error('not pre-filled');
    await fee.fill('5500');
    await card(sp).getByRole('button', { name: 'Send my terms instead' }).click();
    await status(sp, 'proposed-by-me');
  });
  await step('only one proposal is waiting (the first was replaced)', async () => {
    const r = await sql`select status, monthly_fee from app.agreements where application_id = ${app.id} order by created_at`;
    if (r.map((x) => `${x.status}:${x.monthly_fee}`).join() !== 'withdrawn:6000,proposed:5500') throw new Error(JSON.stringify(r));
  });

  console.log('\nAccepting');
  await step('the tutor accepts the new terms', async () => {
    await tp.reload(); await status(tp, 'proposed-to-me'); await see(tp, 'Tk 5,500');
    await card(tp).getByRole('button', { name: 'Accept terms' }).click();
    await status(tp, 'active');
  });
  let n = 0;
  await step('the weekly classes are on the calendar: Sat/Mon/Wed 5 pm Dhaka, 4 weeks ahead', async () => {
    const r = await sql`select extract(dow from scheduled_at at time zone 'Asia/Dhaka')::int dow, to_char(scheduled_at at time zone 'Asia/Dhaka', 'HH24:MI') t
                        from app.class_sessions where application_id = ${app.id} and status = 'scheduled'`;
    n = r.length;
    if (n < 10 || n > 12 || r.some((x) => ![6, 1, 3].includes(x.dow) || x.t !== '17:00')) throw new Error(JSON.stringify(r));
  });
  await step('both see the agreement as active; the chat shows the next classes and a link to all', async () => {
    await sp.reload(); await status(sp, 'active');
    if (await sp.getByTestId('class-card').count() !== 4) throw new Error('cards: ' + await sp.getByTestId('class-card').count());
    await see(sp, `See all ${n} classes`);
  });
  await step('"My classes" lists the tuition with this month\'s count', async () => {
    await sp.goto(`${BASE}/classes`); await sp.getByTestId('tuitions').waitFor();
    const t = await sp.getByTestId('tuitions').innerText();
    if (!/Agreement Tutor/.test(t) || !/Tk 5,500\/month/.test(t) || !/0 of \d+ classes held this month/.test(t)) throw new Error(t);
  });

  console.log('\nEnding');
  await step('the student ends it with a reason', async () => {
    await sp.goto(chat); await status(sp, 'active');
    await card(sp).getByText('End this agreement').click();
    await card(sp).locator('input[name=reason]').fill('Exams are over');
    await card(sp).getByRole('button', { name: 'End agreement' }).click();
    await status(sp, 'none'); await see(sp, 'ended by you: “Exams are over”');
  });
  await step('...its future classes are cancelled', async () => {
    const [r] = await sql`select count(*)::int n from app.class_sessions where application_id = ${app.id} and status <> 'cancelled'`;
    if (r.n !== 0) throw new Error(`${r.n} still scheduled`);
  });
  await step('the tutor sees who ended it and why, and can propose again', async () => {
    await tp.reload(); await status(tp, 'none'); await see(tp, 'ended by Agreement Student: “Exams are over”');
  });

  console.log('\nPhone screen');
  await step('the agreement form fits a 390 px phone (no sideways scroll)', async () => {
    const mp = await login(T, { width: 390, height: 844 });
    await mp.goto(chat); await status(mp, 'none');
    const over = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) throw new Error(`page is ${over}px too wide`);
  });
} finally {
  await browser.close();
  for (const id of ids) await admin.auth.admin.deleteUser(id).catch(() => {});
  await sql.end();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
