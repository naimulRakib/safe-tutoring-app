// English / Bangla switch: the choice sticks across pages and after signing in.
//   node --env-file=.env.local e2e/lang.mjs     (E2E_BASE defaults to http://localhost:3100)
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
let passed = 0, failed = 0;
const step = async (name, fn) => { try { await fn(); passed++; console.log(`  ok    ${name}`); } catch (e) { failed++; console.log(`  FAIL  ${name}\n        ${String(e.message).split('\n')[0]}`); } };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const htmlLang = (p) => p.evaluate(() => document.documentElement.lang);

try {
  const { data, error } = await admin.auth.admin.createUser({ email: `e2e-lang-student-${stamp}@example.com`, password: PW, email_confirm: true, user_metadata: { role: 'student', full_name: 'Lang Student' } });
  if (error) throw error; ids.push(data.user.id);
  const p = await (await browser.newContext()).newPage(); p.setDefaultTimeout(20000);

  await step('the home page starts in English', async () => {
    await p.goto(BASE); if (await htmlLang(p) !== 'en') throw new Error('lang ' + await htmlLang(p));
    await p.getByRole('link', { name: 'Log in' }).first().waitFor();
  });
  await step('the switch turns the page into Bangla', async () => {
    await p.getByTestId('lang-toggle').first().click();
    await p.getByRole('link', { name: 'লগ ইন' }).first().waitFor();
    if (await htmlLang(p) !== 'bn') throw new Error('lang ' + await htmlLang(p));
  });
  await step('the choice is kept on the login page, and signing in works in Bangla', async () => {
    await p.goto(`${BASE}/login`); await p.fill('input[type=email]', data.user.email); await p.fill('input[type=password]', PW);
    await p.getByRole('button', { name: /^লগ ইন$/ }).click(); await p.waitForURL(/\/(student|home)/);
  });
  await step('the portal menu is in Bangla', async () => {
    await p.goto(`${BASE}/student`); await p.getByRole('link', { name: 'টিউটর খুঁজুন' }).first().waitFor();
  });
  await step('switching back gives English again', async () => {
    await p.getByTestId('lang-toggle').first().click();
    await p.getByRole('link', { name: 'Find tutors' }).first().waitFor();
    if (await htmlLang(p) !== 'en') throw new Error('lang ' + await htmlLang(p));
  });
} finally {
  await browser.close();
  for (const id of ids) await admin.auth.admin.deleteUser(id).catch(() => {});
  await sql.end();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
