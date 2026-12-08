// Map, location sharing, match scores and two-way contact, in a real browser with a simulated GPS position.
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
const stamp = Date.now(), PW = 'E2e-test-pass-123', ids = [];
let passed = 0, failed = 0;
const step = async (name, fn) => { try { await fn(); passed++; console.log(`  ok    ${name}`); } catch (e) { failed++; console.log(`  FAIL  ${name}\n        ${String(e.message).split('\n')[0]}`); } };
const MS = Number(process.env.E2E_MS ?? 15000);
const see = (page, text) => page.getByText(text, { exact: false }).first().waitFor({ timeout: MS });

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
try {
  const mk = async (role, name) => { const { data, error } = await admin.auth.admin.createUser({ email: `e2e-map-${role}-${name}-${stamp}@example.com`, password: PW, email_confirm: true, user_metadata: { role, full_name: `Map ${name}` } }); if (error) throw error; ids.push(data.user.id); return data.user; };
  const S = await mk('student', 'Student'), T1 = await mk('tutor', 'Near'), T2 = await mk('tutor', 'Far');
  const area = async (n) => (await sql`select id from app.areas where name_en = ${n}`)[0].id;
  const math = (await sql`select id from app.subjects where name_en = 'Mathematics'`)[0].id;
  await sql`update app.profiles set area_id = ${await area('Mirpur 10')}, phone = '01700000055' where id = ${S.id}`;
  await sql`update app.profiles set area_id = ${await area('Mirpur 10')}, phone = '01800000051', gender = 'male' where id = ${T1.id}`;
  await sql`update app.profiles set area_id = ${await area('Dhanmondi')}, phone = '01800000052', gender = 'male' where id = ${T2.id}`;
  await sql`update app.tutor_details set institution = 'BUET', rate_min = 3000, rate_max = 5000 where profile_id = ${T1.id}`;
  await sql`update app.tutor_details set institution = 'DU', rate_min = 3000, rate_max = 5000 where profile_id = ${T2.id}`;
  await sql`insert into app.tutor_subjects values (${T1.id}, ${math}), (${T2.id}, ${math})`;
  const [post] = await sql`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week, budget_min, budget_max) values (${S.id}, 'Maths for SSC', ${await area('Mirpur 10')}, 'ssc', 3, 3000, 4500) returning id`;
  await sql`insert into app.post_subjects values (${post.id}, ${math})`;

  const login = async (u, geo = { latitude: 23.8100, longitude: 90.3720 }) => {
    const ctx = await browser.newContext({ permissions: ['geolocation'], geolocation: geo });
    const p = await ctx.newPage(); p.setDefaultTimeout(MS);
    await p.goto(`${BASE}/login`); await p.fill('input[type=email]', u.email); await p.fill('input[type=password]', PW);
    await p.getByRole('button', { name: /^(log in|লগ ইন|initialize session)$/i }).click(); await p.waitForURL(/\/(student|tutor|profile|home)/);
    return p;
  };
  const tp = await login(T1), sp = await login(S);

  console.log('\nTutor shares their location');
  await step('profile shows a "Share my location" card, not sharing yet', async () => {
    await tp.goto(`${BASE}/profile`); await see(tp, 'Show me on the map'); if (await tp.getByText('Sharing since').count()) throw new Error('already sharing');
  });
  await step('pressing "Share my location" saves it and says so', async () => {
    await tp.getByRole('button', { name: /share my location/i }).click(); await see(tp, 'Sharing since');
    const [r] = await sql`select show_on_map, (location is not null) as has from app.profiles where id = ${T1.id}`;
    if (!r.show_on_map || !r.has) throw new Error(JSON.stringify(r));
  });

  const tiles = []; sp.on('response', (r) => { if (r.url().includes('basemaps.cartocdn')) tiles.push(r.status()); });
  console.log('\nStudent: the map');
  await step('the map lists both tutors with match scores', async () => {
    await sp.goto(`${BASE}/map`); await sp.getByTestId('pin-row').first().waitFor();
    const n = await sp.getByTestId('pin-row').count(); const txt = await sp.getByTestId('pin-row').allInnerTexts();
    if (n !== 2) throw new Error(`expected 2 rows, got ${n}`);
    if (!txt.every((t) => /\d+%/.test(t))) throw new Error('a row has no score: ' + JSON.stringify(txt));
  });
  await step('the map itself is drawn (tiles/pins present)', async () => {
    await sp.locator('.leaflet-container').waitFor(); await sp.locator('.leaflet-marker-icon').first().waitFor();
    if (await sp.locator('.leaflet-marker-icon').count() !== 2) throw new Error('expected 2 pins');
  });
  await step('the base map (street tiles) actually loads inside the app', async () => {
    await sp.waitForFunction(() => document.querySelectorAll('.leaflet-tile-loaded').length > 0, null, { timeout: MS });
    if (tiles.length && !tiles.every((c) => c === 200)) throw new Error('tile statuses: ' + [...new Set(tiles)]);
  });
  await step('"Locate me" works with a simulated GPS position and shows distances', async () => {
    await sp.getByTestId('locate-me').click();
    await sp.waitForFunction(() => [...document.querySelectorAll('[data-testid=pin-row]')].every((r) => /\d\.\d km/.test(r.textContent ?? '')), null, { timeout: MS });
  });
  await step('a tutor who shared is exact; one who did not is marked approximate', async () => {
    await sp.getByTestId('pin-row').filter({ hasText: 'Map Near' }).click(); await sp.getByTestId('selected-pin').waitFor();
    if (await sp.getByText('Approximate').count()) throw new Error('shared tutor flagged approximate');
    await sp.getByTestId('pin-row').filter({ hasText: 'Map Far' }).click(); await see(sp, 'Approximate: shown at the centre of Dhanmondi');
  });
  await step('the card explains the match in words', async () => {
    const t = await sp.getByTestId('selected-pin').innerText();
    if (!/% match/.test(t) || !/All subjects match|Some subjects match/.test(t)) throw new Error(t.slice(0, 200));
  });
  await step('a subject filter works', async () => {
    await sp.getByLabel('Subject').selectOption({ label: 'Physics' });
    await sp.waitForFunction(() => document.querySelectorAll('[data-testid=pin-row]').length === 0, null, { timeout: MS }).catch(() => { throw new Error('physics should match nobody'); });
    await sp.getByLabel('Subject').selectOption({ label: 'Mathematics' }); await sp.getByTestId('pin-row').first().waitFor();
  });

  console.log('\nTwo-way contact: student messages a tutor from the map');
  await step('Message -> pick the request -> send an invitation -> chat opens with the message', async () => {
    await sp.getByTestId('pin-row').filter({ hasText: 'Map Near' }).click();
    await sp.getByTestId('selected-pin').getByRole('button', { name: 'Message' }).click();
    await sp.fill('textarea[name=message]', 'Hello, can you teach SSC maths?');
    await sp.getByRole('button', { name: /send invitation/i }).click();
    await sp.waitForURL(/\/chat\//); await see(sp, 'Hello, can you teach SSC maths?');
  });
  await step("before the tutor answers, the student does not see the tutor's phone", async () => {
    if (await sp.getByText('01800000051').count()) throw new Error('phone visible too early');
  });
  await step('the student cannot accept their own invitation (no accept button)', async () => {
    if (await sp.getByTestId('answer-buttons').count()) throw new Error('student has answer buttons on their own invitation');
  });
  await step('the tutor sees the invitation, and can answer it', async () => {
    await tp.goto(`${BASE}/tutor/applications`); await see(tp, 'invited you'); await see(tp, 'A student invited you');
    await tp.getByRole('button', { name: /accept invitation/i }).waitFor();
  });
  await step('the tutor accepts; both can now see each other, the request closes', async () => {
    tp.once('dialog', (d) => d.accept());
    await tp.getByRole('button', { name: /accept invitation/i }).click(); await tp.waitForURL(/\/chat\//);
    await see(tp, 'Map Student'); await see(tp, '01700000055');
    await sp.reload(); await see(sp, '01800000051');
    const [r] = await sql`select status from app.tuition_posts where id = ${post.id}`; if (r.status !== 'closed') throw new Error(r.status);
  });

  console.log('\nTutor: the map shows requests');
  const post2 = (await sql`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week, budget_min, budget_max) values (${S.id}, 'Second maths request', ${await area('Mirpur 10')}, 'hsc', 2, 3500, 4500) returning id`)[0].id;
  await sql`insert into app.post_subjects values (${post2}, ${math})`;
  const tp2 = await login(T2);
  await step('a tutor sees open requests (never other tutors) with scores', async () => {
    await tp2.goto(`${BASE}/map`); await tp2.getByTestId('pin-row').first().waitFor();
    const txt = (await tp2.getByTestId('pin-row').allInnerTexts()).join(' ');
    if (!/Second maths request/.test(txt) || !/\d+%/.test(txt)) throw new Error(txt.slice(0, 200));
    if (/Map Near|Map Far/.test(txt)) throw new Error('a tutor appeared on a tutor map');
  });
  await step('request details link to the apply page and show no student identity', async () => {
    await tp2.getByTestId('pin-row').first().click(); await see(tp2, 'View & apply');
    const t = await tp2.getByTestId('selected-pin').innerText();
    if (/Map Student|01700000055/.test(t)) throw new Error('student identity leaked on the map');
  });
  await step('the tutor feed is scored too', async () => {
    await tp2.goto(`${BASE}/tutor`); await see(tp2, '% match');
  });

  console.log('\nStop sharing');
  await step('"Stop sharing" deletes the stored location', async () => {
    await tp.goto(`${BASE}/profile`); await tp.getByRole('button', { name: /stop sharing/i }).click();
    await tp.getByText('Sharing since').waitFor({ state: 'detached' });
    const [r] = await sql`select show_on_map, (location is null) as gone from app.profiles where id = ${T1.id}`;
    if (r.show_on_map || !r.gone) throw new Error(JSON.stringify(r));
  });

  console.log('\nExact tutoring place on a request');
  await step('the new-request form can attach the exact place (opt-in), stored privately', async () => {
    await sp.goto(`${BASE}/student/posts/new`);
    await sp.fill('input[name=title]', 'With exact place'); await sp.selectOption('select[name=classLevel]', 'ssc');
    await sp.selectOption('select[name=areaId]', { label: 'Mirpur 10' }); await sp.getByLabel('Mathematics', { exact: true }).check();
    await sp.getByLabel(/show the exact tutoring place/i).check(); await see(sp, 'Using your current location');
    await sp.getByRole('button', { name: /post request/i }).click(); await sp.waitForURL(/\/student\/posts\/[0-9a-f-]{36}/);
    const [r] = await sql`select (location is not null) as has from app.tuition_posts where title = 'With exact place' and student_id = ${S.id}`;
    if (!r.has) throw new Error('location not stored');
  });
} finally {
  await browser.close();
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  const [left] = await sql`select (select count(*)::int from app.tuition_posts) posts, (select count(*)::int from auth.users where email like 'e2e-%') users`;
  console.log(`\ncleanup: leftover test posts=${left.posts} test users=${left.users}`);
  await sql.end();
  console.log(`${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
