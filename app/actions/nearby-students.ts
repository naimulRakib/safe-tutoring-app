/**
 * app/actions/nearby-students.ts
 *
 * Fetches students in a tutor's zone using the `get_students_for_tutor_zone`
 * Supabase RPC (defined in migrations/005_student_zone_radar.sql).
 *
 * WHY A SECURITY DEFINER FUNCTION (not a direct table query):
 * RLS policy "Students manage own record" blocks any tutor from reading
 * rows in the `students` table that don't belong to them. The RPC runs
 * as the function owner (service role), bypassing RLS, but deliberately
 * returns only public-safe fields (first name, grade, subjects, area,
 * budget — no last name, no NID, no contact info).
 *
 * CACHING:
 * 5-minute TTL. Zone memberships change slowly; short enough to surface
 * new student sign-ups without hammering the DB on every page load.
 * Cache key includes the tutor ID so each tutor gets their own entry.
 *
 * NEXT.JS 15 COMPATIBILITY:
 * Uses service role client to avoid cookies() inside cached functions.
 */

'use server';

import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import type { NearbyStudent } from '@/app/db/schema';

// Service role client for cached functions (no cookies needed)
const getServiceRoleClient = () => {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
};

/**
 * Returns all students in the calling tutor's zone, ordered by
 * match quality (PRIMARY first, then OPTIONAL).
 *
 * Returns [] on error (logged server-side, never thrown to client).
 */
export async function fetchStudentsInTutorZone(
  tutorId: string,
): Promise<NearbyStudent[]> {
  return unstable_cache(
    async () => {
      const supabase = getServiceRoleClient();

      const { data, error } = await supabase.rpc(
        'get_smart_matches_for_tutor',
        {
          input_tutor_id: tutorId,
          input_lat: 0,
          input_lng: 0,
        },
      );

      if (error) {
        console.error('[fetchStudentsInTutorZone]', error.code, error.message);
        return [];
      }

      return (data ?? []) as NearbyStudent[];
    },
    [`students-zone-${tutorId}`],
    { revalidate: 300 }, // 5-minute cache
  )();
}
