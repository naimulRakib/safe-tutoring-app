# ScholarGrid database

> Generated from the live database by `npm run db:docs`. Do not edit by hand.

## Where are the tables?

They are in a database section (a *schema*) called **`app`**, not Supabase's default `public`.
In the Supabase dashboard open **Table Editor**, and in the schema dropdown at the top-left choose **`app`**:
all 21 tables, their columns and the data appear there.

(`auth.users` is Supabase's own login table; every `app.profiles` row has the same id as a login.)

## How the tables connect

An arrow reads "one … has many …". Open it in any Markdown viewer that supports Mermaid (GitHub does).

```mermaid
erDiagram
  APPLICATIONS ||--o{ AGREEMENTS : "application_id"
  PROFILES ||--o{ AGREEMENTS : "ended_by"
  PROFILES ||--o{ AGREEMENTS : "proposed_by"
  PROFILES ||--o{ AGREEMENTS : "student_id"
  APPLICATIONS ||--o{ AGREEMENTS : "tutor_id"
  TUITION_POSTS ||--o{ APPLICATIONS : "post_id"
  TUTOR_DETAILS ||--o{ APPLICATIONS : "tutor_id"
  PROFILES ||--o{ BLOCKS : "blocked_id"
  PROFILES ||--o{ BLOCKS : "blocker_id"
  AGREEMENTS ||--o{ CLASS_SESSIONS : "agreement_id"
  APPLICATIONS ||--o{ CLASS_SESSIONS : "application_id"
  PROFILES ||--o{ CLASS_SESSIONS : "created_by"
  APPLICATIONS ||--o{ CLASS_SESSIONS : "tutor_id"
  AGREEMENTS ||--o{ FEE_PAYMENTS : "agreement_id"
  PROFILES ||--o{ FEE_PAYMENTS : "marked_by"
  APPLICATIONS ||--o{ MESSAGES : "application_id"
  PROFILES ||--o{ MESSAGES : "sender_id"
  PROFILES ||--o{ NOTIFICATIONS : "user_id"
  TUITION_POSTS ||--o{ POST_SUBJECTS : "post_id"
  SUBJECTS ||--o{ POST_SUBJECTS : "subject_id"
  AREAS ||--o{ PROFILES : "area_id"
  APPLICATIONS ||--o{ REPORTS : "application_id"
  PROFILES ||--o{ REPORTS : "reported_id"
  PROFILES ||--o{ REPORTS : "reporter_id"
  PROFILES ||--o{ REPORTS : "resolved_by"
  APPLICATIONS ||--o{ REVIEWS : "application_id"
  PROFILES ||--o{ REVIEWS : "hidden_by"
  PROFILES ||--o{ SAFETY_ALERTS : "resolved_by"
  CLASS_SESSIONS ||--o{ SAFETY_ALERTS : "session_id"
  PROFILES ||--o{ SAFETY_ALERTS : "user_id"
  SAFETY_ALERTS ||--o{ SAFETY_PINGS : "alert_id"
  PROFILES ||--o{ STUDENT_DETAILS : "profile_id"
  AREAS ||--o{ TUITION_POSTS : "area_id"
  STUDENT_DETAILS ||--o{ TUITION_POSTS : "student_id"
  PROFILES ||--o{ TUTOR_DETAILS : "profile_id"
  SUBJECTS ||--o{ TUTOR_SUBJECTS : "subject_id"
  TUTOR_DETAILS ||--o{ TUTOR_SUBJECTS : "tutor_id"
  PROFILES ||--o{ VERIFICATION_REQUESTS : "reviewed_by"
  TUTOR_DETAILS ||--o{ VERIFICATION_REQUESTS : "tutor_id"
```

The whole app in one line: **a student posts a request (`tuition_posts`) → a tutor applies, or the student invites a tutor (`applications`) → they chat (`messages`) → whoever did not start it accepts → phone numbers unlock → they agree terms (`agreements`), which put the weekly classes on the calendar (`class_sessions`) → the student leaves a review (`reviews`).**

## Privacy rules built into the database

- Phone numbers are readable only by the owner and by the other side of an **accepted** application.
- Exact locations (`profiles.location`, `tuition_posts.location`) cannot be read by anyone directly. They are saved only when the user chooses to share, and the only way out is `map_for_me()` (signed-in users only).
- `profiles.role`, `tutor_details.is_verified` and `applications.status` cannot be written by users; they change only through the functions below.
- These rules are tested by `npm run db:test` (every rule acts as a real student, tutor and signed-out visitor).

## Tables

### `agreements`

The tuition agreement between an accepted tutor and the student: monthly fee, days of the week, class time (Dhaka), length and start date. Proposed by either person, accepted or declined by the other; a new proposal replaces a waiting one. Active agreements put their weekly classes on the calendar automatically.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | uuid |  | primary key |
| `application_id` | uuid | yes | links to `applications.id` |
| `tutor_id` | uuid | yes | links to `applications.tutor_id` |
| `student_id` | uuid | yes | links to `profiles.id` |
| `monthly_fee` | integer | yes |  |
| `days` | int2[] | yes | Days of the week the classes happen, 0 = Sunday ... 6 = Saturday. |
| `class_time` | time without time zone | yes | Time of day of the class, Dhaka local time. |
| `duration_minutes` | smallint | yes |  |
| `start_date` | date | yes |  |
| `notes` | text |  |  |
| `status` | agreement_status |  | proposed (waiting for the other person), active, declined, withdrawn (taken back or replaced by new terms) or ended. At most one proposed or active per application. |
| `proposed_by` | uuid | yes | links to `profiles.id` |
| `created_at` | timestamp with time zone |  |  |
| `responded_at` | timestamp with time zone |  |  |
| `ended_at` | timestamp with time zone |  |  |
| `ended_by` | uuid |  | links to `profiles.id` |
| `end_reason` | text |  |  |

### `applications`

The link between a request and a tutor. Created when a tutor applies OR a student invites a tutor (see initiated_by). The one who did not start it accepts or declines.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | uuid |  | primary key |
| `post_id` | uuid | yes | links to `tuition_posts.id` |
| `tutor_id` | uuid | yes | links to `tutor_details.profile_id` |
| `message` | text |  |  |
| `status` | application_status |  | pending, accepted, rejected or withdrawn. Changes only through the accept / reject / withdraw functions. |
| `created_at` | timestamp with time zone |  |  |
| `initiated_by` | initiator |  | tutor = the tutor applied (the student answers). student = the student invited the tutor (the tutor answers). |

### `areas`

The 48 Dhaka areas, each with its centre point (lat/lng). Used for "my area" and for placing people on the map when they have not shared an exact location.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | smallint | yes | primary key |
| `name_en` | text | yes |  |
| `name_bn` | text |  |  |
| `lat` | double precision | yes | Centre of the area, used as a fallback map position. |
| `lng` | double precision | yes | Centre of the area, used as a fallback map position. |

### `blocks`

Who blocked whom. While a block exists in either direction there are no messages, applications, invitations or new terms between the two. Each person sees only the blocks they made.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `blocker_id` | uuid | yes | primary key. links to `profiles.id` |
| `blocked_id` | uuid | yes | primary key. links to `profiles.id` |
| `created_at` | timestamp with time zone |  |  |

### `class_sessions`

A scheduled class between a tutor and a student (after the tutor was accepted): time, length, demo or regular, and its status. Attendance is proved by a 4-digit code the student shows and the tutor types; only a hash of the code is stored.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | uuid |  | primary key |
| `application_id` | uuid | yes | links to `applications.id` |
| `tutor_id` | uuid | yes | links to `applications.tutor_id`. The tutor of the application; no two active classes of one tutor can overlap. |
| `scheduled_at` | timestamp with time zone | yes |  |
| `ends_at` | timestamp with time zone | yes |  |
| `duration_minutes` | smallint | yes |  |
| `kind` | session_kind |  |  |
| `status` | session_status |  | scheduled, in_progress (student started it), completed or cancelled. Changes only through the class functions. "Missed" is worked out when shown (scheduled and already over). |
| `code_hash` | text |  | Hash of the check-in code (never the code itself). Not readable by users. |
| `code_attempts` | smallint |  | Wrong codes entered so far; after 5 the code stops working. Not readable by users. |
| `started_at` | timestamp with time zone |  |  |
| `checked_in_at` | timestamp with time zone |  |  |
| `completed_at` | timestamp with time zone |  |  |
| `created_by` | uuid | yes | links to `profiles.id` |
| `created_at` | timestamp with time zone |  |  |
| `agreement_id` | uuid |  | links to `agreements.id`. The agreement that put this class on the calendar, if any. |

### `fee_payments`

Monthly fee record of an agreement (no money moves through the app). The student marks a month paid with amount and method; the tutor confirms or says not received; the tutor can also record a payment directly. A confirmed month is settled for good. One row per agreement per month.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | uuid |  | primary key |
| `agreement_id` | uuid | yes | links to `agreements.id` |
| `month` | date | yes |  |
| `amount` | integer | yes |  |
| `method` | payment_method | yes |  |
| `note` | text |  |  |
| `status` | payment_status | yes |  |
| `marked_by` | uuid | yes | links to `profiles.id` |
| `marked_at` | timestamp with time zone |  |  |
| `answered_at` | timestamp with time zone |  |  |

### `messages`

Chat messages. Every message belongs to one application, so only the two people involved can see it.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | uuid |  | primary key |
| `application_id` | uuid | yes | links to `applications.id` |
| `sender_id` | uuid | yes | links to `profiles.id` |
| `body` | text | yes |  |
| `created_at` | timestamp with time zone |  |  |

### `notifications`

In-app notices ("Rahim applied", "terms accepted", "new message"...). Written ONLY by database triggers, so every change notifies the same way and nobody can fake one; each person reads their own and marks them read. One unread message notice per conversation, refreshed by later messages.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | bigint | yes | primary key |
| `user_id` | uuid | yes | links to `profiles.id` |
| `kind` | text | yes |  |
| `title` | text | yes |  |
| `body` | text |  |  |
| `link` | text | yes |  |
| `ref_id` | uuid |  |  |
| `created_at` | timestamp with time zone |  |  |
| `read_at` | timestamp with time zone |  |  |

### `post_subjects`

Which subjects each request needs (many-to-many between requests and subjects).

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `post_id` | uuid | yes | primary key. links to `tuition_posts.id` |
| `subject_id` | smallint | yes | primary key. links to `subjects.id` |

### `profiles`

One row per account (same id as the Supabase login). Holds the name, phone, area and role. A tutor row and a student row both live here; the role cannot be changed.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | uuid | yes | primary key. Same id as the login in Supabase Auth. |
| `role` | user_role | yes | student or tutor. Chosen at signup, fixed afterwards. Users cannot write this column. |
| `full_name` | text |  |  |
| `phone` | text |  | Private. Only the person themselves, or someone they have an ACCEPTED application with, can read it. |
| `gender` | gender |  |  |
| `area_id` | smallint |  | links to `areas.id` |
| `avatar_url` | text |  |  |
| `created_at` | timestamp with time zone |  |  |
| `location` | geography |  | Exact GPS point, only if the user chose "Share my location". Nobody can read this column directly; it is only returned by map_for_me(). |
| `show_on_map` | boolean |  | The consent switch for the location above. Users cannot set it directly, only through set_my_location() / hide_my_location(). |
| `location_updated_at` | timestamp with time zone |  | When the location was last shared. |
| `is_admin` | boolean |  | Admins can review tutor documents and see SOS alerts. Nobody can set this through the app; the owner runs `npm run admin:grant -- email`. |
| `emergency_name` | text |  | Private: someone to reach if the person presses SOS. Not readable by anyone, only through my_emergency_contact() and the admin SOS feed. |
| `emergency_phone` | text |  | Private, see emergency_name. |
| `suspended_at` | timestamp with time zone |  |  |
| `suspended_reason` | text |  |  |
| `deleted_at` | timestamp with time zone |  |  |

### `reports`

A report about a person (harassment, fake profile, scam, inappropriate, no-show, other), optionally tied to a conversation. The reporter and admins can read it; the reported person cannot. Admins resolve or dismiss it.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | uuid |  | primary key |
| `reporter_id` | uuid | yes | links to `profiles.id` |
| `reported_id` | uuid | yes | links to `profiles.id` |
| `application_id` | uuid |  | links to `applications.id` |
| `reason` | report_reason | yes |  |
| `details` | text |  |  |
| `status` | report_status |  |  |
| `created_at` | timestamp with time zone |  |  |
| `resolved_by` | uuid |  | links to `profiles.id` |
| `resolved_at` | timestamp with time zone |  |  |
| `admin_note` | text |  |  |

### `reviews`

A student's rating (1–5) and comment for a tutor, written after accepting. One review per application, and it cannot be edited.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | uuid |  | primary key |
| `application_id` | uuid | yes | links to `applications.id` |
| `rating` | smallint | yes | 1 to 5. |
| `comment` | text |  |  |
| `created_at` | timestamp with time zone |  |  |
| `hidden_at` | timestamp with time zone |  |  |
| `hidden_by` | uuid |  | links to `profiles.id` |

### `safety_alerts`

An SOS raised by a signed-in person: who, when, whether it is still active, and who closed it. One active alert per person.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | uuid |  | primary key |
| `user_id` | uuid | yes | links to `profiles.id` |
| `session_id` | uuid |  | links to `class_sessions.id` |
| `status` | alert_status |  | active or resolved. |
| `note` | text |  |  |
| `created_at` | timestamp with time zone |  |  |
| `resolved_at` | timestamp with time zone |  |  |
| `resolved_by` | uuid |  | links to `profiles.id` |

### `safety_pings`

The positions sent while an SOS is active (a new one every few seconds). Nobody can read this table directly; admins use admin_alert_trail().

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | bigint | yes | primary key |
| `alert_id` | uuid | yes | links to `safety_alerts.id` |
| `location` | geography | yes |  |
| `recorded_at` | timestamp with time zone |  |  |

### `schema_migrations`

Bookkeeping: which database migrations have been applied (db/sql/migrations).

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text | yes | primary key |
| `sha256` | text | yes |  |
| `applied_at` | timestamp with time zone |  |  |

### `student_details`

Extra fields only students have: class, curriculum, school. Exists only for profiles whose role is student.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | uuid | yes | primary key. links to `profiles.id` |
| `role` | user_role |  |  |
| `class_level` | class_level |  |  |
| `curriculum` | curriculum |  |  |
| `institution` | text |  |  |

### `subjects`

The subjects that can be taught or requested (Mathematics, Physics, …), in English and Bangla.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | smallint | yes | primary key |
| `name_en` | text | yes |  |
| `name_bn` | text |  |  |

### `tuition_posts`

A student's request for a tutor: what class, which area, days per week, budget, preferred tutor gender.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | uuid |  | primary key |
| `student_id` | uuid | yes | links to `student_details.profile_id` |
| `title` | text | yes |  |
| `area_id` | smallint | yes | links to `areas.id` |
| `class_level` | class_level | yes |  |
| `days_per_week` | smallint | yes |  |
| `budget_min` | integer |  |  |
| `budget_max` | integer |  |  |
| `tutor_gender` | gender |  |  |
| `details` | text |  |  |
| `status` | post_status |  | open or closed. Changes only through accept_application / close_post. |
| `created_at` | timestamp with time zone |  |  |
| `location` | geography |  | Optional exact tutoring place, only if the student chose to attach it. Not readable directly; otherwise tutors only see the area. |

### `tutor_details`

Extra fields only tutors have: university, bio, experience, fee range, availability, and the verified badge. Exists only for profiles whose role is tutor.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | uuid | yes | primary key. links to `profiles.id` |
| `role` | user_role |  |  |
| `institution` | text |  |  |
| `bio` | text |  |  |
| `experience_years` | smallint |  |  |
| `rate_min` | integer |  |  |
| `rate_max` | integer |  |  |
| `is_verified` | boolean |  | The verified badge. Users cannot set this themselves. |
| `is_available` | boolean |  | False hides the tutor from the map and from matching (existing conversations continue). |

### `tutor_subjects`

Which subjects each tutor teaches (many-to-many between tutors and subjects).

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `tutor_id` | uuid | yes | primary key. links to `tutor_details.profile_id` |
| `subject_id` | smallint | yes | primary key. links to `subjects.id` |

### `verification_requests`

A tutor's request to be verified: which kind of document, where the file is (in the private "verification" storage bucket), and the admin's decision and reason. One waiting request per tutor.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | uuid |  | primary key |
| `tutor_id` | uuid | yes | links to `tutor_details.profile_id` |
| `kind` | verification_kind | yes |  |
| `document_path` | text | yes | File path in the private "verification" bucket; must be inside the tutor's own folder. |
| `status` | verification_status |  | pending, approved or rejected. Changes only through review_verification() (admins). |
| `note` | text |  |  |
| `created_at` | timestamp with time zone |  |  |
| `reviewed_by` | uuid |  | links to `profiles.id` |
| `reviewed_at` | timestamp with time zone |  |  |

## Views (safe read-only lists)

- **`open_posts`**: Open requests as tutors see them: area only, no student name or location.
- **`public_reviews`**: Reviews per tutor, without who wrote them.
- **`public_tutors`**: The tutor list anyone can see (even signed-out). Never includes a phone number or any location.

## Functions (the only way to change protected things)

- **`accept_application`**: Accept a pending application or invitation. Only the person who did NOT start it may. Closes the request and declines the others.
- **`add_sos_ping`**: Add a position to my active alert (at most one every 4 seconds).
- **`admin_alert_trail`**: Admin: the path of positions of one alert.
- **`admin_recent_reviews`**: Admin: the latest 30 reviews, to spot abusive ones.
- **`admin_reports`**: Admin: open reports with both names and how often the person was reported before.
- **`admin_set_review_hidden`**: Admin: hide or show a review (hidden reviews are not shown or counted).
- **`admin_set_suspended`**: Admin: suspend (with a reason the person sees) or lift a suspension. Suspending hides the tutor and closes the student's open requests.
- **`admin_sos_feed`**: Admin: active alerts and those closed in the last 24 hours, with name, phone, emergency contact and last position.
- **`admin_stats`**: Admin: counts of students, tutors, open requests, active tuitions, classes held, open reports, suspended accounts.
- **`admin_suspended_users`**: Admin: list of suspended accounts.
- **`admin_verification_queue`**: Admin: the verification requests waiting for a decision.
- **`applied_to_post`**: Helper for security rules: did I apply to / get invited to this request?
- **`block_user`**: Block a person (no contact either way until unblocked).
- **`budget_fit`**: Internal: do a request budget and a tutor fee overlap?
- **`can_chat`**: Helper for security rules: may I send a message in this application (pending or accepted)?
- **`can_review`**: Helper for security rules: am I the student of an accepted application?
- **`cancel_class`**: Either person cancels a class nobody has checked in to.
- **`check_in`**: The tutor enters the code. A wrong code is counted and remembered; after 5 wrong codes it stops working until the student shows a new one.
- **`close_post`**: A student closes their own request; anyone still waiting is marked not selected.
- **`complete_class`**: The student confirms the class is finished (the tutor can only do so 2 hours after it was due to end).
- **`confirm_fee_payment`**: The tutor answers a payment the student marked: received (settled) or not received (the student can mark it again). Notifies the student.
- **`delete_my_account`**: Deletes the signed-in person's account: ends agreements (the other person is told), withdraws pending things, wipes personal data and messages, keeps the shared class and fee history under "Deleted user". The server then retires the login.
- **`dhaka_label`**: Internal: formats a time as Dhaka time for notification text.
- **`display_name`**: Internal: a person's name for notification text.
- **`end_agreement`**: Either person ends an active agreement with a reason (future classes are cancelled), or the proposer takes back a waiting proposal.
- **`guard_actor`**: Internal: refuses suspended accounts and actions faster than the limit.
- **`guard_agreement`**: Trigger: no terms between blocked people; at most 20 proposals a day.
- **`guard_application`**: Trigger: no applications/invitations between blocked or unavailable people; at most 30 a day.
- **`guard_message`**: Trigger: no messages between blocked people or to a removed account; at most 30 per 10 minutes.
- **`guard_post`**: Trigger: at most 10 new requests a day; suspended students cannot post.
- **`guard_review`**: Trigger: suspended accounts cannot review.
- **`handle_new_user`**: Runs when someone signs up: creates their profile (role and name from signup) and the student or tutor details row.
- **`hide_my_location`**: Stop sharing and delete my stored location.
- **`invite_tutor`**: A student invites a tutor to one of their open requests, with a first message.
- **`is_active_user`**: Internal: true unless the account is suspended or deleted.
- **`is_admin`**: Is the signed-in person an admin? Used by the security rules.
- **`is_blocked_between`**: Internal: true if either person blocked the other.
- **`is_connected`**: Helper for security rules: do I have an accepted application with this person? (unlocks phone numbers)
- **`is_party`**: Helper for security rules: am I one of the two people in this application?
- **`map_for_me`**: The map and matching: tutors for a student, requests for a tutor, each with a score, reasons and distance. The only way to read locations.
- **`mark_notifications_read`**: Marks the signed-in person's notifications read: all, or those linking to one page. Clears their read notices older than 90 days.
- **`match_reasons`**: Internal: the plain-words reasons shown next to a score.
- **`match_score`**: Internal: the 0–100 score (subjects 35, distance 25, budget 20, verified 10, rating 10).
- **`month_label`**: Internal: "December 2026" for notification text.
- **`my_active_sos`**: Do I have an active alert? (so the SOS bar survives moving between pages)
- **`my_emergency_contact`**: My own emergency contact. Returns only the caller's own.
- **`notify`**: Internal: writes one notification (message notices for the same conversation are merged).
- **`on_agreement_change`**: Trigger: notifies about proposed, accepted, declined and ended agreements.
- **`on_application_change`**: Trigger: notifies about new applications/invitations and when they are accepted, declined, filled or withdrawn.
- **`on_class_change`**: Trigger: notifies the other person when someone schedules or cancels a class (not the automatic agreement calendar).
- **`on_message`**: Trigger: notifies the other person of a new message (not the first message of an invitation, which already notified them).
- **`on_review`**: Trigger: tells the tutor about a new review.
- **`on_verification_reviewed`**: Trigger: tells the tutor the verification result.
- **`owns_post`**: Helper for security rules: is this my request?
- **`post_is_open`**: Helper for security rules: is this request still open?
- **`propose_agreement`**: Either person proposes terms once the tutor is accepted (replacing a proposal still waiting). Checks fee, days, time, length and start date.
- **`pt`**: Internal: builds a map point from a latitude and longitude.
- **`record_fee_payment`**: Student marks a month paid (waits for the tutor) or the tutor records it received (settled). Months from the agreement start to next month, or to the month it ended.
- **`reject_application`**: Decline a pending application or invitation (only the person who did not start it).
- **`report_user`**: Report a person with a reason (one open report per person you report, 10 a day). Admins are notified.
- **`resolve_report`**: Admin: close a report as resolved or dismissed, with a note.
- **`resolve_sos`**: Close an alert: the person ("I am safe") or an admin.
- **`respond_agreement`**: The OTHER person accepts (agreement becomes active and its classes for the next 4 weeks are created) or declines.
- **`review_verification`**: Admin approves or rejects a verification request. Approving gives the tutor the verified badge. The only way is_verified changes.
- **`schedule_class`**: Either person schedules a class once the tutor is accepted. Refuses past times, overlaps with another class of the tutor, and a second demo class.
- **`set_emergency_contact`**: Save my emergency contact (name and phone).
- **`set_my_location`**: Share my exact location on the map (only my own row; must be inside Bangladesh).
- **`set_post_location`**: Attach (or clear) the exact tutoring place on my own request.
- **`start_class`**: The student starts the class and gets a 4-digit code (shown once; only its hash is stored). Allowed from 30 minutes before to an hour after.
- **`start_sos`**: Raise an SOS with a first position (inside Bangladesh). Pressing again does not create a second alert.
- **`sync_agreement_classes`**: Internal: creates the next 4 weeks of classes for an active agreement, skipping past times, existing or cancelled slots and clashes with the tutor's other classes.
- **`sync_my_agreement_classes`**: Tops up the calendar of every active agreement the signed-in person is part of. Called when the chat or classes page opens.
- **`unblock_user`**: Remove a block you made.
- **`withdraw_application`**: Take back an application or invitation you started.

## Changing the database

The database is defined by `db/sql/01–03` plus the ordered files in `db/sql/migrations/`.

- `npm run db:migrate`: apply new migrations to the existing database (never deletes data).
- `npm run db:test`: access rules, TypeScript mirror, and "a fresh build equals production".
- `npm run db:docs`: regenerate this file.
