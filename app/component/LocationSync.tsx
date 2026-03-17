'use client';

/**
 * LocationSync
 * -----------
 * Persists the browser-resolved GPS position to the `sg_location`
 * cookie so that the `/search` React Server Component can read it on
 * the server side without calling navigator.geolocation inside a
 * Server Component (which has no window access).
 *
 * Usage — drop inside any client component that already has the
 * user's coordinates:
 *
 *   <LocationSync lat={userLocation.lat} lng={userLocation.lng} />
 *
 * The cookie is not httpOnly because it is written from client-side JS.
 * That is intentional: lat/lng are device-public and carry no secrets.
 * SameSite=Lax prevents cross-site cookie leakage.
 */

import { useEffect } from 'react';
import { LOCATION_COOKIE } from '@/app/types/search';

interface LocationSyncProps {
  lat: number | null;
  lng: number | null;
}

export default function LocationSync({ lat, lng }: LocationSyncProps) {
  useEffect(() => {
    if (lat === null || lng === null) return;
    if (!isFinite(lat) || !isFinite(lng)) return;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return;

    // max-age=3600 → cookie expires after 1 hour; prevents stale locations
    // across sessions. SameSite=Lax prevents CSRF misuse.
    document.cookie = `${LOCATION_COOKIE}=${lat.toFixed(6)},${lng.toFixed(6)}; path=/; max-age=3600; SameSite=Lax`;
  }, [lat, lng]);

  // Renders nothing — pure side-effect component.
  return null;
}
