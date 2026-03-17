/**
 * app/utils/geo-cookie.ts
 *
 * Signs and verifies the sg-geo cookie that carries the user's GPS coordinates
 * to the Radar RSC. An HMAC-SHA256 tag prevents a malicious client from
 * submitting arbitrary coordinates without the server secret.
 *
 * Cookie value format:  base64url(JSON.stringify({lat, lng})).<hex-hmac>
 * Set-Cookie flags:     HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=3600
 */

import { createHmac, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import type { ResponseCookies } from 'next/dist/compiled/@edge-runtime/cookies';

// Guard at module initialisation — throws on first import if missing.
// This surfaces a misconfigured deployment immediately, not silently at call time.
const APP_SECRET = process.env.APP_SECRET;
if (!APP_SECRET) {
  throw new Error(
    '[geo-cookie] Missing required env var APP_SECRET. ' +
      'Add it to .env.local and the Vercel project dashboard.'
  );
}

export interface GeoPayload {
  lat: number;
  lng: number;
}

const COOKIE_NAME = 'sg-geo';
const MAX_AGE_SECONDS = 3600; // 1 hour

// ── Internal helpers ────────────────────────────────────────────────────────

function computeHmac(encoded: string): string {
  return createHmac('sha256', APP_SECRET!).update(encoded).digest('hex');
}

function buildCookieValue(payload: GeoPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${encoded}.${computeHmac(encoded)}`;
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Reads and verifies the geo cookie from the current RSC request.
 * Returns null if the cookie is absent, malformed, or has been tampered with.
 * Safe to call from any Server Component or Server Action.
 */
export async function readGeoCookie(): Promise<GeoPayload | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(COOKIE_NAME)?.value;
  if (!raw) return null;

  try {
    const dotIndex = raw.lastIndexOf('.');
    if (dotIndex === -1) return null;

    const encoded = raw.slice(0, dotIndex);
    const receivedSig = raw.slice(dotIndex + 1);
    const expectedSig = computeHmac(encoded);

    // Constant-time comparison prevents timing attacks on the HMAC.
    const sigBuffer = Buffer.from(receivedSig, 'hex');
    const expBuffer = Buffer.from(expectedSig, 'hex');
    if (sigBuffer.length !== expBuffer.length) return null;
    if (!timingSafeEqual(sigBuffer, expBuffer)) return null;

    const payload: unknown = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    );

    if (
      typeof payload !== 'object' ||
      payload === null ||
      typeof (payload as Record<string, unknown>).lat !== 'number' ||
      typeof (payload as Record<string, unknown>).lng !== 'number'
    ) {
      return null;
    }

    return payload as GeoPayload;
  } catch {
    return null;
  }
}

/**
 * Sets the signed geo cookie on a server response.
 * Call this from the /api/set-geo-cookie route handler.
 */
export function setGeoCookie(
  responseCookies: ResponseCookies,
  payload: GeoPayload
): void {
  responseCookies.set(COOKIE_NAME, buildCookieValue(payload), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  });
}

/**
 * Builds the signed cookie value string without setting it.
 * Useful for the API route to construct and return the Set-Cookie header.
 */
export function buildGeoValue(payload: GeoPayload): string {
  return buildCookieValue(payload);
}
