/**
 * app/actions/nearby-jobs.ts
 *
 * Server action for tutors to discover nearby student job postings.
 * Calls the `search_jobs_nearby()` PostGIS function via Drizzle raw SQL.
 *
 * Caching strategy mirrors nearby-tutors.ts:
 *   - revalidate: 120 s   (jobs change more frequently than tutor profiles)
 *   - tags: ['job-feed']  (call revalidateTag('job-feed') after new job is posted)
 *   - Cache key includes lat/lng/radius/subject
 *
 * SQL parameterization:
 *   All spatial params flow through Drizzle sql`` placeholders — never
 *   string-interpolated — preventing SQL injection.
 */

'use server';

import { unstable_cache } from 'next/cache';
import { sql } from 'drizzle-orm';
import { getDbClient } from '@/app/db/client';
import logger from '@/app/utils/logger';
import type { NearbyJob, NearbyJobsParams } from '@/app/db/schema';

// ── Inner fetch (not cached) ─────────────────────────────────────────────────

async function _fetchNearbyJobs(params: NearbyJobsParams): Promise<NearbyJob[]> {
  const db = getDbClient();

  try {
    const result = await db.execute(
      sql`
        SELECT * FROM search_jobs_nearby(
          ${params.lat}::double precision,
          ${params.lng}::double precision,
          ${params.radiusMeters}::double precision,
          ${params.subject === 'all' ? null : sql`${params.subject}::text`}
        )
      `
    );

    return result.map((row: any) => ({
      id:              row.id,
      subject:         row.subject,
      location:        row.location,
      hourly_rate:     row.hourly_rate,
      description:     row.description,
      status:          row.status,
      created_at:      row.created_at,
      job_lat:         row.job_lat,
      job_lng:         row.job_lng,
      distance_metres: row.distance_metres,
    })) as NearbyJob[];
  } catch (error: any) {
    logger.error(
      {
        file: 'app/actions/nearby-jobs.ts',
        fn: '_fetchNearbyJobs',
        error: error.message,
        params,
      },
      'PostGIS job search query failed'
    );
    throw new Error(`[nearby-jobs:_fetchNearbyJobs] ${error.message}`);
  }
}

// ── Cached wrapper ───────────────────────────────────────────────────────────

/**
 * Returns open tuition jobs within `radiusMeters` of (lat, lng),
 * sorted by distance ascending.
 *
 * revalidate: 120 — job postings change more often than tutor profiles.
 * tags: ['job-feed'] — revalidated whenever a student posts a new job.
 */
export async function fetchNearbyJobs(params: NearbyJobsParams): Promise<NearbyJob[]> {
  const { lat, lng, radiusMeters, subject } = params;

  return await unstable_cache(
    () => _fetchNearbyJobs(params),
    [
      'nearby-jobs',
      lat.toFixed(2),
      lng.toFixed(2),
      subject.toLowerCase(),
      String(radiusMeters),
    ],
    { revalidate: 120, tags: ['job-feed'] }
  )();
}
