import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/app/utils/supabase/server';

const OTP_TYPES: EmailOtpType[] = ['signup', 'recovery', 'email', 'magiclink', 'invite', 'email_change'];

/**
 * Target of the links Supabase emails (sign-up confirmation, password reset).
 * Accepts either form of link:
 *   ?code=…                    (opened in the same browser that asked for it)
 *   ?token_hash=…&type=…       (works on any device, e.g. email opened on a phone)
 * then continues to `next` (a path on this site only, e.g. /reset-password) or /home.
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const next = q.get('next') ?? '';
  const dest = /^\/[A-Za-z0-9/_-]*$/.test(next) && !next.startsWith('//') ? next : '/home';
  const code = q.get('code');
  const tokenHash = q.get('token_hash');
  const type = q.get('type') as EmailOtpType | null;

  const supabase = await createClient();
  let ok = false;
  if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type && OTP_TYPES.includes(type)) ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;

  if (ok) return NextResponse.redirect(new URL(type === 'recovery' ? '/reset-password' : dest, request.url));
  const isReset = dest === '/reset-password' || type === 'recovery';
  return NextResponse.redirect(new URL(isReset ? '/forgot-password?expired=1' : '/login?error=confirm', request.url));
}
