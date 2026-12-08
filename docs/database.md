# ScholarGrid database

> Generated from the live database by `npm run db:docs`. Do not edit by hand.

## Where are the tables?

They are in a database section (a *schema*) called **`app`**, not Supabase's default `public`.
In the Supabase dashboard open **Table Editor**, and in the schema dropdown at the top-left choose **`app`**:
all 12 tables, their columns and the data appear there.

(`auth.users` is Supabase's own login table; every `app.profiles` row has the same id as a login.)

## How the tables connect

An arrow reads "one … has many …". Open it in any Markdown viewer that supports Mermaid (GitHub does).

```mermaid
erDiagram
  TUITION_POSTS ||--o{ APPLICATIONS : "post_id"
  TUTOR_DETAILS ||--o{ APPLICATIONS : "tutor_id"
  APPLICATIONS ||--o{ MESSAGES : "application_id"
  PROFILES ||--o{ MESSAGES : "sender_id"
  TUITION_POSTS ||--o{ POST_SUBJECTS : "post_id"
  SUBJECTS ||--o{ POST_SUBJECTS : "subject_id"
  AREAS ||--o{ PROFILES : "area_id"
  APPLICATIONS ||--o{ REVIEWS : "application_id"
  PROFILES ||--o{ STUDENT_DETAILS : "profile_id"
  AREAS ||--o{ TUITION_POSTS : "area_id"
  STUDENT_DETAILS ||--o{ TUITION_POSTS : "student_id"
  PROFILES ||--o{ TUTOR_DETAILS : "profile_id"
  SUBJECTS ||--o{ TUTOR_SUBJECTS : "subject_id"
  TUTOR_DETAILS ||--o{ TUTOR_SUBJECTS : "tutor_id"
```

The whole app in one line: **a student posts a request (`tuition_posts`) → a tutor applies, or the student invites a tutor (`applications`) → they chat (`messages`) → whoever did not start it accepts → phone numbers unlock → the student leaves a review (`reviews`).**

## Privacy rules built into the database

- Phone numbers are readable only by the owner and by the other side of an **accepted** application.
- Exact locations (`profiles.location`, `tuition_posts.location`) cannot be read by anyone directly. They are saved only when the user chooses to share, and the only way out is `map_for_me()` (signed-in users only).
- `profiles.role`, `tutor_details.is_verified` and `applications.status` cannot be written by users; they change only through the functions below.
- These rules are tested by `npm run db:test` (every rule acts as a real student, tutor and signed-out visitor).

## Tables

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

### `messages`

Chat messages. Every message belongs to one application, so only the two people involved can see it.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | uuid |  | primary key |
| `application_id` | uuid | yes | links to `applications.id` |
| `sender_id` | uuid | yes | links to `profiles.id` |
| `body` | text | yes |  |
| `created_at` | timestamp with time zone |  |  |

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

### `reviews`

A student's rating (1–5) and comment for a tutor, written after accepting. One review per application, and it cannot be edited.

| Column | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | uuid |  | primary key |
| `application_id` | uuid | yes | links to `applications.id` |
| `rating` | smallint | yes | 1 to 5. |
| `comment` | text |  |  |
| `created_at` | timestamp with time zone |  |  |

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

## Views (safe read-only lists)

- **`open_posts`**: Open requests as tutors see them: area only, no student name or location.
- **`public_reviews`**: Reviews per tutor, without who wrote them.
- **`public_tutors`**: The tutor list anyone can see (even signed-out). Never includes a phone number or any location.

## Functions (the only way to change protected things)

- **`accept_application`**: Accept a pending application or invitation. Only the person who did NOT start it may. Closes the request and declines the others.
- **`applied_to_post`**: Helper for security rules: did I apply to / get invited to this request?
- **`budget_fit`**: Internal: do a request budget and a tutor fee overlap?
- **`can_chat`**: Helper for security rules: may I send a message in this application (pending or accepted)?
- **`can_review`**: Helper for security rules: am I the student of an accepted application?
- **`close_post`**: A student closes their own request; anyone still waiting is marked not selected.
- **`handle_new_user`**: Runs when someone signs up: creates their profile (role and name from signup) and the student or tutor details row.
- **`hide_my_location`**: Stop sharing and delete my stored location.
- **`invite_tutor`**: A student invites a tutor to one of their open requests, with a first message.
- **`is_connected`**: Helper for security rules: do I have an accepted application with this person? (unlocks phone numbers)
- **`is_party`**: Helper for security rules: am I one of the two people in this application?
- **`map_for_me`**: The map and matching: tutors for a student, requests for a tutor, each with a score, reasons and distance. The only way to read locations.
- **`match_reasons`**: Internal: the plain-words reasons shown next to a score.
- **`match_score`**: Internal: the 0–100 score (subjects 35, distance 25, budget 20, verified 10, rating 10).
- **`owns_post`**: Helper for security rules: is this my request?
- **`post_is_open`**: Helper for security rules: is this request still open?
- **`pt`**: Internal: builds a map point from a latitude and longitude.
- **`reject_application`**: Decline a pending application or invitation (only the person who did not start it).
- **`set_my_location`**: Share my exact location on the map (only my own row; must be inside Bangladesh).
- **`set_post_location`**: Attach (or clear) the exact tutoring place on my own request.
- **`withdraw_application`**: Take back an application or invitation you started.

## Changing the database

The database is defined by `db/sql/01–03` plus the ordered files in `db/sql/migrations/`.

- `npm run db:migrate`: apply new migrations to the existing database (never deletes data).
- `npm run db:test`: access rules, TypeScript mirror, and "a fresh build equals production".
- `npm run db:docs`: regenerate this file.
