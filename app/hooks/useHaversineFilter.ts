/**
 * app/hooks/useHaversineFilter.ts
 *
 * Client-side hook for filtering and sorting a pre-fetched broad-zone tutor
 * array by real distance. Intended as a fallback when the user adjusts the
 * radius slider without re-fetching from the server, or when consuming a
 * broader text-search result set (e.g., from /api/search) that did not go
 * through the PostGIS spatial query.
 *
 * Formula: Haversine, R = 6,371,000 m (mean Earth radius in metres).
 */

'use client';

import { useMemo } from 'react';

const EARTH_RADIUS_METRES = 6_371_000;

function haversineMetres(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lng2 - lng1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) ** 2 +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;

  return 2 * EARTH_RADIUS_METRES * Math.asin(Math.sqrt(a));
}

/**
 * Any tutor object that carries GPS coordinates.
 * The NearbyTutor type from app/lib/db.ts satisfies this constraint via
 * tutor_lat / tutor_lng; rename to lat/lng when passing broad-zone results.
 */
export interface HasCoords {
  lat: number;
  lng: number;
}

export type WithDistance<T extends HasCoords> = T & {
  distanceMetres: number;
};

/**
 * Filters `tutors` to those within `radiusMeters` of (userLat, userLng)
 * and returns them sorted by distance ascending.
 *
 * Wrapped in useMemo — recomputes only when the dependency array changes,
 * so a parent re-render does not retrigger O(n) distance calculations.
 *
 * @param tutors        Pre-fetched array with lat/lng fields.
 * @param userLat       User's current latitude.
 * @param userLng       User's current longitude.
 * @param radiusMeters  Maximum distance to include in the result.
 */
export function useHaversineFilter<T extends HasCoords>(
  tutors: T[],
  userLat: number,
  userLng: number,
  radiusMeters: number
): WithDistance<T>[] {
  return useMemo(() => {
    return tutors
      .map((t) => ({
        ...t,
        distanceMetres: haversineMetres(userLat, userLng, t.lat, t.lng),
      }))
      .filter((t) => t.distanceMetres <= radiusMeters)
      .sort((a, b) => a.distanceMetres - b.distanceMetres);
  }, [tutors, userLat, userLng, radiusMeters]);
}
