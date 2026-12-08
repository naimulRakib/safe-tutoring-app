# ScholarGrid

Find a home tutor in Dhaka. There are two portals:

- **Students** post a tuition request (subject, class, area, budget), or find a tutor on the **map** and message them.
- **Tutors** whose subjects and area match see requests (with a **match score** and the reasons) and apply, or accept an invitation from a student.
- Either way they chat, whoever did *not* start it accepts, and the student reviews the tutor afterwards.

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
| `npm run e2e` | Real-browser end-to-end tests (see `e2e/README.md`) |
| `npm run build` | Production build |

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
