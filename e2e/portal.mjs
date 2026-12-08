// End-to-end: student + tutor through the real app in a real browser.
// Creates 2 throwaway auth users, deletes them (and everything they made) at the end.
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { onInterrupt, removeStale } from './_cleanup.mjs';

const PROJECT = process.cwd(); // run from the project root
const BASE = process.env.E2E_BASE ?? 'http://localhost:3100';
const require = createRequire(PROJECT + '/package.json');
const { createClient } = require('@supabase/supabase-js');
const postgres = require('postgres');

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
await removeStale(admin, sql);
onInterrupt(async () => { for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {}); await sql.end({ timeout: 2 }); });

const stamp = Date.now();
const PASSWORD = 'E2e-test-pass-123';
const S = { email: `e2e-student-${stamp}@example.com`, name: 'E2E Student' };
const T = { email: `e2e-tutor-${stamp}@example.com`, name: 'E2E Tutor' };
const created = [];
let passed = 0;
let failed = 0;

async function step(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok    ${name}`);
  } catch (err) {
    failed++;
    console.log(`  FAIL  ${name}\n        ${String(err.message).split('\n')[0]}`);
    throw err;
  }
}

const shot = (page, name) => page.screenshot({ path: `e2e-shots/${name}.png`, fullPage: true });
async function expectUrl(page, re, label = '') {
  await page.waitForURL(re, { timeout: 15000 }).catch(() => {
    throw new Error(`expected URL ${re} ${label}, got ${page.url()}`);
  });
}
async function expectText(page, text) {
  await page.getByText(text, { exact: false }).first().waitFor({ timeout: 10000 }).catch(() => {
    throw new Error(`text not found: "${text}" at ${page.url()}`);
  });
}
async function expectNoText(page, text) {
  const n = await page.getByText(text, { exact: false }).count();
  if (n > 0) throw new Error(`unexpected text present: "${text}" at ${page.url()}`);
}

async function login(page, who) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type=email]', who.email);
  await page.fill('input[type=password]', PASSWORD);
  await page.getByRole('button', { name: /^(log in|লগ ইন|initialize session)$/i }).click();
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});

try {
  console.log('\nSetup: two real accounts (signup trigger creates their profiles)');
  for (const [who, role] of [[S, 'student'], [T, 'tutor']]) {
    const { data, error } = await admin.auth.admin.createUser({
      email: who.email, password: PASSWORD, email_confirm: true,
      user_metadata: { role, full_name: who.name },
    });
    if (error) throw error;
    who.id = data.user.id;
    created.push(who.id);
  }
  await step('trigger made profiles with the right roles and names', async () => {
    const r = await sql`select id, role, full_name from app.profiles where id in ${sql([S.id, T.id])} order by role`;
    if (r.length !== 2 || r[0].role !== 'student' || r[1].role !== 'tutor' || r[0].full_name !== S.name || r[1].full_name !== T.name)
      throw new Error(JSON.stringify(r));
  });

  const tctx = await browser.newContext();
  const sctx = await browser.newContext();
  const tp = await tctx.newPage();
  const sp = await sctx.newPage();
  for (const p of [tp, sp]) p.setDefaultTimeout(15000);

  console.log('\nAccess control (signed out)');
  const anon = await (await browser.newContext()).newPage();
  await step('landing page loads', async () => { await anon.goto(BASE); await expectText(anon, 'Find a home tutor'); await shot(anon, '01-landing'); });
    
  await step('landing page has no fake "Sarah Jenkins" tutor', async () => { await expectNoText(anon, 'Sarah Jenkins'); });
  await step('/student sends a visitor to log in', async () => { await anon.goto(`${BASE}/student`); await expectUrl(anon, /\/login\?next=%2Fstudent/); });
  await step('public tutor list works without login', async () => { await anon.goto(`${BASE}/tutors`); await expectText(anon, 'Find a tutor'); });

  console.log('\nTutor: first login and profile');
  await step('tutor logs in and is asked to finish the profile', async () => {
    await login(tp, T);
    await expectUrl(tp, /\/profile\?welcome=1/);
    await expectText(tp, 'Finish your profile');
    await shot(tp, '02-tutor-profile');
  });
  await step('tutor cannot enter the student portal', async () => {
    await tp.goto(`${BASE}/student`);
    await expectUrl(tp, /\/profile\?welcome=1/); // /student -> /home -> profile (incomplete)
  });
  await step('invalid phone is rejected with a clear message', async () => {
    await tp.goto(`${BASE}/profile?welcome=1`);
    await tp.selectOption('select[name=areaId]', { label: 'Mirpur 10' });
    await tp.fill('input[name=phone]', '12345');
    await tp.getByRole('button', { name: /save profile/i }).click();
    await expectText(tp, 'Enter a phone number like');
  });
  await step('tutor saves a complete profile', async () => {
    await tp.fill('input[name=phone]', '01800000099');
    await tp.selectOption('select[name=gender]', 'male');
    await tp.fill('input[name=institution]', 'BUET');
    await tp.fill('textarea[name=bio]', 'Patient maths teacher.');
    await tp.fill('input[name=experienceYears]', '3');
    await tp.fill('input[name=rateMin]', '3000');
    await tp.fill('input[name=rateMax]', '5000');
    await tp.getByLabel('Mathematics', { exact: true }).check();
    await tp.getByLabel('Physics', { exact: true }).check();
    await tp.getByRole('button', { name: /save profile/i }).click();
    await expectUrl(tp, /\/tutor$/);
  });
  await step('empty feed says there are no requests yet', async () => { await expectText(tp, 'No new requests right now'); });

  console.log('\nStudent: profile and posting a request');
  await step('student logs in and finishes the profile', async () => {
    await login(sp, S);
    await expectUrl(sp, /\/profile\?welcome=1/);
    await sp.selectOption('select[name=areaId]', { label: 'Mirpur 10' });
    await sp.fill('input[name=phone]', '01700000099');
    await sp.selectOption('select[name=classLevel]', 'ssc');
    await sp.getByRole('button', { name: /save profile/i }).click();
    await expectUrl(sp, /\/student$/);
    await expectText(sp, 'No requests yet');
  });
  await step('request without a subject is rejected', async () => {
    await sp.goto(`${BASE}/student/posts/new`);
    await sp.fill('input[name=title]', 'Maths tutor for SSC');
    await sp.selectOption('select[name=classLevel]', 'ssc');
    await sp.selectOption('select[name=areaId]', { label: 'Mirpur 10' });
    await sp.getByRole('button', { name: /post request/i }).click();
    await expectText(sp, 'Choose at least one subject');
    await shot(sp, '04-newpost-error');
  });
  let postUrl;
  await step('student posts a valid request', async () => {
    await sp.goto(`${BASE}/student/posts/new`);
    await sp.fill('input[name=title]', 'Maths tutor for SSC');
    await sp.selectOption('select[name=classLevel]', 'ssc');
    await sp.selectOption('select[name=areaId]', { label: 'Mirpur 10' });
    await sp.getByLabel('Mathematics', { exact: true }).check();
    await sp.fill('input[name=budgetMin]', '3000');
    await sp.fill('input[name=budgetMax]', '4500');
    await sp.getByRole('button', { name: /post request/i }).click();
    await expectUrl(sp, /\/student\/posts\/[0-9a-f-]{36}/);
    postUrl = sp.url();
    await expectText(sp, 'No one has applied yet');
    await shot(sp, '03-student-post-empty');
  });
  await step('budget minimum above maximum is rejected', async () => {
    await sp.goto(`${BASE}/student/posts/new`);
    await sp.fill('input[name=title]', 'Bad budget');
    await sp.selectOption('select[name=classLevel]', 'ssc');
    await sp.selectOption('select[name=areaId]', { label: 'Mirpur 10' });
    await sp.getByLabel('Physics', { exact: true }).check();
    await sp.fill('input[name=budgetMin]', '9000');
    await sp.fill('input[name=budgetMax]', '1000');
    await sp.getByRole('button', { name: /post request/i }).click();
    await expectText(sp, 'Minimum budget cannot be higher');
  });

  console.log('\nTutor: sees it, applies');
  await step('request appears in the tutor feed, with no student identity', async () => {
    await tp.goto(`${BASE}/tutor`);
    await expectText(tp, 'Maths tutor for SSC');
    await expectNoText(tp, S.name);
    await expectNoText(tp, '01700000099');
    await shot(tp, '05-tutor-feed');
  });
  let applicationUrl;
  await step('tutor applies with a message', async () => {
    await tp.getByRole('link', { name: /view & apply/i }).first().click();
    await expectUrl(tp, /\/tutor\/posts\//);
    await tp.fill('textarea[name=message]', 'Hello, I can teach SSC maths in Mirpur.');
    await tp.getByRole('button', { name: /apply for this request/i }).click();
    await expectUrl(tp, /\/chat\/[0-9a-f-]{36}/);
    applicationUrl = tp.url();
    await expectText(tp, 'Phone numbers are shared only after the student accepts');
    await expectNoText(tp, '01700000099');
  });
  await step('applied request leaves the tutor feed', async () => {
    await tp.goto(`${BASE}/tutor`);
    await expectNoText(tp, 'Maths tutor for SSC');
  });

  console.log('\nStudent: reviews applicants, chats, accepts');
  await step('student sees the application and the tutor, but not the phone yet', async () => {
    await sp.goto(postUrl);
    await expectText(sp, E2E_TUTOR_NAME());
    await expectText(sp, 'Hello, I can teach SSC maths in Mirpur.');
    await expectNoText(sp, '01800000099');
    await shot(sp, '06-student-post-applicant');
  });
  await step('student replies in the chat', async () => {
    await sp.getByRole('link', { name: /message/i }).first().click();
    await expectUrl(sp, /\/chat\//);
    await sp.fill('textarea[name=body]', 'Great, when can you start?');
    await sp.locator('form:has(textarea[name=body]) button[type=submit]').click();
    // Must appear right away — NOT after the 6-second auto-refresh.
    const t0 = Date.now();
    await sp.getByText('Great, when can you start?').first().waitFor({ timeout: 5000 });
    console.log(`        (message appeared after ${Date.now() - t0} ms)`);
    if (await sp.locator('textarea[name=body]').inputValue() !== '') throw new Error('message box was not cleared');
    if (await sp.getByRole('button', { name: /please wait/i }).count()) throw new Error('send button stuck on "Please wait…"');
  });
  await step('tutor sees the reply', async () => {
    await tp.goto(applicationUrl);
    await expectText(tp, 'Great, when can you start?');
  });
  await step('student accepts the tutor (confirm dialog)', async () => {
    await sp.goto(postUrl);
    sp.once('dialog', (d) => d.accept());
    await sp.getByRole('button', { name: /accept tutor/i }).click();
    await expectUrl(sp, /\/chat\//);
    await expectText(sp, '01800000099'); // tutor phone now unlocked
    await shot(sp, '07-chat-accepted-student');
  });
  await step('request is now closed', async () => {
    await sp.goto(postUrl);
    await expectText(sp, 'Closed');
  });

  console.log('\nAfter acceptance');
  await step('tutor now sees the student name and phone', async () => {
    await tp.goto(applicationUrl);
    await expectText(tp, S.name);
    await expectText(tp, '01700000099');
  });
  await step('tutor cannot review', async () => {
    await expectNoText(tp, 'How was');
  });
  await step('student leaves a 5-star review', async () => {
    await sp.goto(applicationUrl.replace(BASE, BASE));
    await sp.selectOption('select[name=rating]', '5');
    await sp.fill('textarea[name=comment]', 'Excellent teacher.');
    sp.once('dialog', (d) => d.accept());
    await sp.getByRole('button', { name: /submit review/i }).click();
    // Must appear right away — NOT after the 6-second auto-refresh.
    const t1 = Date.now();
    try {
      await sp.getByText('Excellent teacher.').first().waitFor({ timeout: 5000 });
    } catch (e) {
      const appId = sp.url().split('/chat/')[1]?.slice(0, 36);
      const alerts = await sp.locator('[role=alert]').allInnerTexts();
      const [rv] = await sql`select count(*)::int n from app.reviews where application_id = ${appId}`;
      const [st] = await sql`select status from app.applications where id = ${appId}`;
      console.log('        DIAG url:', sp.url());
      console.log('        DIAG alerts on page:', JSON.stringify(alerts));
      console.log('        DIAG reviews saved in database:', rv.n, '| application status:', st?.status);
      console.log('        DIAG review form still visible:', await sp.getByRole('button', { name: /submit review/i }).count() > 0);
      await shot(sp, 'review-fail');
      throw e;
    }
    console.log(`        (review appeared after ${Date.now() - t1} ms)`);
    await expectNoText(sp, 'How was');
  });
  await step('public tutor page shows the rating and review (signed out)', async () => {
    await anon.goto(`${BASE}/tutors/${T.id}`);
    await expectText(anon, 'Excellent teacher.');
    await expectText(anon, '5.0');
    await expectNoText(anon, '01800000099');
    await shot(anon, '08-tutor-public');
  });
  await step('tutor appears in the public directory', async () => {
    await anon.goto(`${BASE}/tutors`);
    await expectText(anon, T.name);
    await shot(anon, '09-tutors');
  });

  console.log('\nSession');
  await step('sign out returns to login and /student is protected again', async () => {
    await sp.goto(`${BASE}/student`);
    await sp.getByRole('button', { name: /sign out/i }).click();
    await expectUrl(sp, /\/login/);
    await sp.goto(`${BASE}/student`);
    await expectUrl(sp, /\/login\?next=%2Fstudent/);
  });
} catch {
  // failure already reported by step()
} finally {
  await browser.close();
  // Remove everything the test created: deleting the auth user cascades to
  // the profile and from there to posts, applications, messages, reviews.
  for (const id of created) await admin.auth.admin.deleteUser(id);
  const [left] = await sql`select (select count(*)::int from app.profiles where id in ${sql(created.length ? created : ['00000000-0000-0000-0000-000000000000'])}) as profiles,
                                  (select count(*)::int from app.tuition_posts) as posts, (select count(*)::int from app.messages) as messages`;
  console.log(`\ncleanup: leftover profiles=${left.profiles} posts=${left.posts} messages=${left.messages}`);
  await sql.end();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

function E2E_TUTOR_NAME() { return T.name; }
