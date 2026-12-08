/**
 * db/tests/rls-check.ts
 *
 * Checks every row of the "who can see and do what" table against the real
 * database. Creates throwaway test accounts, acts as each one (exactly like
 * PostgREST does: SET ROLE + request.jwt.claims), and ROLLS EVERYTHING BACK
 * at the end, so nothing is left in the database.
 *
 *   npx tsx --env-file=.env.local db/tests/rls-check.ts
 */

import postgres from 'postgres';

// postgres.js's TransactionSql type omits the tagged-template call signature
// (it works at runtime), so describe exactly what these checks use: the sql
// tag/unsafe from Sql, plus savepoint().
type Tx = postgres.Sql & { savepoint<T>(cb: (sp: Tx) => Promise<T>): Promise<T> };
const ROLLBACK = Symbol('rollback');
const SUCCEEDED = Symbol('succeeded');

const S1 = '00000000-0000-4000-a000-000000000001'; // student
const S2 = '00000000-0000-4000-a000-000000000002'; // another student
const T1 = '00000000-0000-4000-a000-000000000011'; // tutor
const T2 = '00000000-0000-4000-a000-000000000022'; // another tutor
const A1 = '00000000-0000-4000-a000-000000000033'; // an admin
const OWNER = 'owner'; // run as the database owner (setup / state checks), no role switch

type Who = string | null; // a user id, null = not logged in, or OWNER

let passed = 0;
const failures: string[] = [];

/** Act as a user (or anonymous when uid is null) for the statements that follow. */
async function actAs(sp: Tx, uid: Who) {
  if (uid === OWNER) return;
  await sp.unsafe(`set local role ${uid ? 'authenticated' : 'anon'}`);
  const claims = uid ? JSON.stringify({ sub: uid, role: 'authenticated' }) : '';
  await sp`select set_config('request.jwt.claims', ${claims}, true)`;
}

async function ok(tx: Tx, label: string, uid: Who, fn: (sp: Tx) => Promise<unknown>) {
  try {
    await tx.savepoint(async (rawSp) => {
      const sp = rawSp as unknown as Tx;
      await actAs(sp, uid);
      await fn(sp);
      if (uid !== OWNER) await sp.unsafe('reset role');
    });
    passed++;
    console.log(`  ok    ${label}`);
  } catch (err) {
    failures.push(`${label} — unexpected error: ${(err as Error).message}`);
    console.log(`  FAIL  ${label}: ${(err as Error).message}`);
  }
}

async function denied(tx: Tx, label: string, uid: Who, fn: (sp: Tx) => Promise<unknown>) {
  try {
    await tx.savepoint(async (rawSp) => {
      const sp = rawSp as unknown as Tx;
      await actAs(sp, uid);
      await fn(sp);
      throw SUCCEEDED;
    });
  } catch (err) {
    if (err === SUCCEEDED) {
      failures.push(`${label} — was allowed but should be blocked`);
      console.log(`  FAIL  ${label}: was allowed`);
      return;
    }
    passed++;
    console.log(`  ok    ${label}  (blocked: ${(err as Error).message.slice(0, 70)})`);
  }
}

/** Assert a query returns `expected` rows. */
async function rows(tx: Tx, label: string, uid: Who, query: string, expected: number) {
  await ok(tx, label, uid, async (sp) => {
    const r = await sp.unsafe(query);
    if (r.length !== expected) throw new Error(`expected ${expected} rows, got ${r.length}`);
  });
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set.');
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });

  try {
    await sql.begin(async (rawTx) => {
      const tx = rawTx as unknown as Tx;
      // ---- Setup (as the database owner) --------------------------------
      await tx`
        insert into auth.users (id, email, raw_user_meta_data) values
          (${S1}, 'rls-s1@test.invalid', '{"role":"student","full_name":"  Signup Name  "}'),
          (${S2}, 'rls-s2@test.invalid', '{"full_name":"x"}'),
          (${T1}, 'rls-t1@test.invalid', '{"role":"tutor"}'),
          (${T2}, 'rls-t2@test.invalid', '{"role":"tutor"}'),
          (${A1}, 'rls-a1@test.invalid', '{"role":"student"}')`;
      await tx`update app.profiles set is_admin = true, full_name = 'Admin One', phone = '01900000001' where id = ${A1}`;

      // Read the names the signup trigger stored BEFORE setup edits profiles below.
      const [signupNames] = await tx`select (select full_name from app.profiles where id = ${S1}) as n1,
                                            (select full_name from app.profiles where id = ${S2}) as n2`;

      const [mirpur] = await tx`select id from app.areas where name_en = 'Mirpur 10'`;
      const [math] = await tx`select id from app.subjects where name_en = 'Mathematics'`;
      await tx`update app.profiles set phone = '01700000001', area_id = ${mirpur.id} where id = ${S1}`;
      await tx`update app.profiles set full_name = 'Other Student', phone = '01700000002' where id = ${S2}`;
      await tx`update app.profiles set full_name = 'Test Tutor', phone = '01800000001', gender = 'male', area_id = ${mirpur.id} where id = ${T1}`;
      const [dhanmondi] = await tx`select id from app.areas where name_en = 'Dhanmondi'`;
      await tx`update app.profiles set full_name = 'Second Tutor', phone = '01800000002', gender = 'female', area_id = ${dhanmondi.id} where id = ${T2}`;
      await tx`insert into app.tutor_subjects values (${T1}, ${math.id}), (${T2}, ${math.id})`;

      console.log('\nSignup trigger');
      await ok(tx, 'creates profile + details with the right role', OWNER, async () => {
        const r = await tx`
          select
            (select role from app.profiles where id = ${S1}) as s1,
            (select role from app.profiles where id = ${S2}) as s2,
            (select role from app.profiles where id = ${T1}) as t1,
            (select count(*)::int from app.student_details where profile_id in (${S1}, ${S2})) as sd,
            (select count(*)::int from app.tutor_details   where profile_id in (${T1}, ${T2})) as td`;
        const x = r[0];
        if (x.s1 !== 'student' || x.s2 !== 'student' || x.t1 !== 'tutor' || x.sd !== 2 || x.td !== 2)
          throw new Error(JSON.stringify(x));
      });

      await ok(tx, 'trigger stores a trimmed signup name; a 1-char name becomes NULL, not an error', OWNER, async () => {
        if (signupNames.n1 !== 'Signup Name' || signupNames.n2 !== null) throw new Error(JSON.stringify(signupNames));
      });

      console.log('\nNot logged in');
      await rows(tx, 'can read areas', null, 'select 1 from app.areas', 48);
      await rows(tx, 'can read the tutor list', null, `select 1 from app.public_tutors where tutor_id in ('${T1}','${T2}')`, 2);
      await denied(tx, 'cannot read profiles', null, (sp) => sp`select 1 from app.profiles`);
      await denied(tx, 'cannot read open posts', null, (sp) => sp`select 1 from app.open_posts`);
      await denied(tx, 'cannot use the map or matching', null, (sp) => sp`select * from app.map_for_me()`);

      console.log('\nStudent posts');
      let postId = '';
      await ok(tx, 'student creates a post with a subject', S1, async (sp) => {
        const [p] = await sp`
          insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week, budget_min, budget_max)
          values (${S1}, 'Need a maths tutor for SSC', ${mirpur.id}, 'ssc', 3, 4000, 6000)
          returning id`;
        postId = p.id;
        await sp`insert into app.post_subjects values (${postId}, ${math.id})`;
      });
      // Keep the post for the rest of the checks (savepoint above was released).
      await denied(tx, 'tutor cannot create a post', T1, (sp) => sp`
        insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week)
        values (${T1}, 'tutor post', ${mirpur.id}, 'ssc', 2)`);
      await denied(tx, 'student cannot post as another student', S2, (sp) => sp`
        insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week)
        values (${S1}, 'fake', ${mirpur.id}, 'ssc', 2)`);
      await denied(tx, 'budget_min > budget_max is rejected', S1, (sp) => sp`
        insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week, budget_min, budget_max)
        values (${S1}, 'bad budget', ${mirpur.id}, 'ssc', 2, 9000, 1000)`);
      await rows(tx, "another student can't see the post", S2, `select 1 from app.tuition_posts where id = '${postId}'`, 0);

      console.log('\nTutor applies');
      await rows(tx, 'tutor sees the post in open_posts', T1, `select 1 from app.open_posts where post_id = '${postId}'`, 1);
      await rows(tx, 'tutor sees it in the scored feed (map_for_me)', T1, `select 1 from app.map_for_me() where pin_id = '${postId}'`, 1);
      await denied(tx, 'student cannot apply', S1, (sp) => sp`
        insert into app.applications (post_id, tutor_id) values (${postId}, ${S1})`);
      await denied(tx, 'tutor cannot insert an application as accepted', T1, (sp) => sp`
        insert into app.applications (post_id, tutor_id, status) values (${postId}, ${T1}, 'accepted')`);

      let appT1 = '';
      let appT2 = '';
      await ok(tx, 'tutor 1 applies', T1, async (sp) => {
        const [a] = await sp`insert into app.applications (post_id, tutor_id, message) values (${postId}, ${T1}, 'I can help') returning id`;
        appT1 = a.id;
      });
      await ok(tx, 'tutor 2 applies', T2, async (sp) => {
        const [a] = await sp`insert into app.applications (post_id, tutor_id) values (${postId}, ${T2}) returning id`;
        appT2 = a.id;
      });
      await denied(tx, 'tutor cannot apply twice', T1, (sp) => sp`
        insert into app.applications (post_id, tutor_id) values (${postId}, ${T1})`);
      await rows(tx, 'applied post no longer in tutor 1 feed', T1, `select 1 from app.map_for_me() where pin_id = '${postId}'`, 0);
      await rows(tx, 'student sees both applications', S1, `select 1 from app.applications where post_id = '${postId}'`, 2);
      await rows(tx, "other student can't see them", S2, `select 1 from app.applications`, 0);
      await rows(tx, 'student finds both tutors, scored against that request', S1, `select 1 from app.map_for_me(null, null, null, null, '${postId}')`, 2);

      console.log('\nTrust fields');
      await denied(tx, 'tutor cannot mark self verified', T1, (sp) => sp`update app.tutor_details set is_verified = true where profile_id = ${T1}`);
      await denied(tx, 'user cannot change own role', T1, (sp) => sp`update app.profiles set role = 'student' where id = ${T1}`);
      await denied(tx, 'tutor cannot accept own application', T1, (sp) => sp`select app.accept_application(${appT1})`);

      console.log('\nClosing a request');
      await denied(tx, 'cannot close a post by editing status directly', S1, (sp) => sp`update app.tuition_posts set status = 'closed' where id = ${postId}`);
      await ok(tx, 'closing a second post rejects its waiting applicants', OWNER, async () => {
        const [p2] = await tx`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week)
                              values (${S2}, 'Close me', ${mirpur.id}, 'hsc', 2) returning id`;
        const [a2] = await tx`insert into app.applications (post_id, tutor_id) values (${p2.id}, ${T1}) returning id`;
        let blocked = false;
        try { await tx.savepoint(async (sp) => { await actAs(sp as unknown as Tx, S1); await (sp as unknown as Tx)`select app.close_post(${p2.id})`; }); }
        catch { blocked = true; }
        if (!blocked) throw new Error('another student closed a post they do not own');
        await tx.savepoint(async (sp) => { await actAs(sp as unknown as Tx, S2); await (sp as unknown as Tx)`select app.close_post(${p2.id})`; });
        const [x] = await tx`select (select status from app.tuition_posts where id = ${p2.id}) as post,
                                    (select status from app.applications where id = ${a2.id}) as app`;
        if (x.post !== 'closed' || x.app !== 'rejected') throw new Error(JSON.stringify(x));
      });

      console.log('\nPrivacy before acceptance');
      await rows(tx, "student can't see tutor's phone yet", S1, `select phone from app.profiles where id = '${T1}'`, 0);
      await rows(tx, "tutor can't see student's profile yet", T1, `select phone from app.profiles where id = '${S1}'`, 0);

      console.log('\nChat');
      await ok(tx, 'tutor messages student (pending)', T1, (sp) => sp`
        insert into app.messages (application_id, sender_id, body) values (${appT1}, ${T1}, 'Hello!')`);
      await ok(tx, 'student replies', S1, (sp) => sp`
        insert into app.messages (application_id, sender_id, body) values (${appT1}, ${S1}, 'Hi, when can you start?')`);
      await denied(tx, 'outsider cannot send in that chat', S2, (sp) => sp`
        insert into app.messages (application_id, sender_id, body) values (${appT1}, ${S2}, 'spam')`);
      await denied(tx, 'cannot send as someone else', T1, (sp) => sp`
        insert into app.messages (application_id, sender_id, body) values (${appT1}, ${S1}, 'fake')`);
      await rows(tx, 'outsider sees no messages', S2, `select 1 from app.messages`, 0);
      await rows(tx, 'student sees the chat', S1, `select 1 from app.messages where application_id = '${appT1}'`, 2);

      console.log('\nAccepting');
      await denied(tx, 'review before acceptance is blocked', S1, (sp) => sp`
        insert into app.reviews (application_id, rating) values (${appT1}, 5)`);
      await denied(tx, "another student can't accept", S2, (sp) => sp`select app.accept_application(${appT1})`);
      await ok(tx, 'student accepts tutor 1', S1, (sp) => sp`select app.accept_application(${appT1})`);
      await ok(tx, 'tutor 2 auto-rejected and post closed', OWNER, async () => {
        const [x] = await tx`
          select (select status from app.applications where id = ${appT2}) as t2,
                 (select status from app.tuition_posts where id = ${postId}) as post`;
        if (x.t2 !== 'rejected' || x.post !== 'closed') throw new Error(JSON.stringify(x));
      });
      await denied(tx, 'cannot accept a second tutor', S1, (sp) => sp`select app.accept_application(${appT2})`);
      await denied(tx, 'rejected tutor cannot chat any more', T2, (sp) => sp`
        insert into app.messages (application_id, sender_id, body) values (${appT2}, ${T2}, 'please')`);
      await rows(tx, 'closed post left the open list', T2, `select 1 from app.open_posts where post_id = '${postId}'`, 0);

      console.log('\nPrivacy after acceptance');
      await rows(tx, "student now sees accepted tutor's phone", S1, `select phone from app.profiles where id = '${T1}'`, 1);
      await rows(tx, 'tutor now sees the student', T1, `select phone from app.profiles where id = '${S1}'`, 1);
      await rows(tx, "student still can't see the rejected tutor's phone", S1, `select phone from app.profiles where id = '${T2}'`, 0);

      console.log('\nReviews');
      await denied(tx, 'rating must be 1-5', S1, (sp) => sp`
        insert into app.reviews (application_id, rating) values (${appT1}, 9)`);
      await ok(tx, 'student reviews the accepted tutor', S1, (sp) => sp`
        insert into app.reviews (application_id, rating, comment) values (${appT1}, 5, 'Great teacher')`);
      await denied(tx, 'only one review per tuition', S1, (sp) => sp`
        insert into app.reviews (application_id, rating) values (${appT1}, 4)`);
      await denied(tx, 'tutor cannot review', T1, (sp) => sp`
        insert into app.reviews (application_id, rating) values (${appT1}, 5)`);
      await rows(tx, 'anyone can read the review', null, `select 1 from app.public_reviews where tutor_id = '${T1}'`, 1);
      await ok(tx, 'tutor list shows the rating', null, async (sp) => {
        const [t] = await sp`select avg_rating, review_count from app.public_tutors where tutor_id = ${T1}`;
        if (Number(t.avg_rating) !== 5 || t.review_count !== 1) throw new Error(JSON.stringify(t));
      });
      await ok(tx, 'unavailable tutor stays in the view (flagged) but not in matching', OWNER, async () => {
        await tx`update app.tutor_details set is_available = false where profile_id = ${T2}`;
        const [v] = await tx`select is_available from app.public_tutors where tutor_id = ${T2}`;
        if (v.is_available !== false) throw new Error('view should expose is_available=false');
        await tx`update app.tutor_details set is_available = true where profile_id = ${T2}`;
      });
      await denied(tx, 'public tutor list has no phone column', null, (sp) => sp`select phone from app.public_tutors`);

      console.log('\nMatch scores');
      await ok(tx, 'a perfect match scores 100, a hopeless one 0, a perfect tutor-side match 100', OWNER, async () => {
        const [a] = await tx`select app.match_score(1, 0, 1, true, 5, 3) as perfect, app.match_score(0, 30, 0, false, 0, 1) as poor,
                                    app.match_score(1, 0, 1, null, null, null) as tutor_side`;
        if (a.perfect !== 100 || a.poor !== 0 || a.tutor_side !== 100) throw new Error(JSON.stringify(a));
      });

      console.log('\nLocations are private');
      await denied(tx, 'nobody can read the location column directly, not even the owner', T1, (sp) => sp`select location from app.profiles where id = ${T1}`);
      await denied(tx, "a request's exact location cannot be read directly either", S1, (sp) => sp`select location from app.tuition_posts`);
      await denied(tx, 'a user cannot write the location column directly', T1, (sp) => sp`update app.profiles set location = app.pt(23.8, 90.4) where id = ${T1}`);
      await denied(tx, 'a user cannot flip the sharing switch directly', T1, (sp) => sp`update app.profiles set show_on_map = true where id = ${T1}`);
      await denied(tx, 'a point outside Bangladesh is rejected', T1, (sp) => sp`select app.set_my_location(51.5, -0.12)`);
      await ok(tx, 'a tutor who has not shared appears at the centre of their area, marked approximate', S1, async (sp) => {
        const r = await sp`select pin_exact, pin_lat, pin_lng from app.map_for_me() where pin_id = ${T1}`;
        if (r.length !== 1 || r[0].pin_exact !== false || Math.abs(r[0].pin_lat - 23.8081) > 1e-6 || Math.abs(r[0].pin_lng - 90.3699) > 1e-6)
          throw new Error(JSON.stringify(r));
      });
      await ok(tx, 'after sharing, the tutor appears at their exact spot', T1, async (sp) => { await sp`select app.set_my_location(23.8100, 90.3720)`; });
      await ok(tx, '...and a student sees that exact spot', S1, async (sp) => {
        const [r] = await sp`select pin_exact, pin_lat, pin_lng, distance_km, score, reasons from app.map_for_me() where pin_id = ${T1}`;
        if (!r || r.pin_exact !== true || Math.abs(r.pin_lat - 23.81) > 1e-6 || Math.abs(r.pin_lng - 90.372) > 1e-6) throw new Error(JSON.stringify(r));
        if (!(r.score >= 0 && r.score <= 100) || !Array.isArray(r.reasons) || r.reasons.length === 0) throw new Error('score or reasons missing: ' + JSON.stringify(r));
      });
      await ok(tx, 'hiding removes the stored coordinates and the tutor falls back to the area centre', OWNER, async () => {
        await tx.unsafe(`set local role authenticated`);
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: T1, role: 'authenticated' })}, true)`;
        await tx`select app.hide_my_location()`;
        await tx.unsafe('reset role');
        const [r] = await tx`select (location is null) as gone, show_on_map from app.profiles where id = ${T1}`;
        if (!r.gone || r.show_on_map) throw new Error(JSON.stringify(r));
      });
      await rows(tx, 'a tutor looking at the map sees requests, never other tutors', T2, `select 1 from app.map_for_me() where pin_kind = 'tutor'`, 0);
      await ok(tx, 'a tutor with no area and no shared location is simply not on the map', OWNER, async () => {
        await tx`update app.profiles set area_id = null where id = ${T2}`;
        await tx.unsafe(`set local role authenticated`);
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: S1, role: 'authenticated' })}, true)`;
        const r = await tx`select 1 from app.map_for_me() where pin_id = ${T2}`;
        await tx.unsafe('reset role');
        await tx`update app.profiles set area_id = ${dhanmondi.id} where id = ${T2}`;
        if (r.length !== 0) throw new Error('placed without coordinates');
      });

      console.log('\nRequests on the map');
      const [p3] = await tx`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week, budget_min, budget_max)
                            values (${S2}, 'Maths for HSC', ${mirpur.id}, 'hsc', 3, 3000, 5000) returning id`;
      await tx`insert into app.post_subjects values (${p3.id}, ${math.id})`;
      await ok(tx, 'a tutor sees the request at its area centre, with a score and reasons, and no student identity', T1, async (sp) => {
        const [r] = await sp`select pin_title, pin_exact, pin_lat, score, reasons from app.map_for_me() where pin_id = ${p3.id}`;
        if (!r || r.pin_exact !== false || Math.abs(r.pin_lat - 23.8081) > 1e-6 || !(r.score > 0) || r.reasons.length === 0) throw new Error(JSON.stringify(r));
        const cols = Object.keys(r).join(',');
        if (/student|phone|name/i.test(cols.replace('pin_title', ''))) throw new Error('identity column leaked: ' + cols);
      });
      await denied(tx, "another student cannot attach a location to someone else's request", S1, (sp) => sp`select app.set_post_location(${p3.id}, 23.80, 90.37)`);
      await ok(tx, 'the owner attaches the exact tutoring place; tutors then see it exactly', S2, async (sp) => { await sp`select app.set_post_location(${p3.id}, 23.8000, 90.3700)`; });
      await ok(tx, '...at that exact spot', T1, async (sp) => {
        const [r] = await sp`select pin_exact, pin_lat, pin_lng from app.map_for_me() where pin_id = ${p3.id}`;
        if (!r || r.pin_exact !== true || Math.abs(r.pin_lat - 23.8) > 1e-6 || Math.abs(r.pin_lng - 90.37) > 1e-6) throw new Error(JSON.stringify(r));
      });
      await rows(tx, 'a small radius far from the request hides it', T1, `select 1 from app.map_for_me(23.95, 90.55, 1) where pin_id = '${p3.id}'`, 0);
      await rows(tx, 'a wide radius shows it', T1, `select 1 from app.map_for_me(23.95, 90.55, 60) where pin_id = '${p3.id}'`, 1);
      await ok(tx, 'a request that wants a female tutor is hidden from a male tutor', OWNER, async () => {
        await tx`update app.tuition_posts set tutor_gender = 'female' where id = ${p3.id}`;
        await tx.unsafe(`set local role authenticated`);
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: T1, role: 'authenticated' })}, true)`;
        const r = await tx`select 1 from app.map_for_me() where pin_id = ${p3.id}`;
        await tx.unsafe('reset role');
        await tx`update app.tuition_posts set tutor_gender = null where id = ${p3.id}`;
        if (r.length !== 0) throw new Error('male tutor still sees it');
      });
      await denied(tx, "a student cannot score tutors against someone else's request", S1, (sp) => sp`select * from app.map_for_me(null, null, null, null, ${p3.id})`);

      console.log('\nTwo-way contact: a student invites a tutor');
      let inv = '';
      await denied(tx, "a student cannot invite to someone else's request", S1, (sp) => sp`select app.invite_tutor(${p3.id}, ${T2}, 'hi')`);
      await denied(tx, 'a tutor cannot send an invitation', T1, (sp) => sp`select app.invite_tutor(${p3.id}, ${T2}, 'hi')`);
      await denied(tx, 'an invitation needs a message', S2, (sp) => sp`select app.invite_tutor(${p3.id}, ${T2}, '   ')`);
      await ok(tx, 'the student invites a tutor', S2, async (sp) => {
        const [r] = await sp`select app.invite_tutor(${p3.id}, ${T2}, 'Can you teach HSC maths?') as id`;
        inv = r.id;
      });
      await ok(tx, '...creating a pending invitation plus the first chat message', OWNER, async () => {
        const [r] = await tx`select a.initiated_by, a.status, (select count(*)::int from app.messages m where m.application_id = a.id and m.sender_id = ${S2}) as msgs
                             from app.applications a where a.id = ${inv}`;
        if (r.initiated_by !== 'student' || r.status !== 'pending' || r.msgs !== 1) throw new Error(JSON.stringify(r));
      });
      await denied(tx, 'the same tutor cannot be invited twice', S2, (sp) => sp`select app.invite_tutor(${p3.id}, ${T2}, 'again')`);
      await rows(tx, 'the invited tutor sees the invitation', T2, `select 1 from app.applications where id = '${inv}'`, 1);
      await rows(tx, 'a different tutor does not', T1, `select 1 from app.applications where id = '${inv}'`, 0);
      await denied(tx, 'the student cannot accept their own invitation', S2, (sp) => sp`select app.accept_application(${inv})`);
      await denied(tx, 'the tutor cannot withdraw an invitation they did not send', T2, (sp) => sp`select app.withdraw_application(${inv})`);
      await rows(tx, "before the tutor answers, the student cannot see the tutor's phone", S2, `select phone from app.profiles where id = '${T2}'`, 0);
      await ok(tx, 'the tutor can already reply in the chat', T2, (sp) => sp`
        insert into app.messages (application_id, sender_id, body) values (${inv}, ${T2}, 'Yes, I can.')`);
      await ok(tx, 'the invited tutor accepts', T2, (sp) => sp`select app.accept_application(${inv})`);
      await rows(tx, "now the student can see the tutor's phone", S2, `select phone from app.profiles where id = '${T2}'`, 1);
      await ok(tx, 'accepting closed the request', OWNER, async () => {
        const [r] = await tx`select status from app.tuition_posts where id = ${p3.id}`;
        if (r.status !== 'closed') throw new Error(r.status);
      });

      console.log('\nDeclining and withdrawing invitations');
      const [p4] = await tx`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week) values (${S2}, 'Physics help', ${mirpur.id}, 'ssc', 2) returning id`;
      let inv2 = '', inv3 = '';
      await ok(tx, 'invite tutor 1 (to be declined)', S2, async (sp) => { const [r] = await sp`select app.invite_tutor(${p4.id}, ${T1}, 'Physics?') as id`; inv2 = r.id; });
      await denied(tx, 'the student cannot decline their own invitation', S2, (sp) => sp`select app.reject_application(${inv2})`);
      await ok(tx, 'the tutor declines', T1, (sp) => sp`select app.reject_application(${inv2})`);
      await ok(tx, 'a tutor who is not taking students cannot be invited', OWNER, async () => {
        await tx`update app.tutor_details set is_available = false where profile_id = ${T2}`;
        await tx.unsafe(`set local role authenticated`);
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: S2, role: 'authenticated' })}, true)`;
        let blocked = false;
        try { await tx.savepoint(async (sp) => { await (sp as unknown as Tx)`select app.invite_tutor(${p4.id}, ${T2}, 'hello')`; }); } catch { blocked = true; }
        await tx.unsafe('reset role');
        await tx`update app.tutor_details set is_available = true where profile_id = ${T2}`;
        if (!blocked) throw new Error('an unavailable tutor was invited');
      });
      await ok(tx, 'invite a tutor again, then the student withdraws the invitation', S2, async (sp) => {
        const [r] = await sp`select app.invite_tutor(${p4.id}, ${T2}, 'Physics?') as id`;
        inv3 = r.id;
        await sp`select app.withdraw_application(${inv3})`;
      });
      await ok(tx, '...and it is marked withdrawn', OWNER, async () => {
        const [r] = await tx`select status from app.applications where id = ${inv3}`;
        if (r.status !== 'withdrawn') throw new Error(r.status);
      });

      console.log('\nVerification and admin');
      let vr = '';
      await denied(tx, 'a user cannot make themselves an admin', T1, (sp) => sp`update app.profiles set is_admin = true where id = ${T1}`);
      await ok(tx, 'a tutor submits a verification request', T1, (sp) => sp`
        insert into app.verification_requests (tutor_id, kind, document_path) values (${T1}, 'student_id', ${T1 + '/id.jpg'})`);
      await ok(tx, '...and starts out pending', OWNER, async () => {
        const [r] = await tx`select id, status from app.verification_requests where tutor_id = ${T1}`;
        if (r.status !== 'pending') throw new Error(r.status);
        vr = r.id;
      });
      await denied(tx, 'a document path inside someone else\'s folder is rejected', T2, (sp) => sp`
        insert into app.verification_requests (tutor_id, kind, document_path) values (${T2}, 'certificate', ${T1 + '/stolen.jpg'})`);
      await denied(tx, 'only one request can wait at a time', T1, (sp) => sp`
        insert into app.verification_requests (tutor_id, kind, document_path) values (${T1}, 'certificate', ${T1 + '/second.jpg'})`);
      await denied(tx, 'a student cannot submit one', S1, (sp) => sp`
        insert into app.verification_requests (tutor_id, kind, document_path) values (${S1}, 'student_id', ${S1 + '/id.jpg'})`);
      await denied(tx, 'a tutor cannot submit a request that is already approved', T2, (sp) => sp`
        insert into app.verification_requests (tutor_id, kind, document_path, status) values (${T2}, 'student_id', ${T2 + '/id.jpg'}, 'approved')`);
      await denied(tx, 'a tutor cannot approve their own request', T1, (sp) => sp`update app.verification_requests set status = 'approved' where id = ${vr}`);
      await rows(tx, 'the tutor sees their own request', T1, `select 1 from app.verification_requests where id = '${vr}'`, 1);
      await rows(tx, "another tutor cannot see it", T2, `select 1 from app.verification_requests where id = '${vr}'`, 0);
      await denied(tx, 'a non-admin cannot review', T1, (sp) => sp`select app.review_verification(${vr}, true, null)`);
      await denied(tx, 'a non-admin cannot see the queue', T2, (sp) => sp`select * from app.admin_verification_queue()`);
      await rows(tx, 'an admin sees the request in the queue', A1, `select 1 from app.admin_verification_queue() where request_id = '${vr}'`, 1);
      await ok(tx, 'the admin approves it', A1, (sp) => sp`select app.review_verification(${vr}, true, null)`);
      await ok(tx, '...and the tutor is now verified', OWNER, async () => {
        const [r] = await tx`select td.is_verified, v.status from app.tutor_details td join app.verification_requests v on v.tutor_id = td.profile_id where td.profile_id = ${T1}`;
        if (!r.is_verified || r.status !== 'approved') throw new Error(JSON.stringify(r));
      });
      await denied(tx, 'a reviewed request cannot be reviewed twice', A1, (sp) => sp`select app.review_verification(${vr}, false, 'changed my mind')`);
      await ok(tx, 'a rejection keeps the badge off and tells the tutor why', OWNER, async () => {
        await tx`insert into app.verification_requests (tutor_id, kind, document_path) values (${T2}, 'certificate', ${T2 + '/cert.pdf'})`;
        const [q] = await tx`select id from app.verification_requests where tutor_id = ${T2}`;
        await tx.unsafe('set local role authenticated');
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: A1, role: 'authenticated' })}, true)`;
        await tx`select app.review_verification(${q.id}, false, 'The photo is too blurry to read.')`;
        await tx.unsafe('reset role');
        const [r] = await tx`select td.is_verified, v.status, v.note from app.tutor_details td join app.verification_requests v on v.tutor_id = td.profile_id where td.profile_id = ${T2}`;
        if (r.is_verified || r.status !== 'rejected' || !/blurry/.test(r.note)) throw new Error(JSON.stringify(r));
      });
      await rows(tx, 'the rejected tutor can read the reason', T2, `select 1 from app.verification_requests where tutor_id = '${T2}' and note like '%blurry%'`, 1);
      await ok(tx, 'and can submit a fresh request', T2, (sp) => sp`
        insert into app.verification_requests (tutor_id, kind, document_path) values (${T2}, 'student_id', ${T2 + '/new.jpg'})`);

      console.log('\nVerification documents are private');
      await ok(tx, 'a tutor can upload into their own folder', T1, (sp) => sp`
        insert into storage.objects (bucket_id, name) values ('verification', ${T1 + '/doc1.pdf'})`);
      await denied(tx, "a tutor cannot upload into someone else's folder", T1, (sp) => sp`
        insert into storage.objects (bucket_id, name) values ('verification', ${T2 + '/doc1.pdf'})`);
      await rows(tx, 'the owner can see their own file', T1, `select 1 from storage.objects where bucket_id = 'verification' and name = '${T1}/doc1.pdf'`, 1);
      await rows(tx, "another user cannot see it", T2, `select 1 from storage.objects where bucket_id = 'verification' and name = '${T1}/doc1.pdf'`, 0);
      await rows(tx, "a student cannot see it", S1, `select 1 from storage.objects where bucket_id = 'verification' and name = '${T1}/doc1.pdf'`, 0);
      await rows(tx, 'a signed-out visitor cannot see it', null, `select 1 from storage.objects where bucket_id = 'verification'`, 0);
      await rows(tx, 'an admin can see it', A1, `select 1 from storage.objects where bucket_id = 'verification' and name = '${T1}/doc1.pdf'`, 1);
      await ok(tx, 'the bucket is private, 4 MB, images and PDF only', OWNER, async () => {
        const [b] = await tx`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'verification'`;
        if (b.public !== false || Number(b.file_size_limit) !== 4194304 || b.allowed_mime_types.length !== 4) throw new Error(JSON.stringify(b));
      });

      console.log('\nClasses and attendance');
      const inMin = (m: number) => new Date(Date.now() + m * 60000).toISOString();
      const sched = (sp: Tx, app: string, at: string, mins: number, kind = 'regular') =>
        sp`select app.schedule_class(${app}::uuid, ${at}::timestamptz, ${mins}::int, ${kind}::app.session_kind) as id`;
      let c1 = '', c2 = '';
      await denied(tx, 'cannot schedule a class for a tutor who was not accepted', S1, (sp) => sched(sp, appT2, inMin(60), 60));
      await denied(tx, 'an outsider cannot schedule a class for someone else', S2, (sp) => sched(sp, appT1, inMin(60), 60));
      await denied(tx, 'a time in the past is rejected', S1, (sp) => sched(sp, appT1, inMin(-120), 60));
      await denied(tx, 'a date more than 90 days away is rejected', S1, (sp) => sched(sp, appT1, inMin(60 * 24 * 100), 60));
      await denied(tx, 'a class shorter than 30 minutes is rejected', S1, (sp) => sched(sp, appT1, inMin(60), 10));
      await ok(tx, 'the student schedules a class (it starts in 10 minutes)', S1, async (sp) => { c1 = (await sched(sp, appT1, inMin(10), 60))[0].id; });
      await denied(tx, 'a tutor cannot be booked twice at the same time', T1, (sp) => sched(sp, appT1, inMin(40), 60));
      await ok(tx, 'but a class right after the first one is fine, and the tutor can schedule too', T1, async (sp) => { c2 = (await sched(sp, appT1, inMin(70), 60))[0].id; });
      await denied(tx, 'only one demo class per tutor', S1, async (sp) => { await sched(sp, appT1, inMin(300), 60, 'demo'); await sched(sp, appT1, inMin(400), 60, 'demo'); });
      await rows(tx, 'both people see the classes', T1, `select 1 from app.class_sessions where application_id = '${appT1}' and status = 'scheduled'`, 2);
      await rows(tx, 'an outsider sees none', S2, `select 1 from app.class_sessions`, 0);
      await denied(tx, 'a user cannot change a class directly', S1, (sp) => sp`update app.class_sessions set status = 'completed' where id = ${c1}`);
      await denied(tx, 'nobody can read the code columns', T1, (sp) => sp`select code_hash from app.class_sessions where id = ${c1}`);
      await denied(tx, 'the tutor cannot check in before the student starts', T1, (sp) => sp`select app.check_in(${c1}, '1234')`);
      await denied(tx, 'the tutor cannot start the class (only the student sees the code)', T1, (sp) => sp`select app.start_class(${c1})`);
      await denied(tx, 'a class more than 30 minutes away cannot be started yet', S1, (sp) => sp`select app.start_class(${c2})`);

      let code = '';
      await ok(tx, 'the student starts the class and gets a 4-digit code', S1, async (sp) => {
        const [r] = await sp`select app.start_class(${c1}) as code`;
        code = r.code;
        if (!/^\d{4}$/.test(code)) throw new Error('not a 4-digit code: ' + code);
      });
      await ok(tx, 'only a hash of the code is stored, never the code', OWNER, async () => {
        // Exactly sha256(code + session id): a salted hash, not the code. (Checking that the hex
        // text merely "doesn't contain" the 4 digits failed by chance about 1 run in 1000.)
        const [r] = await tx`select code_hash, status,
          code_hash = encode(extensions.digest(${code} || id::text, 'sha256'), 'hex') as salted
          from app.class_sessions where id = ${c1}`;
        if (!r.salted || r.code_hash === code || r.status !== 'in_progress') throw new Error(JSON.stringify(r));
      });
      await denied(tx, 'the student cannot check in', S1, (sp) => sp`select app.check_in(${c1}, ${code})`);
      const wrong = code === '1111' ? '2222' : '1111';
      await ok(tx, 'a wrong code is refused and counted', T1, async (sp) => {
        const [r] = await sp`select app.check_in(${c1}, ${wrong}) as r`;
        if (r.r.ok !== false || r.r.attempts_left !== 4) throw new Error(JSON.stringify(r.r));
      });
      await ok(tx, 'the wrong guesses are remembered (they are not rolled back)', OWNER, async () => {
        const [r] = await tx`select code_attempts from app.class_sessions where id = ${c1}`;
        if (r.code_attempts !== 1) throw new Error(String(r.code_attempts));
      });
      await ok(tx, 'four more wrong guesses use up the five attempts', T1, async (sp) => {
        for (let i = 0; i < 4; i++) await sp`select app.check_in(${c1}, ${wrong})`;
      });
      await denied(tx, 'after five wrong guesses even the RIGHT code is refused', T1, (sp) => sp`select app.check_in(${c1}, ${code})`);
      let code2 = '';
      await ok(tx, 'the student shows a new code, which resets the attempts', S1, async (sp) => { code2 = (await sp`select app.start_class(${c1}) as code`)[0].code; });
      await ok(tx, 'the tutor enters the new code and is checked in', T1, async (sp) => {
        const [r] = await sp`select app.check_in(${c1}, ${code2}) as r`;
        if (r.r.ok !== true) throw new Error(JSON.stringify(r.r));
      });
      await ok(tx, '...recorded with the time', OWNER, async () => {
        const [r] = await tx`select checked_in_at from app.class_sessions where id = ${c1}`;
        if (!r.checked_in_at) throw new Error('no check-in time');
      });
      await denied(tx, 'once checked in, the class cannot be started again', S1, (sp) => sp`select app.start_class(${c1})`);
      await denied(tx, 'the tutor cannot finish the class right away', T1, (sp) => sp`select app.complete_class(${c1})`);
      await denied(tx, 'an outsider cannot finish it', S2, (sp) => sp`select app.complete_class(${c1})`);
      await denied(tx, 'a checked-in class cannot be cancelled', S1, (sp) => sp`select app.cancel_class(${c1})`);
      await ok(tx, 'the student confirms the class is finished', S1, (sp) => sp`select app.complete_class(${c1})`);
      await ok(tx, 'the tutor now shows 1 class taught, to everyone', null, async (sp) => {
        const [r] = await sp`select classes_taught from app.public_tutors where tutor_id = ${T1}`;
        if (r.classes_taught !== 1) throw new Error(String(r.classes_taught));
      });
      await ok(tx, 'a class can be cancelled, which frees the time slot again', T1, async (sp) => {
        await sp`select app.cancel_class(${c2})`;
        await sched(sp, appT1, inMin(70), 60);
      });
      await denied(tx, 'a finished class cannot be cancelled', S1, (sp) => sp`select app.cancel_class(${c1})`);
      await ok(tx, 'if the student never confirms, the tutor can after two hours', OWNER, async () => {
        const [o] = await tx`insert into app.class_sessions (application_id, tutor_id, scheduled_at, ends_at, duration_minutes, status, code_hash, started_at, checked_in_at, created_by)
          values (${appT1}, ${T1}, now() - interval '5 hours', now() - interval '4 hours', 60, 'in_progress', 'x', now() - interval '5 hours', now() - interval '5 hours', ${S1}) returning id`;
        await tx.unsafe('set local role authenticated');
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: T1, role: 'authenticated' })}, true)`;
        await tx`select app.complete_class(${o.id})`;
        await tx.unsafe('reset role');
        const [r] = await tx`select status from app.class_sessions where id = ${o.id}`;
        if (r.status !== 'completed') throw new Error(r.status);
      });

      console.log('\nTuition agreements');
      const today = `(now() at time zone 'Asia/Dhaka')::date`;
      const propose = (sp: Tx, app: string, fee: number, days: number[], start = today) =>
        sp.unsafe(`select app.propose_agreement('${app}'::uuid, ${fee}, array[${days.join(',')}]::int[], '18:00'::time, 60, ${start}, 'Maths + Physics') as id`);
      let g1 = '', g2 = '', g3 = '';
      await denied(tx, 'no agreement before the tutor is accepted', S1, (sp) => propose(sp, appT2, 5000, [0]));
      await denied(tx, 'an outsider cannot propose terms', S2, (sp) => propose(sp, appT1, 5000, [0]));
      await denied(tx, 'a fee below Tk 500 is refused', T1, (sp) => propose(sp, appT1, 100, [0]));
      await denied(tx, 'at least one day is needed', T1, (sp) => propose(sp, appT1, 5000, []));
      await denied(tx, 'a start date in the past is refused', T1, (sp) => propose(sp, appT1, 5000, [0], `${today} - 3`));
      await ok(tx, 'the tutor proposes terms', T1, async (sp) => { g1 = (await propose(sp, appT1, 5000, [0, 2, 4]))[0].id; });
      await rows(tx, 'the student sees them', S1, `select 1 from app.agreements where id = '${g1}'`, 1);
      await rows(tx, 'an outsider does not', S2, `select 1 from app.agreements`, 0);
      await denied(tx, 'a signed-out visitor cannot read agreements', null, (sp) => sp`select 1 from app.agreements`);
      await denied(tx, 'nobody can change an agreement directly', S1, (sp) => sp`update app.agreements set monthly_fee = 600 where id = ${g1}`);
      await denied(tx, 'you cannot accept your own proposal', T1, (sp) => sp`select app.respond_agreement(${g1}, true)`);
      await ok(tx, 'the student sends a counter-offer', S1, async (sp) => { g2 = (await propose(sp, appT1, 4500, [6, 1, 3, 3]))[0].id; });
      await ok(tx, '...which replaces the first proposal, with repeated days removed', OWNER, async () => {
        const [a] = await tx`select status from app.agreements where id = ${g1}`;
        const [b] = await tx`select days from app.agreements where id = ${g2}`;
        if (a.status !== 'withdrawn' || b.days.join() !== '1,3,6') throw new Error(`${a.status} ${b.days}`);
      });
      await denied(tx, 'the old proposal can no longer be accepted', S1, (sp) => sp`select app.respond_agreement(${g1}, true)`);
      await denied(tx, 'an outsider cannot accept', S2, (sp) => sp`select app.respond_agreement(${g2}, true)`);
      await ok(tx, 'the tutor accepts: classes are put on the calendar', T1, async (sp) => {
        const [r] = await sp`select app.respond_agreement(${g2}, true) as n`;
        if (!(r.n >= 9 && r.n <= 12)) throw new Error('classes added: ' + r.n);
      });
      await ok(tx, '...every one in the future, on Sat/Mon/Wed at 18:00 Dhaka time, 60 minutes', OWNER, async () => {
        const bad = await tx`select scheduled_at from app.class_sessions where agreement_id = ${g2} and not (
          scheduled_at > now() and extract(dow from scheduled_at at time zone 'Asia/Dhaka') in (1, 3, 6)
          and (scheduled_at at time zone 'Asia/Dhaka')::time = '18:00' and duration_minutes = 60 and status = 'scheduled')`;
        if (bad.length) throw new Error(JSON.stringify(bad));
      });
      await rows(tx, 'both people see those classes', S1, `select 1 from app.class_sessions where agreement_id = '${g2}'`, Number((await tx`select count(*)::int n from app.class_sessions where agreement_id = ${g2}`)[0].n));
      await ok(tx, 'topping up the calendar again adds nothing twice', S1, async (sp) => {
        const [r] = await sp`select app.sync_my_agreement_classes() as n`;
        if (r.n !== 0) throw new Error(String(r.n));
      });
      await ok(tx, 'a class the student cancels stays cancelled after a top-up', S1, async (sp) => {
        const [c] = await tx`select id from app.class_sessions where agreement_id = ${g2} order by scheduled_at desc limit 1`;
        await sp`select app.cancel_class(${c.id})`;
        await sp`select app.sync_my_agreement_classes()`;
        const [r] = await tx`select status from app.class_sessions where id = ${c.id}`;
        if (r.status !== 'cancelled') throw new Error(r.status);
      });
      await denied(tx, 'users cannot run the internal calendar function', T1, (sp) => sp`select app.sync_agreement_classes(${g2})`);
      await denied(tx, 'no new terms while an agreement is active', T1, (sp) => propose(sp, appT1, 6000, [0]));
      await denied(tx, 'an outsider cannot end it', S2, (sp) => sp`select app.end_agreement(${g2}, 'no')`);
      await ok(tx, 'the tutor ends it with a reason', T1, (sp) => sp`select app.end_agreement(${g2}, 'Moving to Chattogram')`);
      await ok(tx, '...its future classes are cancelled, the reason is kept', OWNER, async () => {
        const [r] = await tx`select count(*)::int n from app.class_sessions where agreement_id = ${g2} and status <> 'cancelled'`;
        const [g] = await tx`select status, end_reason, ended_by from app.agreements where id = ${g2}`;
        if (r.n !== 0 || g.status !== 'ended' || g.end_reason !== 'Moving to Chattogram' || g.ended_by !== T1) throw new Error(JSON.stringify({ ...g, live: r.n }));
      });
      await denied(tx, 'an ended agreement cannot be ended again', S1, (sp) => sp`select app.end_agreement(${g2}, null)`);
      await ok(tx, 'new terms can be proposed after it ended', S1, async (sp) => { g3 = (await propose(sp, appT1, 5500, [5]))[0].id; });
      await denied(tx, 'only the person who proposed can take it back', T1, (sp) => sp`select app.end_agreement(${g3}, null)`);
      await ok(tx, 'the student takes the proposal back', S1, (sp) => sp`select app.end_agreement(${g3}, null)`);
      await denied(tx, 'a withdrawn proposal cannot be declined', T1, (sp) => sp`select app.respond_agreement(${g3}, false)`);

      console.log('\nSOS');
      let al = '', al2 = '';
      await denied(tx, 'a location outside Bangladesh cannot start an alert', S1, (sp) => sp`select app.start_sos(51.5, -0.12)`);
      await denied(tx, 'a signed-out visitor cannot start an alert', null, (sp) => sp`select app.start_sos(23.81, 90.37)`);
      await ok(tx, 'a student presses SOS (attached to their own class)', S1, async (sp) => { al = (await sp`select app.start_sos(23.8100, 90.3720, ${c1}::uuid) as id`)[0].id; });
      await ok(tx, 'pressing it again does not create a second alert', S1, async (sp) => {
        const [r] = await sp`select app.start_sos(23.8101, 90.3721) as id`;
        if (r.id !== al) throw new Error('a second alert was created');
      });
      await ok(tx, "someone else's class is never attached to an alert", S2, async (sp) => {
        al2 = (await sp`select app.start_sos(23.80, 90.40, ${c1}::uuid) as id`)[0].id;
      });
      await ok(tx, '...so it has no class, while the first one has its class', OWNER, async () => {
        const r = await tx`select id, session_id from app.safety_alerts where id in (${al}, ${al2})`;
        const a = r.find((x) => x.id === al), b = r.find((x) => x.id === al2);
        if (!a || !b || a.session_id !== c1 || b.session_id !== null) throw new Error(JSON.stringify(r));
      });
      await denied(tx, 'a user cannot write alerts directly', S1, (sp) => sp`insert into app.safety_alerts (user_id) values (${S1})`);
      await denied(tx, 'nobody can read positions directly', S1, (sp) => sp`select * from app.safety_pings`);
      await rows(tx, 'a person sees their own alert', S1, `select 1 from app.safety_alerts where id = '${al}'`, 1);
      await rows(tx, "another user cannot see it", T1, `select 1 from app.safety_alerts where id = '${al}'`, 0);
      await ok(tx, 'a new position is recorded, but not faster than every 4 seconds', S1, async (sp) => { await sp`select app.add_sos_ping(${al}::uuid, 23.8105, 90.3725)`; });
      await ok(tx, '...a second one straight away is ignored', OWNER, async () => {
        const [a] = await tx`select count(*)::int n from app.safety_pings where alert_id = ${al}`;
        await tx.unsafe('set local role authenticated');
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: S1, role: 'authenticated' })}, true)`;
        await tx`select app.add_sos_ping(${al}::uuid, 23.8106, 90.3726)`;
        await tx.unsafe('reset role');
        const [b] = await tx`select count(*)::int n from app.safety_pings where alert_id = ${al}`;
        if (b.n !== a.n) throw new Error(`pings went from ${a.n} to ${b.n}`);
      });
      await denied(tx, "a user cannot add positions to someone else's alert", T1, (sp) => sp`select app.add_sos_ping(${al}::uuid, 23.81, 90.37)`);

      console.log('\nEmergency contact is private');
      await denied(tx, 'a bad phone number is refused', S1, (sp) => sp`select app.set_emergency_contact('Mother', '12')`);
      await ok(tx, 'a person saves an emergency contact', S1, (sp) => sp`select app.set_emergency_contact('Rahima Begum', '01711 223344')`);
      await denied(tx, 'they cannot read it back from the table', S1, (sp) => sp`select emergency_phone from app.profiles where id = ${S1}`);
      await denied(tx, 'the tutor they are connected to cannot read it', T1, (sp) => sp`select emergency_phone from app.profiles where id = ${S1}`);
      await ok(tx, 'only the function returns it, and only their own', S1, async (sp) => {
        const [r] = await sp`select contact_name, contact_phone from app.my_emergency_contact()`;
        if (r.contact_name !== 'Rahima Begum' || r.contact_phone !== '01711223344') throw new Error(JSON.stringify(r));
      });
      await rows(tx, 'someone with no contact set gets nothing, not someone else\'s', T2, `select 1 from app.my_emergency_contact() where contact_phone is not null`, 0);

      console.log('\nWhat admins see');
      await denied(tx, 'a non-admin cannot see the SOS feed', T1, (sp) => sp`select * from app.admin_sos_feed()`);
      await denied(tx, 'a non-admin cannot see the position trail', S1, (sp) => sp`select * from app.admin_alert_trail(${al}::uuid)`);
      await ok(tx, 'the admin sees the alert with the name, phone, emergency contact and last position', A1, async (sp) => {
        const [r] = await sp`select user_name, user_phone, emergency_name, emergency_phone, last_lat, last_lng, ping_count, status from app.admin_sos_feed() where alert_id = ${al}`;
        if (!r || r.status !== 'active' || r.emergency_phone !== '01711223344' || !r.user_phone || r.ping_count < 2 || Math.abs(r.last_lat - 23.81) > 0.01)
          throw new Error(JSON.stringify(r));
      });
      await rows(tx, 'the admin can see the trail of positions', A1, `select 1 from app.admin_alert_trail('${al}'::uuid)`, 2);
      await rows(tx, 'a person sees that their alert is active', S1, `select 1 from app.my_active_sos()`, 1);
      await denied(tx, "a user cannot close someone else's alert", T1, (sp) => sp`select app.resolve_sos(${al}::uuid)`);
      await ok(tx, 'the person closes their own alert ("I am safe")', S1, (sp) => sp`select app.resolve_sos(${al}::uuid, 'False alarm')`);
      await denied(tx, 'a closed alert cannot be closed twice', S1, (sp) => sp`select app.resolve_sos(${al}::uuid)`);
      await rows(tx, '...and is no longer active', S1, `select 1 from app.my_active_sos()`, 0);
      await ok(tx, 'an admin can close another person\'s alert after contacting them', A1, (sp) => sp`select app.resolve_sos(${al2}::uuid, 'Called her, she is fine')`);
      await ok(tx, 'a closed alert stays visible to admins for 24 hours, marked resolved', A1, async (sp) => {
        const [r] = await sp`select status, note from app.admin_sos_feed() where alert_id = ${al}`;
        if (r.status !== 'resolved') throw new Error(JSON.stringify(r));
      });
      await ok(tx, 'after closing, the person can raise a new alert if needed', S1, async (sp) => {
        const [r] = await sp`select app.start_sos(23.81, 90.37) as id`;
        if (r.id === al) throw new Error('reused the closed alert');
      });

      console.log('\nMonthly fee record');
      let g4 = '', pay = '';
      await ok(tx, 'setup: the student proposes again and the tutor accepts (a new active agreement)', OWNER, async () => {
        await actAs(tx, S1); g4 = (await propose(tx, appT1, 5500, [2]))[0].id;
        await actAs(tx, T1); await tx`select app.respond_agreement(${g4}, true)`;
        await tx.unsafe('reset role'); await tx`select set_config('request.jwt.claims', '', true)`;
      });
      const thisMonth = `date_trunc('month', now() at time zone 'Asia/Dhaka')::date`;
      const fee = (sp: Tx, g: string, month: string, amount = 5500, method = 'bkash') =>
        sp.unsafe(`select app.record_fee_payment('${g}'::uuid, ${month}, ${amount}, '${method}'::app.payment_method, null) as id`);
      await denied(tx, 'an outsider cannot record a fee', S2, (sp) => fee(sp, g4, thisMonth));
      await denied(tx, 'a month before the agreement started is refused', S1, (sp) => fee(sp, g4, `(${thisMonth} - interval '1 month')::date`));
      await denied(tx, 'two months ahead is refused', S1, (sp) => fee(sp, g4, `(${thisMonth} + interval '2 months')::date`));
      await ok(tx, 'the student marks this month paid (Tk 5,500 by bKash)', S1, async (sp) => { pay = (await fee(sp, g4, thisMonth))[0].id; });
      await ok(tx, '...it waits for the tutor, who is notified', OWNER, async () => {
        const [f] = await tx`select status from app.fee_payments where id = ${pay}`;
        const [n] = await tx`select count(*)::int n from app.notifications where user_id = ${T1} and kind = 'fee' and title like '%marked a fee as paid'`;
        if (f.status !== 'paid' || n.n !== 1) throw new Error(JSON.stringify({ status: f.status, notices: n.n }));
      });
      await denied(tx, 'the student cannot mark the same month again while it waits', S1, (sp) => fee(sp, g4, thisMonth));
      await denied(tx, 'the student cannot confirm their own payment', S1, (sp) => sp`select app.confirm_fee_payment(${pay}, true)`);
      await rows(tx, 'an outsider cannot see the fee record', S2, `select 1 from app.fee_payments`, 0);
      await rows(tx, 'the student and tutor can', T1, `select 1 from app.fee_payments where id = '${pay}'`, 1);
      await denied(tx, 'nobody can change a payment directly', T1, (sp) => sp`update app.fee_payments set status = 'confirmed' where id = ${pay}`);
      await ok(tx, 'the tutor answers "not received"', T1, (sp) => sp`select app.confirm_fee_payment(${pay}, false)`);
      await ok(tx, '...the student is told, and can mark it again', S1, async (sp) => {
        const [n] = await sp`select count(*)::int n from app.notifications where title like '%not received'`;
        if (n.n !== 1) throw new Error('notice ' + n.n);
        await fee(sp, g4, thisMonth, 5500, 'cash');
      });
      await ok(tx, 'the tutor confirms it: the month is settled', T1, async (sp) => {
        await sp`select app.confirm_fee_payment(${pay}, true)`;
        const [f] = await sp`select status, method from app.fee_payments where id = ${pay}`;
        if (f.status !== 'confirmed' || f.method !== 'cash') throw new Error(JSON.stringify(f));
      });
      await denied(tx, 'a settled month cannot be changed, not even by the tutor', T1, (sp) => fee(sp, g4, thisMonth, 1));
      await denied(tx, 'a settled payment cannot be answered again', T1, (sp) => sp`select app.confirm_fee_payment(${pay}, false)`);
      await ok(tx, 'the tutor can record next month as received directly (paid in advance)', T1, async (sp) => {
        const [r] = await fee(sp, g4, `(${thisMonth} + interval '1 month')::date`, 5500, 'cash');
        const [f] = await sp`select status from app.fee_payments where id = ${r.id}`;
        if (f.status !== 'confirmed') throw new Error(f.status);
      });
      await ok(tx, 'an ended agreement can still settle the months it covered', S1, (sp) => fee(sp, g2, thisMonth, 4500));
      await denied(tx, '...but not the months after it ended', S1, (sp) => fee(sp, g2, `(${thisMonth} + interval '1 month')::date`));
      await denied(tx, 'a payment that does not exist cannot be confirmed', T1, (sp) => sp`select app.confirm_fee_payment(gen_random_uuid(), true)`);

      console.log('\nNotifications (written by the database, read only by their owner)');
      const titles = async (uid: string, kind: string) =>
        (await tx`select title from app.notifications where user_id = ${uid} and kind = ${kind} order by id`).map((r) => r.title as string);
      await ok(tx, 'the student was told about each application', OWNER, async () => {
        if ((await titles(S1, 'application')).length < 2) throw new Error(JSON.stringify(await titles(S1, 'application')));
      });
      await ok(tx, 'the accepted tutor was told; the other applicant heard the request was filled', OWNER, async () => {
        const a = await titles(T1, 'accepted'), f = await titles(T2, 'filled');
        if (!a.length || !f.length) throw new Error(JSON.stringify({ a, f }));
      });
      await ok(tx, 'an invited tutor was told (once, not again for the invitation\'s first message)', OWNER, async () => {
        const [r] = await tx`select count(*)::int n from app.notifications where user_id = ${T2} and kind = 'invite'`;
        const [m] = await tx`select count(*)::int n from app.notifications n join app.applications a on a.id = n.ref_id
                             where n.user_id = ${T2} and n.kind = 'message' and a.initiated_by = 'student'`;
        if (r.n < 1 || m.n !== 0) throw new Error(JSON.stringify({ invites: r.n, messages: m.n }));
      });
      await ok(tx, 'agreements: proposed, accepted and ended (with the reason) were announced', OWNER, async () => {
        const toT1 = await titles(T1, 'agreement'), toS1 = await titles(S1, 'agreement');
        const [e] = await tx`select body from app.notifications where user_id = ${S1} and title like '%ended the tuition agreement'`;
        if (!toT1.some((t) => /proposed tuition terms/.test(t)) || !toS1.some((t) => /accepted your terms/.test(t)) || e?.body !== '“Moving to Chattogram”')
          throw new Error(JSON.stringify({ toT1, toS1, e }));
      });
      await ok(tx, 'a class cancelled by a person is announced; the ones cancelled by ending an agreement are not', OWNER, async () => {
        const [r] = await tx`select count(*)::int n from app.notifications where user_id = ${T1} and title like '%cancelled a class'`;
        if (r.n !== 1) throw new Error(`tutor got ${r.n} cancellation notices`);
      });
      await ok(tx, 'the automatic weekly classes did not each send a notice', OWNER, async () => {
        const [r] = await tx`select count(*)::int n from app.notifications where title like '%scheduled a class' and ref_id in (select id from app.class_sessions where agreement_id is not null)`;
        if (r.n !== 0) throw new Error(String(r.n));
      });
      await ok(tx, 'verification and review results reached the tutor', OWNER, async () => {
        if (!(await titles(T1, 'verification')).length || !(await titles(T1, 'review')).some((t) => t.startsWith('New review: ★'))) throw new Error('missing');
      });
      await rows(tx, 'you see only your own notifications', S2, `select 1 from app.notifications where user_id <> '${S2}'`, 0);
      await denied(tx, 'a signed-out visitor sees none', null, (sp) => sp`select 1 from app.notifications`);
      await denied(tx, 'nobody can write a notification for someone else', S1, (sp) => sp`
        insert into app.notifications (user_id, kind, title, link) values (${T1}, 'accepted', 'fake', '/home')`);
      await denied(tx, 'notifications cannot be edited directly', S1, (sp) => sp`update app.notifications set title = 'x' where user_id = ${S1}`);
      await denied(tx, 'users cannot call the internal notify()', S1, (sp) => sp`select app.notify(${T1}, 'accepted', 'fake', null, '/home')`);
      await ok(tx, 'opening a conversation marks only its notices read', S1, async (sp) => {
        await sp`select app.mark_notifications_read(${'/chat/' + appT1})`;
        const [a] = await sp`select count(*)::int n from app.notifications where read_at is null and link = ${'/chat/' + appT1}`;
        const [b] = await sp`select count(*)::int n from app.notifications where read_at is null`;
        if (a.n !== 0 || b.n === 0) throw new Error(JSON.stringify({ thisChat: a.n, others: b.n }));
      });
      const unreadOf = async (uid: string) => (await tx`select count(*)::int n from app.notifications where user_id = ${uid} and read_at is null`)[0].n as number;
      const tutorUnreadBefore = await unreadOf(T1);
      await ok(tx, '"mark all read" clears the rest of mine', S1, async (sp) => {
        await sp`select app.mark_notifications_read()`;
        const [b] = await sp`select count(*)::int n from app.notifications where read_at is null`;
        if (b.n !== 0) throw new Error(String(b.n));
      });
      await ok(tx, "...and leaves everyone else's unread", OWNER, async () => {
        const after = await unreadOf(T1);
        if (tutorUnreadBefore === 0 || after !== tutorUnreadBefore) throw new Error(JSON.stringify({ tutorUnreadBefore, after }));
      });

      console.log('\nBlocking');
      const newPost = async (student: string) => (await tx`insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week)
        values (${student}, 'Trust test', ${mirpur.id}, 'ssc', 2) returning id`)[0].id as string;
      const pS2a = await newPost(S2), pS2b = await newPost(S2), pS2c = await newPost(S2);
      const apply = (sp: Tx, post: string, tutor: string) => sp`insert into app.applications (post_id, tutor_id, message) values (${post}, ${tutor}, 'hi')`;
      await denied(tx, 'you cannot block yourself', S2, (sp) => sp`select app.block_user(${S2})`);
      await ok(tx, 'a student blocks a tutor', S2, (sp) => sp`select app.block_user(${T2})`);
      await rows(tx, 'the student sees their block', S2, `select 1 from app.blocks`, 1);
      await rows(tx, 'the blocked tutor cannot see who blocked them', T2, `select 1 from app.blocks`, 0);
      await denied(tx, 'the blocked tutor cannot apply to their requests', T2, (sp) => apply(sp, pS2a, T2));
      await denied(tx, 'the student cannot invite a tutor they blocked', S2, (sp) => sp`select app.invite_tutor(${pS2a}, ${T2}, 'hi')`);
      await ok(tx, 'after unblocking, the tutor can apply again', S2, async (sp) => {
        await sp`select app.unblock_user(${T2})`;
        await actAs(sp, T2); await apply(sp, pS2a, T2);
      });
      await ok(tx, 'blocking inside a conversation closes the chat', S1, (sp) => sp`select app.block_user(${T1})`);
      await denied(tx, '...the tutor can no longer send messages there', T1, (sp) => sp`
        insert into app.messages (application_id, sender_id, body) values (${appT1}, ${T1}, 'are you there?')`);
      await denied(tx, '...nor can the student who blocked', S1, (sp) => sp`
        insert into app.messages (application_id, sender_id, body) values (${appT1}, ${S1}, 'bye')`);
      await ok(tx, '...and it opens again after unblocking', S1, async (sp) => {
        await sp`select app.unblock_user(${T1})`;
        await sp`insert into app.messages (application_id, sender_id, body) values (${appT1}, ${S1}, 'ok again')`;
      });

      console.log('\nReports');
      let rep = '';
      await denied(tx, 'you cannot report yourself', T1, (sp) => sp`select app.report_user(${T1}, 'scam')`);
      await ok(tx, 'a tutor reports a student', T1, async (sp) => { rep = (await sp`select app.report_user(${S2}, 'harassment', 'Rude messages', null) as id`)[0].id; });
      await ok(tx, '...and the admins are notified', OWNER, async () => {
        const [r] = await tx`select count(*)::int n from app.notifications where user_id = ${A1} and kind = 'report' and ref_id = ${rep}`;
        if (r.n !== 1) throw new Error(String(r.n));
      });
      await denied(tx, 'the same person cannot be reported twice while a report is open', T1, (sp) => sp`select app.report_user(${S2}, 'scam')`);
      await rows(tx, 'the reported person cannot see the report', S2, `select 1 from app.reports`, 0);
      await rows(tx, 'the reporter sees their own report', T1, `select 1 from app.reports`, 1);
      await denied(tx, 'a non-admin cannot open the report queue', T1, (sp) => sp`select * from app.admin_reports()`);
      await ok(tx, 'an admin sees the report with both names', A1, async (sp) => {
        const [r] = await sp`select reporter_name, reported_name, reason, details from app.admin_reports() where report_id = ${rep}`;
        if (r?.reporter_name !== 'Test Tutor' || r.reason !== 'harassment' || r.details !== 'Rude messages') throw new Error(JSON.stringify(r));
      });
      await denied(tx, 'a non-admin cannot close it', T1, (sp) => sp`select app.resolve_report(${rep}, true)`);
      await ok(tx, 'an admin closes it', A1, (sp) => sp`select app.resolve_report(${rep}, false, 'Warned the student')`);
      await denied(tx, 'a closed report cannot be closed again', A1, (sp) => sp`select app.resolve_report(${rep}, true)`);

      console.log('\nSuspending accounts');
      await denied(tx, 'a non-admin cannot suspend anyone', T1, (sp) => sp`select app.admin_set_suspended(${T2}, true, 'x')`);
      await denied(tx, 'a suspension needs a reason', A1, (sp) => sp`select app.admin_set_suspended(${T2}, true, '')`);
      await denied(tx, 'an admin cannot suspend themselves', A1, (sp) => sp`select app.admin_set_suspended(${A1}, true, 'x')`);
      await ok(tx, 'an admin suspends a tutor', A1, (sp) => sp`select app.admin_set_suspended(${T2}, true, 'Fake certificates')`);
      await rows(tx, '...who disappears from the public tutor list', null, `select 1 from app.public_tutors where tutor_id = '${T2}'`, 0);
      await denied(tx, '...cannot apply to anything', T2, (sp) => apply(sp, pS2b, T2));
      await denied(tx, '...and cannot be invited', S2, (sp) => sp`select app.invite_tutor(${pS2b}, ${T2}, 'hi')`);
      await ok(tx, 'the admin sees the suspended list', A1, async (sp) => {
        const r = await sp`select reason from app.admin_suspended_users() where user_id = ${T2}`;
        if (r[0]?.reason !== 'Fake certificates') throw new Error(JSON.stringify(r));
      });
      await ok(tx, 'lifting the suspension brings the tutor back', A1, async (sp) => {
        await sp`select app.admin_set_suspended(${T2}, false)`;
        const r = await sp`select 1 from app.public_tutors where tutor_id = ${T2}`;
        if (r.length !== 1) throw new Error('not back');
      });
      await ok(tx, "a suspended student's open requests close and leave the public list", A1, async (sp) => {
        await sp`select app.admin_set_suspended(${S2}, true, 'Spam')`;
        const r = await sp`select 1 from app.open_posts where post_id = ${pS2c}`;
        if (r.length) throw new Error('still listed');
        await sp`select app.admin_set_suspended(${S2}, false)`;
      });

      console.log('\nHiding a review');
      const [rv] = await tx`select r.id from app.reviews r where r.application_id = ${appT1}`;
      await denied(tx, 'the tutor cannot hide a review about them', T1, (sp) => sp`select app.admin_set_review_hidden(${rv.id}, true)`);
      await ok(tx, 'an admin hides it: gone from the public reviews and the rating', A1, async (sp) => {
        await sp`select app.admin_set_review_hidden(${rv.id}, true)`;
        const [t] = await sp`select review_count, avg_rating from app.public_tutors where tutor_id = ${T1}`;
        const r = await sp`select 1 from app.public_reviews where tutor_id = ${T1}`;
        if (t.review_count !== 0 || t.avg_rating !== null || r.length) throw new Error(JSON.stringify(t));
      });
      await ok(tx, 'and can show it again', A1, async (sp) => {
        await sp`select app.admin_set_review_hidden(${rv.id}, false)`;
        const [t] = await sp`select review_count from app.public_tutors where tutor_id = ${T1}`;
        if (t.review_count !== 1) throw new Error(String(t.review_count));
      });

      console.log('\nSpeed limits');
      const [{ n: sent }] = await tx`select count(*)::int n from app.messages where sender_id = ${T1} and created_at > now() - interval '10 minutes'`;
      await ok(tx, `a tutor can send up to 30 messages in 10 minutes (${30 - sent} more now)`, T1, async (sp) => {
        for (let i = sent; i < 30; i++) await sp`insert into app.messages (application_id, sender_id, body) values (${appT1}, ${T1}, ${'msg ' + i})`;
      });
      await denied(tx, '...the next one is refused as too quick', T1, (sp) => sp`
        insert into app.messages (application_id, sender_id, body) values (${appT1}, ${T1}, 'one more')`);

      console.log('\nAdmin numbers');
      await denied(tx, 'only admins see the numbers', S1, (sp) => sp`select app.admin_stats()`);
      await ok(tx, 'an admin sees users, requests, tuitions, classes and reports', A1, async (sp) => {
        const [{ s }] = await sp`select app.admin_stats() as s`;
        for (const k of ['students', 'tutors', 'open_requests', 'active_tuitions', 'classes_held', 'open_reports', 'suspended'])
          if (typeof s[k] !== 'number') throw new Error(JSON.stringify(s));
        if (s.active_tuitions < 1) throw new Error('active_tuitions ' + s.active_tuitions);
      });

      console.log('\nDeleting an account');
      await denied(tx, 'an admin account cannot be deleted this way', A1, (sp) => sp`select app.delete_my_account()`);
      await ok(tx, 'a student deletes their account', S1, (sp) => sp`select app.delete_my_account()`);
      await ok(tx, '...their personal data is gone, the name becomes "Deleted user"', OWNER, async () => {
        const [p] = await tx`select full_name, phone, location, emergency_phone, deleted_at from app.profiles where id = ${S1}`;
        const [m] = await tx`select count(*)::int n from app.messages where sender_id = ${S1} and body <> '(message deleted)'`;
        if (p.full_name !== 'Deleted user' || p.phone || p.location || p.emergency_phone || !p.deleted_at || m.n) throw new Error(JSON.stringify({ ...p, m: m.n }));
      });
      await ok(tx, '...the active agreement ended (the tutor was told) and future classes were cancelled', OWNER, async () => {
        const [g] = await tx`select status, end_reason from app.agreements where id = ${g4}`;
        const [c] = await tx`select count(*)::int n from app.class_sessions where agreement_id = ${g4} and status = 'scheduled'`;
        const [n] = await tx`select count(*)::int n from app.notifications where user_id = ${T1} and body = '“Account deleted”'`;
        if (g.status !== 'ended' || g.end_reason !== 'Account deleted' || c.n || n.n !== 1) throw new Error(JSON.stringify({ ...g, scheduled: c.n, notices: n.n }));
      });
      await ok(tx, '...the shared history stays for the tutor (classes and fee record)', T1, async (sp) => {
        const [f] = await sp`select count(*)::int n from app.fee_payments where agreement_id = ${g4}`;
        if (f.n < 1) throw new Error('fee record gone');
      });
      await denied(tx, 'a deleted account cannot be reported or messaged', T1, (sp) => sp`select app.report_user(${S1}, 'scam')`);

      throw ROLLBACK;
    });
  } catch (err) {
    if (err !== ROLLBACK) {
      console.error('\nSetup error:', (err as Error).message);
      process.exitCode = 1;
    }
  } finally {
    await sql.end();
  }

  console.log(`\n${passed} passed, ${failures.length} failed (all test data rolled back)`);
  if (failures.length) {
    for (const f of failures) console.log(' - ' + f);
    process.exitCode = 1;
  }
}

main();
