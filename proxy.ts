/**
 * proxy.ts  (project root — Next.js runs it before every request)
 *
 * Does two things:
 *   1. Refreshes the Supabase session cookie, so users stay signed in.
 *   2. Sends signed-out visitors away from the signed-in portal routes
 *      (/home, /profile, /map, /student/**, /tutor/**, /chat/**) to /login, and
 *      remembers where they were going (?next=).
 *
 * It does NOT decide who may see what. That is done twice more, deeper down:
 * every page calls requirePage()/requireUser() (lib/auth.ts, which checks the
 * role), and the database's row-level security enforces the same rules on
 * every query. This file is only the first, cheapest gate.
 */
import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!SUPABASE_URL) throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set.');
if (!SUPABASE_ANON) throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY is not set.');

const PORTAL_ROUTE = /^\/(home|profile|student|tutor|chat|map|admin|classes|notifications)(\/|$)/;

export async function proxy(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request: { headers: request.headers } });

  const supabase = createServerClient(SUPABASE_URL as string, SUPABASE_ANON as string, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getUser() asks Supabase Auth to validate the token (tamper-proof);
  // getSession() would only read the cookie.
  const { data: { user } } = await supabase.auth.getUser();

  if (PORTAL_ROUTE.test(request.nextUrl.pathname) && !user) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
