// Forgot / reset password, end to end in a real browser.
//   node --env-file=.env.local e2e/password.mjs        (E2E_BASE defaults to http://localhost:3100)
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { onInterrupt, removeStale } from './_cleanup.mjs';
const BASE = process.env.E2E_BASE ?? 'http://localhost:3100';
const require = createRequire(process.cwd() + '/package.json');
const { createClient } = require('@supabase/supabase-js');
const postgres = require('postgres');
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
const created = [];
await removeStale(admin, sql);
onInterrupt(async () => { for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {}); await sql.end({ timeout: 2 }); });
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}${ok ? '' : ' ' + extra}`); if (!ok) failed++; };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });

try {
  console.log('\nForgot-password page (network call intercepted: no email is sent)');
  const p = await (await browser.newContext()).newPage(); p.setDefaultTimeout(20000);
  await p.goto(`${BASE}/login`);
  await p.getByRole('link', { name: /forgot your password/i }).click();
  await p.waitForURL(/\/forgot-password/);
  check('login page links to /forgot-password', p.url().includes('/forgot-password'));
  let recoverUrl = '';
  await p.route('**/auth/v1/recover**', async (r) => { recoverUrl = r.request().url(); await r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
  await p.fill('input[type=email]', 'nobody-here@example.com');
  await p.getByRole('button', { name: /send reset link/i }).click();
  await p.getByTestId('reset-sent').waitFor();
  check('shows the same neutral "if it has an account" message', /If[\s\S]*has an account/.test(await p.getByTestId('reset-sent').innerText()));
  check('reset link returns via /auth/callback to /reset-password', decodeURIComponent(new URL(recoverUrl).searchParams.get('redirect_to') ?? '').endsWith('/auth/callback?next=/reset-password'), recoverUrl);

  console.log('\nOpening the emailed link, choosing a new password, logging in with it');
  const email = `e2e-pw-${Date.now()}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'Old-pass-12345', email_confirm: true, user_metadata: { role: 'student', full_name: 'E2E Reset' } });
  if (error) throw error;
  created.push(data.user.id);
  const link = await admin.auth.admin.generateLink({ type: 'recovery', email });
  if (link.error) throw link.error;
  const q = await (await browser.newContext()).newPage(); q.setDefaultTimeout(20000);
  await q.goto(`${BASE}/auth/callback?token_hash=${link.data.properties.hashed_token}&type=recovery`);
  await q.waitForURL(/\/reset-password/);
  check('link signs in and opens /reset-password', q.url().includes('/reset-password'), q.url());
  await q.getByLabel('New password', { exact: true }).fill('short');
  await q.getByLabel('Confirm new password').fill('short');
  await q.getByRole('button', { name: /save new password/i }).click();
  check('rejects a password shorter than 8 characters', /at least 8/i.test(await q.getByTestId('form-error').innerText()));
  await q.getByLabel('New password', { exact: true }).fill('New-pass-67890');
  await q.getByLabel('Confirm new password').fill('New-pass-67891');
  await q.getByRole('button', { name: /save new password/i }).click();
  check('rejects two different passwords', /not the same/i.test(await q.getByTestId('form-error').innerText()));
  await q.getByLabel('Confirm new password').fill('New-pass-67890');
  await q.getByRole('button', { name: /save new password/i }).click();
  await q.waitForURL((u) => !u.pathname.startsWith('/reset-password'), { timeout: 20000 }).catch(() => {});
  check('saves and continues into the app', !q.url().includes('/reset-password'), q.url());

  const r = await (await browser.newContext()).newPage(); r.setDefaultTimeout(20000);
  await r.goto(`${BASE}/login`);
  await r.fill('input[type=email]', email); await r.fill('input[type=password]', 'New-pass-67890');
  await r.getByRole('button', { name: /^(log in|লগ ইন|initialize session)$/i }).click();
  await r.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 }).catch(() => {});
  check('can log in with the NEW password', !r.url().includes('/login'), r.url());

  console.log('\nUsed / bad links');
  const s = await (await browser.newContext()).newPage(); s.setDefaultTimeout(20000);
  await s.goto(`${BASE}/auth/callback?token_hash=${link.data.properties.hashed_token}&type=recovery`);
  await s.waitForURL(/forgot-password\?expired=1/).catch(() => {});
  check('a used link goes to "expired, ask for a new one"', s.url().includes('/forgot-password?expired=1'), s.url());
  await s.goto(`${BASE}/reset-password`);
  await s.getByText(/only works from the link/i).waitFor().catch(() => {});
  check('/reset-password without a session explains what to do', await s.getByText(/only works from the link/i).count() > 0);
  await s.goto(`${BASE}/auth/callback?code=nope&next=//evil.example`);
  check('callback never redirects off-site', new URL(s.url()).origin === new URL(BASE).origin, s.url());

  console.log('\nFriendly 404');
  const res = await s.goto(`${BASE}/this-page-does-not-exist`);
  check('unknown page -> HTTP 404 with a "Browse tutors" way out', res.status() === 404 && await s.getByRole('link', { name: /browse tutors/i }).count() > 0, String(res.status()));
  const res2 = await s.goto(`${BASE}/tutors/00000000-0000-0000-0000-000000000000`);
  check('removed tutor -> HTTP 404 with the friendly page', res2.status() === 404 && await s.getByText(/isn.t here/i).count() > 0, String(res2.status()));
} finally {
  await browser.close();
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {});
  await sql.end();
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exitCode = failed ? 1 : 0;
}
