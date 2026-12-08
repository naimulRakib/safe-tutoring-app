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
onInterrupt(async () => { for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {}); await sql.end({ timeout: 2 }); });
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}${ok ? '' : ' ' + extra}`); if (!ok) failed++; };

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const created = [];
try {
  console.log('\nSignup form (network call is intercepted: no account or email is created)');
  const page = await (await browser.newContext()).newPage();
  let payload = null;
  let signupUrl = '';
  await page.route('**/auth/v1/signup**', async (route) => {
    payload = JSON.parse(route.request().postData() ?? '{}');
    signupUrl = route.request().url();
    await route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ id: '00000000-0000-0000-0000-00000000dead', email: payload.email, user_metadata: payload.data }) });
  });
  await page.goto(`${BASE}/signup?role=tutor`);
  check('?role=tutor pre-selects "I am a tutor"', (await page.getByRole('radio', { name: 'I am a tutor' }).getAttribute('aria-checked')) === 'true');
  await page.getByRole('radio', { name: 'I need a tutor' }).click();
  check('role toggle switches to student', (await page.getByRole('radio', { name: 'I need a tutor' }).getAttribute('aria-checked')) === 'true');
  await page.getByRole('radio', { name: 'I am a tutor' }).click();
  await page.fill('input[placeholder="Full name"]', '  Rahim Uddin ');
  await page.fill('input[type=email]', 'rahim@example.com');
  await page.fill('input[type=password]', 'secret123');
  await page.getByRole('button', { name: /create account/i }).click();
  await page.getByText('Check your email').waitFor({ timeout: 10000 }).catch(() => {});
  check('sends role=tutor and the full name as signup metadata', payload?.data?.role === 'tutor' && payload?.data?.full_name === 'Rahim Uddin', JSON.stringify(payload?.data));
  check('asks the user to check their email when no session is returned', await page.getByText('Check your email').count() > 0);
  check('confirmation link will return to /auth/callback', decodeURIComponent(new URL(signupUrl).searchParams.get('redirect_to') ?? '').endsWith('/auth/callback'), signupUrl);

  console.log('\nAccount that has no profile row yet (like the original v1 users)');
  const email = `e2e-legacy-${Date.now()}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'E2e-test-pass-123', email_confirm: true, user_metadata: { role: 'tutor' } });
  if (error) throw error;
  created.push(data.user.id);
  await sql`delete from app.profiles where id = ${data.user.id}`;   // simulate "never had one"
  check('precondition: no profile row', (await sql`select 1 from app.profiles where id = ${data.user.id}`).length === 0);
  const p2 = await (await browser.newContext()).newPage();
  await p2.goto(`${BASE}/login`);
  await p2.fill('input[type=email]', email);
  await p2.fill('input[type=password]', 'E2e-test-pass-123');
  await p2.getByRole('button', { name: /^(log in|লগ ইন|initialize session)$/i }).click();
  await p2.waitForURL(/\/profile\?welcome=1/, { timeout: 15000 }).catch(() => {});
  check('first visit creates the missing profile and lands on the profile page', /\/profile\?welcome=1/.test(p2.url()), p2.url());
  const [row] = await sql`select p.role, (select count(*)::int from app.tutor_details where profile_id = p.id) as td from app.profiles p where p.id = ${data.user.id}`;
  check('created as a tutor (from signup metadata) with a tutor_details row', row?.role === 'tutor' && row?.td === 1, JSON.stringify(row));
} finally {
  await browser.close();
  for (const id of created) await admin.auth.admin.deleteUser(id);
  await sql.end();
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exitCode = failed ? 1 : 0;
}
