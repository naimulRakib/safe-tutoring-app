// Shared types for the Hyper-Local Radar feature.
// Used by the server action, RSC results page, and client Haversine hook.

export interface TutorSearchResult {
  id: string;
  username: string | null;
  bio: string | null;
  full_name: string | null;
  primary_area: string | null;
  subjects: string[] | null;
  varsity_verified: boolean;
  university: string | null;
  department: string | null;
  lat: number;
  lng: number;
  distance_m: number;
}

export interface SearchParams {
  lat: number;
  lng: number;
  radiusMeters?: number;
  subject?: string;
}

// All spatial queries default to 5 km.
export const DEFAULT_RADIUS_M = 5_000;

// Cookie name for location sync (used by LocationSync component)
export const LOCATION_COOKIE = 'sg_location';

// Re-export to keep caller code free from knowing the internal cookie name.
// The actual cookie is set via /api/set-geo-cookie and read via readGeoCookie()
// in app/utils/geo-cookie.ts — both sides share the same COOKIE_NAME internally.
