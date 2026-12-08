// Security headers are sent, and the content policy does not block anything the pages need.
//   node --env-file=.env.local e2e/security.mjs     (E2E_BASE defaults to http://localhost:3100)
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

try {
  const { data, error } = await admin.auth.admin.createUser({ email: `e2e-sec-student-${stamp}@example.com`, password: PW, email_confirm: true, user_metadata: { role: 'student', full_name: 'Sec Student' } });
  if (error) throw error; ids.push(data.user.id);
  await sql`update app.profiles set area_id = (select id from app.areas where name_en = 'Mirpur 10') where id = ${data.user.id}`;

  const ctx = await browser.newContext({ permissions: ['geolocation'], geolocation: { latitude: 23.81, longitude: 90.37 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(30000);
  const blocked = [];
  await p.exposeFunction('reportBlocked', (v) => blocked.push(v));
  await p.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => window.reportBlocked(`${e.violatedDirective} ${e.blockedURI} on ${location.pathname}`)));

  await step('every response carries the security headers', async () => {
    for (const path of ['/', '/login', '/tutors', '/api/health']) {
      const h = (await fetch(BASE + path)).headers;
      const bad = [];
      if (!/frame-ancestors 'none'/.test(h.get('content-security-policy') ?? '')) bad.push('content-security-policy');
      if (h.get('x-frame-options') !== 'DENY') bad.push('x-frame-options');
      if (h.get('x-content-type-options') !== 'nosniff') bad.push('x-content-type-options');
      if (!h.get('referrer-policy')) bad.push('referrer-policy');
      if (!/geolocation=\(self\)/.test(h.get('permissions-policy') ?? '')) bad.push('permissions-policy');
      if (h.get('x-powered-by')) bad.push('x-powered-by should be off');
      if (bad.length) throw new Error(`${path}: ${bad.join(', ')}`);
    }
  });
  await step('another site cannot show the login page in a frame', async () => {
    const other = await ctx.newPage();
    await other.setContent(`<iframe src="${BASE}/login"></iframe>`);
    await other.waitForTimeout(2000);
    if (await other.frameLocator('iframe').locator('input[type=password]').count()) throw new Error('framed');
    await other.close();
  });
  await step('sign-up asks for at least 8 characters', async () => {
    await p.goto(`${BASE}/signup`);
    const min = await p.locator('input[type=password]').getAttribute('minlength');
    if (min !== '8') throw new Error('minlength ' + min);
  });
  await step('public pages, sign-in, the portal and the map work under the content policy', async () => {
    for (const path of ['/', '/tutors', '/signup', '/forgot-password', '/login']) { await p.goto(BASE + path); await p.waitForLoadState('networkidle'); }
    await p.fill('input[type=email]', data.user.email); await p.fill('input[type=password]', PW);
    await p.getByRole('button', { name: /^(log in|লগ ইন)$/i }).click(); await p.waitForURL(/\/(student|home)/);
    for (const path of ['/student', '/student/posts/new', '/classes', '/profile', '/notifications']) { await p.goto(BASE + path); await p.waitForLoadState('networkidle'); }
    await p.goto(`${BASE}/map`); await p.locator('img.leaflet-tile-loaded').first().waitFor();
    if (blocked.length) throw new Error('blocked: ' + [...new Set(blocked)].join(' | '));
  });
} finally {
  await browser.close();
  for (const id of ids) await admin.auth.admin.deleteUser(id).catch(() => {});
  await sql.end();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
