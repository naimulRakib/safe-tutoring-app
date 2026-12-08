/**
 * db/scripts/docs.ts — writes docs/database.md from the LIVE database.
 *
 *   npm run db:docs
 *
 * Columns, types and links are read from Postgres, so they are always true.
 * The plain-English descriptions below are written by hand; the script FAILS if
 * a table, view or function exists without one, so the docs cannot fall behind.
 */
import { writeFileSync } from 'node:fs';
import postgres from 'postgres';

const TABLES: Record<string, string> = {
  areas: 'The 48 Dhaka areas, each with its centre point (lat/lng). Used for "my area" and for placing people on the map when they have not shared an exact location.',
  subjects: 'The subjects that can be taught or requested (Mathematics, Physics, …), in English and Bangla.',
  profiles: 'One row per account (same id as the Supabase login). Holds the name, phone, area and role. A tutor row and a student row both live here; the role cannot be changed.',
  student_details: 'Extra fields only students have: class, curriculum, school. Exists only for profiles whose role is student.',
  tutor_details: 'Extra fields only tutors have: university, bio, experience, fee range, availability, and the verified badge. Exists only for profiles whose role is tutor.',
  tutor_subjects: 'Which subjects each tutor teaches (many-to-many between tutors and subjects).',
  tuition_posts: "A student's request for a tutor: what class, which area, days per week, budget, preferred tutor gender.",
  post_subjects: 'Which subjects each request needs (many-to-many between requests and subjects).',
  applications: 'The link between a request and a tutor. Created when a tutor applies OR a student invites a tutor (see initiated_by). The one who did not start it accepts or declines.',
  messages: 'Chat messages. Every message belongs to one application, so only the two people involved can see it.',
  reviews: 'A student\'s rating (1–5) and comment for a tutor, written after accepting. One review per application, and it cannot be edited.',
  verification_requests: 'A tutor\'s request to be verified: which kind of document, where the file is (in the private "verification" storage bucket), and the admin\'s decision and reason. One waiting request per tutor.',
  agreements: 'The tuition agreement between an accepted tutor and the student: monthly fee, days of the week, class time (Dhaka), length and start date. Proposed by either person, accepted or declined by the other; a new proposal replaces a waiting one. Active agreements put their weekly classes on the calendar automatically.',
  blocks: 'Who blocked whom. While a block exists in either direction there are no messages, applications, invitations or new terms between the two. Each person sees only the blocks they made.',
  reports: 'A report about a person (harassment, fake profile, scam, inappropriate, no-show, other), optionally tied to a conversation. The reporter and admins can read it; the reported person cannot. Admins resolve or dismiss it.',
  fee_payments: 'Monthly fee record of an agreement (no money moves through the app). The student marks a month paid with amount and method; the tutor confirms or says not received; the tutor can also record a payment directly. A confirmed month is settled for good. One row per agreement per month.',
  notifications: 'In-app notices ("Rahim applied", "terms accepted", "new message"...). Written ONLY by database triggers, so every change notifies the same way and nobody can fake one; each person reads their own and marks them read. One unread message notice per conversation, refreshed by later messages.',
  class_sessions: 'A scheduled class between a tutor and a student (after the tutor was accepted): time, length, demo or regular, and its status. Attendance is proved by a 4-digit code the student shows and the tutor types; only a hash of the code is stored.',
  safety_alerts: 'An SOS raised by a signed-in person: who, when, whether it is still active, and who closed it. One active alert per person.',
  safety_pings: 'The positions sent while an SOS is active (a new one every few seconds). Nobody can read this table directly; admins use admin_alert_trail().',
  schema_migrations: 'Bookkeeping: which database migrations have been applied (db/sql/migrations).',
};

const COLUMN_NOTES: Record<string, string> = {
  'profiles.id': 'Same id as the login in Supabase Auth.',
  'profiles.role': 'student or tutor. Chosen at signup, fixed afterwards. Users cannot write this column.',
  'profiles.phone': 'Private. Only the person themselves, or someone they have an ACCEPTED application with, can read it.',
  'profiles.location': 'Exact GPS point, only if the user chose "Share my location". Nobody can read this column directly; it is only returned by map_for_me().',
  'profiles.show_on_map': 'The consent switch for the location above. Users cannot set it directly, only through set_my_location() / hide_my_location().',
  'profiles.location_updated_at': 'When the location was last shared.',
  'tutor_details.is_verified': 'The verified badge. Users cannot set this themselves.',
  'tutor_details.is_available': 'False hides the tutor from the map and from matching (existing conversations continue).',
  'tuition_posts.location': 'Optional exact tutoring place, only if the student chose to attach it. Not readable directly; otherwise tutors only see the area.',
  'tuition_posts.status': 'open or closed. Changes only through accept_application / close_post.',
  'applications.status': 'pending, accepted, rejected or withdrawn. Changes only through the accept / reject / withdraw functions.',
  'applications.initiated_by': 'tutor = the tutor applied (the student answers). student = the student invited the tutor (the tutor answers).',
  'profiles.is_admin': 'Admins can review tutor documents and see SOS alerts. Nobody can set this through the app; the owner runs `npm run admin:grant -- email`.',
  'profiles.emergency_name': 'Private: someone to reach if the person presses SOS. Not readable by anyone, only through my_emergency_contact() and the admin SOS feed.',
  'profiles.emergency_phone': 'Private, see emergency_name.',
  'verification_requests.document_path': 'File path in the private "verification" bucket; must be inside the tutor\'s own folder.',
  'verification_requests.status': 'pending, approved or rejected. Changes only through review_verification() (admins).',
  'agreements.days': 'Days of the week the classes happen, 0 = Sunday ... 6 = Saturday.',
  'agreements.class_time': 'Time of day of the class, Dhaka local time.',
  'agreements.status': 'proposed (waiting for the other person), active, declined, withdrawn (taken back or replaced by new terms) or ended. At most one proposed or active per application.',
  'class_sessions.agreement_id': 'The agreement that put this class on the calendar, if any.',
  'class_sessions.code_hash': 'Hash of the check-in code (never the code itself). Not readable by users.',
  'class_sessions.code_attempts': 'Wrong codes entered so far; after 5 the code stops working. Not readable by users.',
  'class_sessions.status': 'scheduled, in_progress (student started it), completed or cancelled. Changes only through the class functions. "Missed" is worked out when shown (scheduled and already over).',
  'class_sessions.tutor_id': 'The tutor of the application; no two active classes of one tutor can overlap.',
  'safety_alerts.status': 'active or resolved.',
  'areas.lat': 'Centre of the area, used as a fallback map position.',
  'areas.lng': 'Centre of the area, used as a fallback map position.',
  'reviews.rating': '1 to 5.',
};

const VIEWS: Record<string, string> = {
  public_tutors: 'The tutor list anyone can see (even signed-out). Never includes a phone number or any location.',
  open_posts: 'Open requests as tutors see them: area only, no student name or location.',
  public_reviews: 'Reviews per tutor, without who wrote them.',
};

const FUNCTIONS: Record<string, string> = {
  handle_new_user: 'Runs when someone signs up: creates their profile (role and name from signup) and the student or tutor details row.',
  owns_post: 'Helper for security rules: is this my request?',
  applied_to_post: 'Helper for security rules: did I apply to / get invited to this request?',
  post_is_open: 'Helper for security rules: is this request still open?',
  is_party: 'Helper for security rules: am I one of the two people in this application?',
  can_chat: 'Helper for security rules: may I send a message in this application (pending or accepted)?',
  can_review: 'Helper for security rules: am I the student of an accepted application?',
  is_connected: 'Helper for security rules: do I have an accepted application with this person? (unlocks phone numbers)',
  accept_application: 'Accept a pending application or invitation. Only the person who did NOT start it may. Closes the request and declines the others.',
  reject_application: 'Decline a pending application or invitation (only the person who did not start it).',
  withdraw_application: 'Take back an application or invitation you started.',
  close_post: 'A student closes their own request; anyone still waiting is marked not selected.',
  pt: 'Internal: builds a map point from a latitude and longitude.',
  budget_fit: 'Internal: do a request budget and a tutor fee overlap?',
  match_score: 'Internal: the 0–100 score (subjects 35, distance 25, budget 20, verified 10, rating 10).',
  match_reasons: 'Internal: the plain-words reasons shown next to a score.',
  set_my_location: 'Share my exact location on the map (only my own row; must be inside Bangladesh).',
  hide_my_location: 'Stop sharing and delete my stored location.',
  set_post_location: 'Attach (or clear) the exact tutoring place on my own request.',
  map_for_me: 'The map and matching: tutors for a student, requests for a tutor, each with a score, reasons and distance. The only way to read locations.',
  is_admin: 'Is the signed-in person an admin? Used by the security rules.',
  review_verification: 'Admin approves or rejects a verification request. Approving gives the tutor the verified badge. The only way is_verified changes.',
  admin_verification_queue: 'Admin: the verification requests waiting for a decision.',
  schedule_class: 'Either person schedules a class once the tutor is accepted. Refuses past times, overlaps with another class of the tutor, and a second demo class.',
  start_class: 'The student starts the class and gets a 4-digit code (shown once; only its hash is stored). Allowed from 30 minutes before to an hour after.',
  check_in: 'The tutor enters the code. A wrong code is counted and remembered; after 5 wrong codes it stops working until the student shows a new one.',
  complete_class: 'The student confirms the class is finished (the tutor can only do so 2 hours after it was due to end).',
  cancel_class: 'Either person cancels a class nobody has checked in to.',
  notify: 'Internal: writes one notification (message notices for the same conversation are merged).',
  display_name: 'Internal: a person\'s name for notification text.',
  dhaka_label: 'Internal: formats a time as Dhaka time for notification text.',
  on_application_change: 'Trigger: notifies about new applications/invitations and when they are accepted, declined, filled or withdrawn.',
  on_message: 'Trigger: notifies the other person of a new message (not the first message of an invitation, which already notified them).',
  on_agreement_change: 'Trigger: notifies about proposed, accepted, declined and ended agreements.',
  on_class_change: 'Trigger: notifies the other person when someone schedules or cancels a class (not the automatic agreement calendar).',
  on_verification_reviewed: 'Trigger: tells the tutor the verification result.',
  on_review: 'Trigger: tells the tutor about a new review.',
  mark_notifications_read: 'Marks the signed-in person\'s notifications read: all, or those linking to one page. Clears their read notices older than 90 days.',
  is_active_user: 'Internal: true unless the account is suspended or deleted.',
  is_blocked_between: 'Internal: true if either person blocked the other.',
  block_user: 'Block a person (no contact either way until unblocked).',
  unblock_user: 'Remove a block you made.',
  report_user: 'Report a person with a reason (one open report per person you report, 10 a day). Admins are notified.',
  admin_reports: 'Admin: open reports with both names and how often the person was reported before.',
  resolve_report: 'Admin: close a report as resolved or dismissed, with a note.',
  admin_set_suspended: 'Admin: suspend (with a reason the person sees) or lift a suspension. Suspending hides the tutor and closes the student\'s open requests.',
  admin_suspended_users: 'Admin: list of suspended accounts.',
  admin_recent_reviews: 'Admin: the latest 30 reviews, to spot abusive ones.',
  admin_set_review_hidden: 'Admin: hide or show a review (hidden reviews are not shown or counted).',
  admin_stats: 'Admin: counts of students, tutors, open requests, active tuitions, classes held, open reports, suspended accounts.',
  guard_actor: 'Internal: refuses suspended accounts and actions faster than the limit.',
  guard_post: 'Trigger: at most 10 new requests a day; suspended students cannot post.',
  guard_application: 'Trigger: no applications/invitations between blocked or unavailable people; at most 30 a day.',
  guard_message: 'Trigger: no messages between blocked people or to a removed account; at most 30 per 10 minutes.',
  guard_agreement: 'Trigger: no terms between blocked people; at most 20 proposals a day.',
  guard_review: 'Trigger: suspended accounts cannot review.',
  delete_my_account: 'Deletes the signed-in person\'s account: ends agreements (the other person is told), withdraws pending things, wipes personal data and messages, keeps the shared class and fee history under "Deleted user". The server then retires the login.',
  month_label: 'Internal: "December 2026" for notification text.',
  record_fee_payment: 'Student marks a month paid (waits for the tutor) or the tutor records it received (settled). Months from the agreement start to next month, or to the month it ended.',
  confirm_fee_payment: 'The tutor answers a payment the student marked: received (settled) or not received (the student can mark it again). Notifies the student.',
  propose_agreement: 'Either person proposes terms once the tutor is accepted (replacing a proposal still waiting). Checks fee, days, time, length and start date.',
  respond_agreement: 'The OTHER person accepts (agreement becomes active and its classes for the next 4 weeks are created) or declines.',
  end_agreement: 'Either person ends an active agreement with a reason (future classes are cancelled), or the proposer takes back a waiting proposal.',
  sync_agreement_classes: 'Internal: creates the next 4 weeks of classes for an active agreement, skipping past times, existing or cancelled slots and clashes with the tutor\'s other classes.',
  sync_my_agreement_classes: 'Tops up the calendar of every active agreement the signed-in person is part of. Called when the chat or classes page opens.',
  set_emergency_contact: 'Save my emergency contact (name and phone).',
  my_emergency_contact: 'My own emergency contact. Returns only the caller\'s own.',
  start_sos: 'Raise an SOS with a first position (inside Bangladesh). Pressing again does not create a second alert.',
  add_sos_ping: 'Add a position to my active alert (at most one every 4 seconds).',
  resolve_sos: 'Close an alert: the person ("I am safe") or an admin.',
  my_active_sos: 'Do I have an active alert? (so the SOS bar survives moving between pages)',
  admin_sos_feed: 'Admin: active alerts and those closed in the last 24 hours, with name, phone, emergency contact and last position.',
  admin_alert_trail: 'Admin: the path of positions of one alert.',
  invite_tutor: 'A student invites a tutor to one of their open requests, with a first message.',
};

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set.');
  const sql = postgres(url, { max: 1, prepare: false });
  try {
    const cols = await sql<{ t: string; c: string; type: string; req: boolean; def: string | null }[]>`
      select c.table_name t, c.column_name c,
             case when c.data_type = 'ARRAY' then replace(c.udt_name, '_', '') || '[]'
                  when c.data_type = 'USER-DEFINED' then c.udt_name else c.data_type end as type,
             c.is_nullable = 'NO' and c.column_default is null as req, c.column_default def
      from information_schema.columns c
      join pg_tables t on t.schemaname = c.table_schema and t.tablename = c.table_name
      where c.table_schema = 'app' order by c.table_name, c.ordinal_position`;
    const pks = new Set((await sql<{ t: string; c: string }[]>`
      select kcu.table_name t, kcu.column_name c from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
      where tc.table_schema = 'app' and tc.constraint_type = 'PRIMARY KEY'`).map((r) => `${r.t}.${r.c}`));
    const fks = await sql<{ t: string; c: string; ref_t: string; ref_c: string }[]>`
      select cl.relname t, a.attname c, rt.relname ref_t, ra.attname ref_c
      from pg_constraint k
      join pg_class cl on cl.oid = k.conrelid join pg_namespace n on n.oid = cl.relnamespace
      join pg_class rt on rt.oid = k.confrelid
      join unnest(k.conkey) with ordinality ck(attnum, ord) on true
      join unnest(k.confkey) with ordinality rk(attnum, ord) on rk.ord = ck.ord
      join pg_attribute a on a.attrelid = k.conrelid and a.attnum = ck.attnum
      join pg_attribute ra on ra.attrelid = k.confrelid and ra.attnum = rk.attnum
      where k.contype = 'f' and n.nspname = 'app' and a.attname <> 'role' order by 1, 2`;
    const views = (await sql<{ v: string }[]>`select viewname v from pg_views where schemaname = 'app' order by 1`).map((r) => r.v);
    const fns = (await sql<{ f: string; a: string }[]>`
      select p.proname f, pg_get_function_identity_arguments(p.oid) a from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'app' and p.prokind = 'f' order by 1`);

    const tables = [...new Set(cols.map((c) => c.t))];
    const missing = [
      ...tables.filter((t) => !TABLES[t]).map((t) => `table ${t}`),
      ...views.filter((v) => !VIEWS[v]).map((v) => `view ${v}`),
      ...[...new Set(fns.map((f) => f.f))].filter((f) => !FUNCTIONS[f]).map((f) => `function ${f}`),
    ];
    if (missing.length) throw new Error('Add a description in db/scripts/docs.ts for: ' + missing.join(', '));

    const er = [
      'erDiagram',
      ...fks.filter((f) => f.ref_t !== 'users').map((f) => `  ${f.ref_t.toUpperCase()} ||--o{ ${f.t.toUpperCase()} : "${f.c}"`),
    ].filter((v, i, a) => a.indexOf(v) === i).join('\n');

    let md = `# ScholarGrid database

> Generated from the live database by \`npm run db:docs\`. Do not edit by hand.

## Where are the tables?

They are in a database section (a *schema*) called **\`app\`**, not Supabase's default \`public\`.
In the Supabase dashboard open **Table Editor**, and in the schema dropdown at the top-left choose **\`app\`**:
all ${tables.length} tables, their columns and the data appear there.

(\`auth.users\` is Supabase's own login table; every \`app.profiles\` row has the same id as a login.)

## How the tables connect

An arrow reads "one … has many …". Open it in any Markdown viewer that supports Mermaid (GitHub does).

\`\`\`mermaid
${er}
\`\`\`

The whole app in one line: **a student posts a request (\`tuition_posts\`) → a tutor applies, or the student invites a tutor (\`applications\`) → they chat (\`messages\`) → whoever did not start it accepts → phone numbers unlock → they agree terms (\`agreements\`), which put the weekly classes on the calendar (\`class_sessions\`) → the student leaves a review (\`reviews\`).**

## Privacy rules built into the database

- Phone numbers are readable only by the owner and by the other side of an **accepted** application.
- Exact locations (\`profiles.location\`, \`tuition_posts.location\`) cannot be read by anyone directly. They are saved only when the user chooses to share, and the only way out is \`map_for_me()\` (signed-in users only).
- \`profiles.role\`, \`tutor_details.is_verified\` and \`applications.status\` cannot be written by users; they change only through the functions below.
- These rules are tested by \`npm run db:test\` (every rule acts as a real student, tutor and signed-out visitor).

## Tables
`;
    for (const t of tables) {
      md += `\n### \`${t}\`\n\n${TABLES[t]}\n\n| Column | Type | Required | Notes |\n| --- | --- | --- | --- |\n`;
      for (const c of cols.filter((x) => x.t === t)) {
        const ref = fks.find((f) => f.t === t && f.c === c.c && f.ref_t !== 'users');
        const note = [pks.has(`${t}.${c.c}`) ? 'primary key' : '', ref ? `links to \`${ref.ref_t}.${ref.ref_c}\`` : '', COLUMN_NOTES[`${t}.${c.c}`] ?? ''].filter(Boolean).join('. ');
        md += `| \`${c.c}\` | ${c.type} | ${c.req ? 'yes' : ''} | ${note} |\n`;
      }
    }
    md += `\n## Views (safe read-only lists)\n\n${views.map((v) => `- **\`${v}\`**: ${VIEWS[v]}`).join('\n')}\n`;
    md += `\n## Functions (the only way to change protected things)\n\n${[...new Set(fns.map((f) => f.f))].map((f) => `- **\`${f}\`**: ${FUNCTIONS[f]}`).join('\n')}\n`;
    md += `\n## Changing the database\n\nThe database is defined by \`db/sql/01–03\` plus the ordered files in \`db/sql/migrations/\`.\n\n- \`npm run db:migrate\`: apply new migrations to the existing database (never deletes data).\n- \`npm run db:test\`: access rules, TypeScript mirror, and "a fresh build equals production".\n- \`npm run db:docs\`: regenerate this file.\n`;

    writeFileSync('docs/database.md', md);
    console.log(`docs/database.md written: ${tables.length} tables, ${views.length} views, ${new Set(fns.map((f) => f.f)).size} functions.`);
  } finally {
    await sql.end();
  }
}

main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
