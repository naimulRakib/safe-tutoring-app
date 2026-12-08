// Verification + admin, classes + attendance, and SOS, in a real browser with a simulated GPS position.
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
const stamp = Date.now(), PW = 'E2e-test-pass-123', ids = [], uploaded = [];
let passed = 0, failed = 0;
const MS = Number(process.env.E2E_MS ?? 20000);
const step = async (name, fn) => { try { await fn(); passed++; console.log(`  ok    ${name}`); } catch (e) { failed++; console.log(`  FAIL  ${name}\n        ${String(e.message).split('\n')[0]}`); } };
const see = (page, text, ms = MS) => page.getByText(text, { exact: false }).first().waitFor({ timeout: ms });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

// Bangladesh time, as the datetime-local box expects it
const dhaka = (offsetMin) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(Date.now() + offsetMin * 60000)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
};

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
try {
  const mk = async (role, name) => { const { data, error } = await admin.auth.admin.createUser({ email: `e2e-ph-${name}-${stamp}@example.com`, password: PW, email_confirm: true, user_metadata: { role, full_name: `Ph ${name}` } }); if (error) throw error; ids.push(data.user.id); return { ...data.user, name: `Ph ${name}` }; };
  const S = await mk('student', 'Student'), T = await mk('tutor', 'Tutor'), A = await mk('student', 'Admin');
  const area = (await sql`select id from app.areas where name_en = 'Mirpur 10'`)[0].id;
  const math = (await sql`select id from app.subjects where name_en = 'Mathematics'`)[0].id;
  await sql`update app.profiles set area_id = ${area}, phone = '01700000066' where id = ${S.id}`;
  await sql`update app.profiles set area_id = ${area}, phone = '01800000066', gender = 'male' where id = ${T.id}`;
  await sql`update app.profiles set area_id = ${area}, phone = '01900000066', is_admin = true where id = ${A.id}`;
  await sql`update app.tutor_details set institution = 'BUET', rate_min = 3000, rate_max = 5000 where profile_id = ${T.id}`;
  await sql`insert into app.tutor_subjects values (${T.id}, ${math})`;
  const [post] = await sql`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week, status) values (${S.id}, 'Phases test', ${area}, 'ssc', 3, 'closed') returning id`;
  const [app] = await sql`insert into app.applications (post_id, tutor_id, message, status) values (${post.id}, ${T.id}, 'hi', 'accepted') returning id`;

  const login = async (u, geo = { latitude: 23.81, longitude: 90.372 }) => {
    const ctx = await browser.newContext({ permissions: ['geolocation'], geolocation: geo });
    const p = await ctx.newPage(); p.setDefaultTimeout(MS);
    await p.goto(`${BASE}/login`); await p.fill('input[type=email]', u.email); await p.fill('input[type=password]', PW);
    await p.getByRole('button', { name: /^(log in|লগ ইন|initialize session)$/i }).click(); await p.waitForURL(/\/(student|tutor|profile|home|admin)/);
    return { p, ctx };
  };
  const { p: tp } = await login(T), { p: sp, ctx: sctx } = await login(S), { p: ap } = await login(A);

  console.log('\nVerification');
  await step('a tutor sees the "Get verified" form', async () => { await tp.goto(`${BASE}/profile`); await tp.getByTestId('verification-form').waitFor(); });
  await step('a file that only pretends to be a photo is refused', async () => {
    await tp.locator('input[name=document]').setInputFiles({ name: 'fake.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is not an image at all') });
    await tp.getByRole('button', { name: /send for verification/i }).click(); await see(tp, 'does not look like a real photo');
  });
  await step('a real photo is accepted and the card says "Waiting for review"', async () => {
    await tp.locator('input[name=document]').setInputFiles({ name: 'id.png', mimeType: 'image/png', buffer: PNG });
    await tp.getByRole('button', { name: /send for verification/i }).click(); await tp.getByTestId('verification-pending').waitFor();
    const [r] = await sql`select status, document_path from app.verification_requests where tutor_id = ${T.id}`;
    if (r.status !== 'pending' || !r.document_path.startsWith(T.id + '/')) throw new Error(JSON.stringify(r));
    uploaded.push(r.document_path);
  });
  await step('the file is stored in the private bucket, inside the tutor\'s own folder', async () => {
    const [o] = await sql`select count(*)::int n from storage.objects where bucket_id = 'verification' and name = ${uploaded[0]}`;
    if (o.n !== 1) throw new Error('file not found in storage');
  });
  await step('the document is NOT reachable by the public (no login, no signature)', async () => {
    for (const path of [`/storage/v1/object/public/verification/${uploaded[0]}`, `/storage/v1/object/verification/${uploaded[0]}`]) {
      const r = await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL + path, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY } });
      if (r.status === 200) throw new Error(`${path} returned 200`);
    }
  });
  await step('a student cannot open the admin area', async () => { await sp.goto(`${BASE}/admin`); await sp.waitForURL(/\/(home|student)/); });
  await step('a tutor cannot open the admin area', async () => { await tp.goto(`${BASE}/admin`); await tp.waitForURL(/\/(home|tutor)/); });
  await step('the admin sees the request with a working document link', async () => {
    await ap.goto(`${BASE}/admin`); await ap.getByTestId('verification-queue').waitFor(); await see(ap, 'Ph Tutor');
    const href = await ap.getByRole('link', { name: /open document/i }).first().getAttribute('href');
    const r = await ap.request.get(href);
    if (r.status() !== 200 || !(r.headers()['content-type'] ?? '').includes('image/png')) throw new Error(`document link gave ${r.status()} ${r.headers()['content-type']}`);
  });
  await step('rejecting needs a reason', async () => {
    await ap.getByRole('button', { name: 'Reject' }).first().click(); await see(ap, 'Please write a short reason');
  });
  await step('the admin approves; the tutor is now verified everywhere', async () => {
    await ap.getByRole('button', { name: 'Approve' }).first().click(); await see(ap, 'Nothing waiting');
    const [r] = await sql`select is_verified from app.tutor_details where profile_id = ${T.id}`; if (!r.is_verified) throw new Error('not verified');
    await tp.goto(`${BASE}/profile`); await see(tp, 'You are verified');
    const anon = await (await browser.newContext()).newPage(); await anon.goto(`${BASE}/tutors/${T.id}`); await anon.getByLabel('Verified').first().waitFor();
  });

  console.log('\nClasses and attendance');
  await step('the student sees the schedule form once the tutor is accepted', async () => {
    await sp.goto(`${BASE}/chat/${app.id}`); await see(sp, 'Schedule a class');
  });
  await step('the date picker itself refuses a time in the past (the database refuses it too)', async () => {
    await sp.fill('input[name=when]', dhaka(-300));
    const tooEarly = await sp.locator('input[name=when]').evaluate((el) => el.validity.rangeUnderflow);
    if (!tooEarly) throw new Error('a past time was accepted by the form');
  });
  await step('the student schedules a class starting in 10 minutes', async () => {
    await sp.fill('input[name=when]', dhaka(10)); await sp.getByRole('button', { name: 'Schedule' }).click();
    await sp.getByTestId('class-card').first().waitFor(); await see(sp, 'Scheduled');
  });
  await step('a second class overlapping it is refused (the tutor cannot be double-booked)', async () => {
    await sp.fill('input[name=when]', dhaka(30)); await sp.getByRole('button', { name: 'Schedule' }).click(); await see(sp, 'already has a class at that time');
  });
  await step('the tutor sees the class and is told to wait for the student\'s code', async () => {
    await tp.goto(`${BASE}/chat/${app.id}`); await see(tp, 'the student starts the class and shows you a 4-digit code');
  });
  let code = '';
  await step('the student starts the class and is shown a 4-digit code', async () => {
    await sp.getByRole('button', { name: /start class/i }).click(); await sp.getByTestId('form-info').waitFor();
    code = ((await sp.getByTestId('form-info').innerText()).match(/\d{4}/) ?? [])[0];
    if (!code) throw new Error('no code shown');
  });
  await step('only a hash is stored in the database, never the code', async () => {
    const [r] = await sql`select code_hash, code_hash = encode(extensions.digest(${code} || id::text, 'sha256'), 'hex') as salted
                          from app.class_sessions where application_id = ${app.id} and status = 'in_progress'`;
    if (!r?.salted || r.code_hash === code) throw new Error('bad hash: ' + r?.code_hash);
  });
  await step('the tutor types a WRONG code: refused, and the tries left are shown', async () => {
    await tp.reload(); const wrong = code === '1234' ? '4321' : '1234';
    await tp.fill('input[name=code]', wrong); await tp.getByRole('button', { name: 'Check in' }).click(); await see(tp, '4 tries left');
  });
  await step('the tutor types the right code and is checked in', async () => {
    await tp.fill('input[name=code]', code); await tp.getByRole('button', { name: 'Check in' }).click(); await see(tp, 'checked in', MS);
    const [r] = await sql`select checked_in_at, code_attempts from app.class_sessions where application_id = ${app.id} and status = 'in_progress'`;
    if (!r.checked_in_at || r.code_attempts !== 1) throw new Error(JSON.stringify(r));
  });
  await step('the student confirms the class is finished; it shows as completed', async () => {
    await sp.reload(); await sp.getByRole('button', { name: /class is finished/i }).click(); await sp.locator('[data-status=completed]').first().waitFor();
  });
  await step('the tutor\'s public profile now shows a class taught', async () => {
    const anon = await (await browser.newContext()).newPage(); anon.setDefaultTimeout(MS); await anon.goto(`${BASE}/tutors/${T.id}`); await see(anon, '1 class taught');
  });
  await step('the Classes page lists it', async () => { await sp.goto(`${BASE}/classes`); await see(sp, '1 class held so far'); await sp.locator('[data-status=completed]').first().waitFor(); });

  console.log('\nSOS');
  await step('the student saves an emergency contact on their profile', async () => {
    await sp.goto(`${BASE}/profile`); await sp.fill('input[name=contactName]', 'Rahima Begum'); await sp.fill('input[name=contactPhone]', '01711223344');
    await sp.getByRole('button', { name: /save emergency contact/i }).click(); await see(sp, 'Emergency contact saved');
  });
  await step('the SOS button asks for confirmation and mentions 999', async () => {
    await sp.getByTestId('sos-button').click(); await see(sp, 'call 999 first');
  });
  await step('confirming raises an alert; a red bar shows it is active', async () => {
    await sp.getByRole('button', { name: /yes, send sos/i }).click(); await sp.getByTestId('sos-active').waitFor();
    const [r] = await sql`select count(*)::int n from app.safety_alerts where user_id = ${S.id} and status = 'active'`; if (r.n !== 1) throw new Error('no active alert');
  });
  await step('the bar stays when the student moves to another page', async () => {
    await sp.goto(`${BASE}/student`); await sp.getByTestId('sos-active').waitFor();
  });
  await step('the admin sees the alert with the name, phone and emergency contact', async () => {
    await ap.goto(`${BASE}/admin`); await ap.getByTestId('sos-alert').first().waitFor();
    const t = await ap.getByTestId('sos-alert').first().innerText();
    if (!/Ph Student/.test(t) || !/01700000066/.test(t) || !/Rahima Begum/.test(t) || !/01711223344/.test(t)) throw new Error(t.slice(0, 250));
    await see(ap, '1 active');
  });
  await step('the student moves and the admin\'s page updates by itself (live)', async () => {
    const [before] = await sql`select count(*)::int n from app.safety_pings p join app.safety_alerts a on a.id = p.alert_id where a.user_id = ${S.id}`;
    await sctx.setGeolocation({ latitude: 23.8300, longitude: 90.3900 });
    await sp.waitForTimeout(12000);
    const [after] = await sql`select count(*)::int n from app.safety_pings p join app.safety_alerts a on a.id = p.alert_id where a.user_id = ${S.id}`;
    if (after.n <= before.n) throw new Error(`pings did not grow: ${before.n} -> ${after.n}`);
    await ap.waitForFunction(() => /\d+ updates?/.test(document.querySelector('[data-testid=sos-alert]')?.textContent ?? '') && !/ 1 update/.test(document.querySelector('[data-testid=sos-alert]')?.textContent ?? ''), null, { timeout: MS });
  });
  await step('the admin closes it with a note; the student\'s red bar disappears', async () => {
    await ap.getByPlaceholder(/what happened/i).fill('Called her, she is fine'); await ap.getByRole('button', { name: 'Close alert' }).click();
    await see(ap, '0 active'); await sp.getByTestId('sos-active').waitFor({ state: 'detached', timeout: 25000 });
    const [r] = await sql`select status, note from app.safety_alerts where user_id = ${S.id} order by created_at desc limit 1`;
    if (r.status !== 'resolved' || !/fine/.test(r.note)) throw new Error(JSON.stringify(r));
  });
  await step('"I\'m safe" lets a person close their own alert', async () => {
    await sp.goto(`${BASE}/student`); await sp.getByTestId('sos-button').click(); await sp.getByRole('button', { name: /yes, send sos/i }).click();
    await sp.getByTestId('sos-active').waitFor(); await sp.getByRole('button', { name: /i'm safe/i }).click();
    await sp.getByTestId('sos-active').waitFor({ state: 'detached' });
    const [r] = await sql`select count(*)::int n from app.safety_alerts where user_id = ${S.id} and status = 'active'`; if (r.n !== 0) throw new Error('still active');
  });
  await step('nobody can read another person\'s emergency contact on the profile page', async () => {
    await tp.goto(`${BASE}/profile`); const html = await tp.content();
    if (/Rahima|01711223344/.test(html)) throw new Error('emergency contact leaked to another user');
  });
} finally {
  await browser.close();
  if (uploaded.length) await admin.storage.from('verification').remove(uploaded);
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  const [left] = await sql`select (select count(*)::int from auth.users where email like 'e2e-%') users, (select count(*)::int from app.safety_alerts) alerts,
                                  (select count(*)::int from storage.objects where bucket_id = 'verification') files`;
  console.log(`\ncleanup: leftover test users=${left.users}, alerts=${left.alerts}, uploaded files=${left.files}`);
  await sql.end();
  console.log(`${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
