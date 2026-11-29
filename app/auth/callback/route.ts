import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/app/utils/supabase/server';

/** Email-confirmation link target: swap the one-time code for a session, then go to /home. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL('/home', request.url));
  }
  return NextResponse.redirect(new URL('/login?error=confirm', request.url));
}
