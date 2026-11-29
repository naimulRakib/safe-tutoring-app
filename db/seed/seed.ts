/**
 * db/seed/seed.ts
 *
 * One-time/idempotent seed for the `app` schema reference data: the
 * Dhaka city row, its 48 areas (from app/lib/dhaka-areas.ts — the same
 * list v1's PostJobForm and MapDisplay already use), and a starter
 * subject list.
 *
 * NOT SEEDED HERE, ON PURPOSE:
 *   - areas.centroid: app/lib/dhaka-areas.ts has no coordinates. Faking
 *     them would silently corrupt the commute-matching math later.
 *     A real geocoding pass is Phase 2 work.
 *   - area_links.travel_minutes: real Dhaka-traffic travel estimates,
 *     meant to come out of the discovery interviews (plan §1), not be
 *     invented here. Insert real rows once that data exists:
 *       insert into app.area_links (from_area_id, to_area_id, travel_minutes)
 *       values (<mirpur_id>, <pallabi_id>, 12), (<pallabi_id>, <mirpur_id>, 12);
 *     Until then, app.match_requests_for_tutor /
 *     app.match_tutors_for_request fall back to "same area = 0 min,
 *     different area with no link row = unknown" (scored as if 60 min
 *     away) — safe, just not commute-aware yet for area pairs with no
 *     link row.
 *
 * Run with: npx tsx db/seed/seed.ts (requires DATABASE_URL).
 *
 * Uses DATABASE_URL, not DIRECT_URL, unlike drizzle-kit's own CLI. The
 * CLI needs DIRECT_URL because its internal connector uses server-side
 * prepared statements, which the Supavisor transaction pooler
 * (DATABASE_URL, port 6543) rejects. This script uses `postgres` directly
 * with `prepare: false` (see app/db/client.ts for the same pattern), which
 * sidesteps that entirely — the same approach every live-database script
 * in this project's history has used successfully.
 */

import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { cities, areas, subjects } from '../schema';
import { DHAKA_AREAS } from '../../app/lib/dhaka-areas';

const SUBJECTS: Array<{ slug: string; nameEn: string }> = [
  { slug: 'bangla', nameEn: 'Bangla' },
  { slug: 'english', nameEn: 'English' },
  { slug: 'mathematics', nameEn: 'Mathematics' },
  { slug: 'higher-mathematics', nameEn: 'Higher Mathematics' },
  { slug: 'physics', nameEn: 'Physics' },
  { slug: 'chemistry', nameEn: 'Chemistry' },
  { slug: 'biology', nameEn: 'Biology' },
  { slug: 'ict', nameEn: 'ICT' },
  { slug: 'general-science', nameEn: 'General Science' },
  { slug: 'social-science', nameEn: 'Social Science / Bangladesh & Global Studies' },
  { slug: 'accounting', nameEn: 'Accounting' },
  { slug: 'business-studies', nameEn: 'Business Studies' },
  { slug: 'economics', nameEn: 'Economics' },
  { slug: 'statistics', nameEn: 'Statistics' },
  { slug: 'arabic', nameEn: 'Arabic' },
  { slug: 'quran', nameEn: "Qur'an / Islamic Studies" },
  { slug: 'spoken-english', nameEn: 'Spoken English' },
  { slug: 'admission-test', nameEn: 'University Admission Test Prep' },
  { slug: 'programming', nameEn: 'Programming' },
];

function slugify(s: string) {
  return s.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL first.');

  const client = postgres(url, { max: 1, prepare: false });
  const db = drizzle(client);

  const [dhaka] = await db
    .insert(cities)
    .values({ nameEn: 'Dhaka', nameBn: 'ঢাকা', slug: 'dhaka' })
    .onConflictDoUpdate({ target: cities.slug, set: { nameEn: 'Dhaka' } })
    .returning();
  console.log(`City: ${dhaka.nameEn} (id=${dhaka.id})`);

  let areaCount = 0;
  for (const name of DHAKA_AREAS) {
    await db
      .insert(areas)
      .values({ cityId: dhaka.id, slug: slugify(name), nameEn: name })
      .onConflictDoNothing({ target: [areas.cityId, areas.slug] });
    areaCount++;
  }
  console.log(`Areas: upserted ${areaCount} (from app/lib/dhaka-areas.ts)`);

  let subjectCount = 0;
  for (const s of SUBJECTS) {
    await db
      .insert(subjects)
      .values({ slug: s.slug, nameEn: s.nameEn })
      .onConflictDoNothing({ target: subjects.slug });
    subjectCount++;
  }
  console.log(`Subjects: upserted ${subjectCount}`);

  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
