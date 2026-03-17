/**
 * app/actions/nearby-tutors.ts
 *
 * Server action that executes the PostGIS spatial query via Drizzle with raw SQL,
 * cached for 10 minutes and keyed by rounded coordinates, subject, and radiusMeters.
 *
 * CACHING STRATEGY
 * - revalidate: 600 — tutor profiles update rarely; 10-minute staleness acceptable
 * - tags: ['tutors'] — call revalidateTag('tutors') on profile updates
 * - Cache key includes radiusMeters to prevent cache poisoning across radius changes
 *
 * SQL PARAMETERIZATION
 * All spatial params (lat, lng, radiusMeters, subject) are passed via Drizzle
 * sql template placeholders — never string-interpolated to prevent SQL injection.
 *
 * ST_DWITHIN CAST
 * Both the location column and point literal are cast to ::geography to guarantee
 * metre-based distance calculation rather than degree-based calculation.
 */

'use server';

import { unstable_cache } from 'next/cache';
import { sql } from 'drizzle-orm';
import { getDbClient } from '@/app/db/client';
import logger from '@/app/utils/logger';
import type { NearbyTutor, NearbyTutorsParams } from '@/app/db/schema';

// ── Inner fetch (not cached) ─────────────────────────────────────────────────

async function _fetchNearbyTutors(
  params: NearbyTutorsParams
): Promise<NearbyTutor[]> {
  const db = getDbClient();

  try {
    // Call the PostGIS function via Drizzle raw SQL with proper parameterization
    // All coordinates are passed as placeholders — never string-interpolated
    const result = await db.execute(
      sql`
        SELECT * FROM search_tutors_nearby(
          ${params.lat}::double precision,
          ${params.lng}::double precision,
          ${params.radiusMeters}::double precision,
          ${params.subject === 'all' ? null : sql`${params.subject}::text`}
        )
      `
    );

    // Transform the raw result to match our NearbyTutor type
    return result.map((row: any) => ({
      id: row.id,
      primary_area: row.primary_area,
      username: row.username,
      bio: row.bio,
      basic_info: row.basic_info,
      teaching_details: row.teaching_details,
      varsity_infos: row.varsity_infos,
      custom_course: row.custom_course,
      verification: row.verification,
      varsity_verified: row.varsity_verified,
      tutor_lat: row.tutor_lat,
      tutor_lng: row.tutor_lng,
      distance_metres: row.distance_metres,
    })) as NearbyTutor[];
  } catch (error: any) {
    logger.error(
      {
        file: 'app/actions/nearby-tutors.ts',
        fn: '_fetchNearbyTutors',
        error: error.message,
        params
      },
      'PostGIS Drizzle query failed'
    );
    throw new Error(`[nearby-tutors:_fetchNearbyTutors] ${error.message}`);
  }
}

// ── Cached wrapper ───────────────────────────────────────────────────────────

/**
 * Returns tutors within `radiusMeters` of (lat, lng), sorted by distance.
 *
 * Cache key design:
 *   lat rounded to 2 dp  ≈ ±550 m granularity (acceptable for a 5 km search)
 *   lng rounded to 2 dp
 *   subject lowercase    (normalised to prevent "Math" vs "math" duplicates)
 *   radiusMeters string  ← MUST be included. Omitting causes cache poisoning:
 *                          a 5000 m result would be served for a 1000 m query.
 *
 * revalidate: 600 — tutor profiles change rarely; 10-minute staleness is fine.
 * tags: ['tutors'] — call revalidateTag('tutors') on any tutor profile update.
 */
export async function fetchNearbyTutors(
  params: NearbyTutorsParams
): Promise<NearbyTutor[]> {
  const { lat, lng, radiusMeters, subject } = params;

  return await unstable_cache(
    () => _fetchNearbyTutors(params),
    [
      lat.toFixed(2), // Rounded coordinates for cache granularity
      lng.toFixed(2),
      subject.toLowerCase(), // Normalized subject
      String(radiusMeters), // CRITICAL: include radius to prevent cache poisoning
    ],
    { revalidate: 600, tags: ['tutors'] }
  )();
}