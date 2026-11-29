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
 * AUTHZ (fixed 2026-11-29 — see docs/legacy-sql/phase0_snapshot_before_lockdown.sql):
 * `'use server'` exports are callable client-side endpoints with whatever
 * argument the caller sends, regardless of what the current pages pass in.
 * This used to trust the `tutorId` argument outright, so any caller could
 * read ANY tutor's matched students, including their exact GPS coordinates.
 * It now re-derives the id from the authenticated session and ignores a
 * mismatched argument instead of trusting it.
 *
 * CACHING:
 * 5-minute TTL. Zone memberships change slowly; short enough to surface
 * new student sign-ups without hammering the DB on every page load.
 * Cache key includes the tutor ID so each tutor gets their own entry.
 *
 * NEXT.JS 15 COMPATIBILITY:
 * Uses service role client to avoid cookies() inside cached functions,
 * but only after the caller's identity is established with the
 * cookie-aware server client.
 */

'use server';

import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import { createClient as createServerClient } from '@/app/utils/supabase/server';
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
 * Returns all students in the CALLING tutor's zone, ordered by
 * match quality (PRIMARY first, then OPTIONAL).
 *
 * `tutorId` is accepted for backward compatibility with existing call
 * sites, but it is verified against the session, never trusted on its
 * own: this always queries for the authenticated user, and returns []
 * if there is no session or the argument doesn't match it.
 *
 * Returns [] on error (logged server-side, never thrown to client).
 */
export async function fetchStudentsInTutorZone(
  tutorId: string,
): Promise<NearbyStudent[]> {
  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user || user.id !== tutorId) {
    console.error('[fetchStudentsInTutorZone] rejected: no session or tutorId mismatch');
    return [];
  }

  const verifiedTutorId = user.id;

  return unstable_cache(
    async () => {
      const serviceClient = getServiceRoleClient();

      const { data, error } = await serviceClient.rpc(
        'get_smart_matches_for_tutor',
        {
          input_tutor_id: verifiedTutorId,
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
    [`students-zone-${verifiedTutorId}`],
    { revalidate: 300 }, // 5-minute cache
  )();
}
