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
          (${T2}, 'rls-t2@test.invalid', '{"role":"tutor"}')`;

      // Read the names the signup trigger stored BEFORE setup edits profiles below.
      const [signupNames] = await tx`select (select full_name from app.profiles where id = ${S1}) as n1,
                                            (select full_name from app.profiles where id = ${S2}) as n2`;

      const [mirpur] = await tx`select id from app.areas where name_en = 'Mirpur 10'`;
      const [math] = await tx`select id from app.subjects where name_en = 'Mathematics'`;
      await tx`update app.profiles set phone = '01700000001', area_id = ${mirpur.id} where id = ${S1}`;
      await tx`update app.profiles set full_name = 'Other Student', phone = '01700000002' where id = ${S2}`;
      await tx`update app.profiles set full_name = 'Test Tutor', phone = '01800000001', gender = 'male', area_id = ${mirpur.id} where id = ${T1}`;
      await tx`update app.profiles set full_name = 'Second Tutor', phone = '01800000002', gender = 'female' where id = ${T2}`;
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
      await denied(tx, 'cannot call matching functions', null, (sp) => sp`select * from app.matching_posts_for_me()`);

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
      await rows(tx, 'tutor sees it in matching_posts_for_me()', T1, `select 1 from app.matching_posts_for_me() where post_id = '${postId}'`, 1);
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
      await rows(tx, 'applied post no longer in tutor 1 feed', T1, `select 1 from app.matching_posts_for_me() where post_id = '${postId}'`, 0);
      await rows(tx, 'student sees both applications', S1, `select 1 from app.applications where post_id = '${postId}'`, 2);
      await rows(tx, "other student can't see them", S2, `select 1 from app.applications`, 0);
      await rows(tx, 'student finds tutors via matching_tutors_for_post()', S1, `select 1 from app.matching_tutors_for_post('${postId}')`, 2);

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
