# Browser end-to-end tests

Real browser (Chrome), real Supabase login, real database. Each script creates throwaway
accounts (`e2e-…@example.com`) with the admin API and **deletes them when it finishes**.

```bash
# against your local build (npm run build && npm run start -- -p 3100)
node --env-file=.env.local e2e/portal.mjs
# against the live site
E2E_BASE=https://scholar-grid.vercel.app node --env-file=.env.local e2e/portal.mjs
```

| Script | What it checks |
| --- | --- |
| `portal.mjs` | The whole student ↔ tutor flow: signup/profile, post, apply, chat, accept, privacy of phone numbers, review, sign-out |
| `buttons.mjs` | Close request / Not interested / Withdraw update the page in place |
| `map.mjs` | Map, sharing a location, match scores, exact vs approximate pins, inviting a tutor, accepting an invitation |
| `mobile.mjs` | 390 px phone screen: load time and sideways scrolling on every page (uses deliberately hostile long text) |
| `signup.mjs` | The signup form sends the right data; an old account without a profile gets one |
| `phases.mjs` | Verification upload + admin approval, a full class with the check-in code, and SOS seen live by an admin |

`bash e2e/run-all.sh` runs them all and prints a summary.

If a run is cut off, the next run first deletes test accounts older than 20 minutes (`_cleanup.mjs`), and Ctrl-C cleans up before exiting, so test accounts are never left in the database.

Needs `.env.local` (service-role key) and Chrome (`CHROME_PATH` to override the default macOS path).
Over a slow connection to the database raise the waits with `E2E_MS=30000`.
