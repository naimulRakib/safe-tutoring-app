/**
 * app/api/set-geo-cookie/route.ts
 *
 * Receives {lat, lng} from the LocationGate client component, validates the
 * values, then sets an HMAC-signed HttpOnly cookie that the RSC can read.
 *
 * POST /api/set-geo-cookie
 * Body: { lat: number, lng: number }
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { setGeoCookie } from '@/app/utils/geo-cookie';

const BodySchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export async function POST(req: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Coordinates out of valid range', issues: parsed.error.issues },
      { status: 422 }
    );
  }

  const response = NextResponse.json({ ok: true });
  setGeoCookie(response.cookies, parsed.data);
  return response;
}
