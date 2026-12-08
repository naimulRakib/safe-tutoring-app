# ScholarGrid

Find a home tutor in Dhaka. There are two portals:

- **Students** post a tuition request (subject, class, area, budget), or find a tutor on the **map** and message them.
- **Tutors** whose subjects and area match see requests (with a **match score** and the reasons) and apply, or accept an invitation from a student.
- Either way they chat, whoever did *not* start it accepts, and the student reviews the tutor afterwards.

**Classes and attendance:** once connected, either side schedules classes (a tutor can't be double-booked). On the day the student starts the class and gets a 4-digit code; the tutor types it at the door to check in (wrong codes are counted; 5 and it stops working); the student confirms it finished. Tutors show "N classes taught".

**Verification:** a tutor uploads a student ID or certificate (private storage; only they and admins can see it). An admin approves it, which gives the verified badge.

**SOS:** a button on every signed-in page. It shares the person's live location with admins until they press "I'm safe"; admins see their name, phone and emergency contact on the admin page. It reminds people to call 999 first: no SMS is sent.

**Map:** tutors (for students) or requests (for tutors) as pins, each with a 0–100 match score. A tutor appears at their exact spot only if they chose to share their location, otherwise at the centre of their area. Exact locations can't be read directly by anyone; see `docs/database.md`.

Phone numbers stay private: they are shared only between the two people in an *accepted* application.

Built with Next.js 16, React 19, Supabase (auth + Postgres), Drizzle, Tailwind 4.

## Run it

```bash
npm install
cp .env.example .env.local     # fill in the Supabase values
npm run dev                    # http://localhost:3000
```

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests (Jest) |
| `npm run db:migrate` | Apply new database migrations (`db/sql/migrations`) to the existing database, in place. Never deletes data |
| `npm run db:apply` | Build the `app` schema from scratch. Refuses to run if real users or posts exist |
| `npm run db:test` | The access-rule checks against the real database (acts as student, tutor, signed-out; rolls everything back), that `db/schema/index.ts` matches the database, and that a from-scratch build equals the live database |
| `npm run db:docs` | Regenerate `docs/database.md` (every table and column, and how they connect) |
| `npm run e2e` | Real-browser end-to-end tests (see `e2e/README.md`; `bash e2e/run-all.sh` runs every suite) |
| `npm run admin:grant -- email` | Make an account an admin (see above) |
| `npm run build` | Production build |

## First-time setup: make yourself an admin

Admins review tutor documents and see SOS alerts. Nobody can become an admin through the app. Sign up on the site with your own account, then run:

```bash
npm run admin:grant -- you@example.com          # add  --revoke  to remove it again
```

## How it is organised

```
db/sql/        The database, as plain SQL: 01 tables, 02 security + functions, 03 seed data, migrations/ (changes made later)
docs/          database.md: every table and column, and how they connect (generated)
e2e/           Real-browser tests
db/schema/     TypeScript mirror of the tables, for typed queries
db/tests/      Access-rule tests and the schema-drift check
lib/portal/    Queries (reads), actions (writes), labels
lib/auth.ts    requireUser(): who is signed in, and are they a student or tutor?
app/(portal)/  The signed-in pages, plus the public tutor directory
```

**The database enforces the rules, not the pages.** Every page and action runs as the signed-in user
(`lib/portal/db.ts`), so row-level security and the SQL functions apply to every query. A role can't
be changed after signup, a tutor can't mark themselves verified, only students can post and only
tutors can apply. Change `db/sql/*.sql` first, then mirror it in `db/schema/index.ts`; `npm run db:test`
will tell you if they drift.

## Team Lightborn

Naimul Islam, Safat Ahmed, Al Nahian Alif. Mentor: S M Abu Fayeem.
