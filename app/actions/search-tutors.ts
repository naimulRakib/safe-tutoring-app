'use server';

import { unstable_cache } from 'next/cache';
import { sql } from 'drizzle-orm';
import { getDbClient } from '@/app/db/client';
import logger from '@/app/utils/logger';
import {
  DEFAULT_RADIUS_M,
  type SearchParams,
  type TutorSearchResult,
} from '@/app/types/search';

// ── Raw DB query ──────────────────────────────────────────────────────────────

/**
 * Executes the PostGIS function via Drizzle raw SQL.
 * Not exported — always call through the cached wrapper below to prevent
 * full-scan queries on every page load.
 */
async function _fetchTutorsNearby(
  lat: number,
  lng: number,
  radiusMeters: number,
  subject: string,
): Promise<TutorSearchResult[]> {
  const db = getDbClient();

  try {
    // Call the PostGIS function via Drizzle raw SQL with proper parameterization
    const result = await db.execute(
      sql`
        SELECT * FROM search_tutors_nearby(
          ${lat}::double precision,
          ${lng}::double precision,
          ${radiusMeters}::double precision,
          ${subject === 'all' ? null : sql`${subject}::text`}
        )
      `
    );

    // Transform results to match TutorSearchResult type
    return result.map((row: any): TutorSearchResult => {
      const basicInfo = row.basic_info as { full_name?: string } | null;
      const varsityInfos = row.varsity_infos as {
        university?: string;
        department?: string;
      } | null;

      // Extract subjects from teaching_details
      const teachingDetails = row.teaching_details as {
        subject_pref?: string | string[];
      } | null;
      const subjects = (() => {
        const raw = teachingDetails?.subject_pref;
        if (!raw) return null;
        return Array.isArray(raw) ? raw : [raw];
      })();

      return {
        id: row.id,
        username: row.username,
        bio: row.bio,
        full_name: basicInfo?.full_name ?? null,
        primary_area: row.primary_area,
        subjects,
        varsity_verified: row.varsity_verified,
        university: varsityInfos?.university ?? null,
        department: varsityInfos?.department ?? null,
        lat: row.tutor_lat,
        lng: row.tutor_lng,
        distance_m: row.distance_metres,
      };
    });
  } catch (error: any) {
    logger.error(
      {
        file: 'app/actions/search-tutors.ts',
        fn: '_fetchTutorsNearby',
        error: error.message,
        params: { lat, lng, radiusMeters, subject }
      },
      'PostGIS Drizzle query failed'
    );
    throw new Error(`[search-tutors:_fetchTutorsNearby] ${error.message}`);
  }
}

// ── Cached wrapper ─────────────────────────────────────────────────────────────

/**
 * Defined at module scope so the cache store is shared across invocations in
 * the same Vercel warm instance.
 *
 * Cache key = static tag array + JSON-serialized positional arguments.
 * unstable_cache appends the serialized args automatically, so passing
 * (lat, lng, radiusMeters, subject) as distinct args gives a unique key per
 * combination. Including radiusMeters prevents cache poisoning when the caller
 * changes the radius — a same-coord hit with a different radius must not serve
 * stale 5km results for a 2km query.
 */
const _cachedFetch = unstable_cache(
  _fetchTutorsNearby,
  ['search-tutors-nearby'],
  { revalidate: 600, tags: ['tutors'] },
);

// ── Public API ─────────────────────────────────────────────────────────────────

/**
 * Normalises inputs before hitting the cache.
 *
 * lat/lng are rounded to 2 decimal places (~1.1 km precision at the equator)
 * so GPS jitter between requests doesn't create separate cache entries for
 * effectively the same location.
 */
export async function searchTutorsNearby(
  params: SearchParams,
): Promise<TutorSearchResult[]> {
  const lat = parseFloat(params.lat.toFixed(2));
  const lng = parseFloat(params.lng.toFixed(2));
  const radiusMeters = params.radiusMeters ?? DEFAULT_RADIUS_M;
  const subject = (params.subject ?? 'all').toLowerCase();

  return _cachedFetch(lat, lng, radiusMeters, subject);
}