/**
 * proxy.ts  (project root — Next.js picks this up automatically)
 *
 * Layer 3 of the three-layer authorization model:
 *   1. Supabase RLS   — database-level enforcement
 *   2. Drizzle WHERE  — application-level enforcement
 *   3. This file      — request-level enforcement (runs before any RSC renders)
 *
 * Route protection rules:
 *   /jobs/feed          → authenticated + role === 'tutor'
 *   /jobs/my            → authenticated + role === 'student'
 *   /jobs/[jobId]/apply → authenticated + role === 'tutor'
 *   /jobs/[jobId]       → authenticated + role === 'student'
 *   /jobs/post          → authenticated + role === 'student'
 *   Any other /jobs/**  → authenticated (role checked by the individual RSC)
 *
 *   /dashboard/inbox    → authenticated (any role)
 *   /dashboard/requests → authenticated (any role)
 *
 * Unauthenticated requests → redirect to /login.
 * Wrong role              → 403 JSON response (never redirect to another role's page,
 *                           as that leaks the existence of those routes).
 */

import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';

const SUPABASE_URL  = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!SUPABASE_URL)  throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set.');
if (!SUPABASE_ANON) throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY is not set.');

// ── helpers ────────────────────────────────────────────────────────────────

function forbidden(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 403 });
}

function redirectToLogin(request: NextRequest): NextResponse {
  const loginUrl = new URL('/login', request.url);
  loginUrl.searchParams.set('next', request.nextUrl.pathname);
  return NextResponse.redirect(loginUrl);
}

// ── main proxy ─────────────────────────────────────────────────────────────

export async function proxy(request: NextRequest): Promise<NextResponse> {
  // Build a mutable response so Supabase SSR can refresh auth cookies.
  let response = NextResponse.next({ request: { headers: request.headers } });

  const supabase = createServerClient(
    SUPABASE_URL as string,
    SUPABASE_ANON as string,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          // Write updated cookies back to the request so RSCs see them.
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          // Rebuild response to carry the new cookies to the browser.
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Validate the JWT server-side (never trust a client-supplied session).
  // getUser() makes a network round-trip to Supabase Auth — required for
  // tamper-proof validation; getSession() only reads the local cookie.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  // New student/tutor portals: signed-out visitors go to login. Role checks happen
  // in each page (requirePage), which redirects a wrong role to /home rather than
  // returning a 403, since the portal pages are not secret and the page already
  // refuses to load any data for the wrong role.
  const isPortalRoute = /^\/(home|profile|student|tutor|chat)(\/|$)/.test(pathname);
  if (isPortalRoute && !user) {
    return redirectToLogin(request);
  }
  const isJobsRoute = pathname.startsWith('/jobs');
  const isDashboardRoute = pathname.startsWith('/dashboard/inbox') || pathname.startsWith('/dashboard/requests');

  if (!isJobsRoute && !isDashboardRoute) { // includes portal routes: signed-in users continue
    // Not a protected route — just refresh the session and continue.
    return response;
  }

  // ── Unauthenticated ────────────────────────────────────────────────────
  if (!user) {
    return redirectToLogin(request);
  }

  // ── Dashboard routes — authenticated only, any role ────────────────────
  if (isDashboardRoute) {
    // Both students and tutors can access inbox and requests
    return response;
  }

  // Role lives in the profiles table, not in user_metadata.
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  const role = (profile?.role as string | undefined) ?? '';

  // ── /jobs/feed  — tutor-only ───────────────────────────────────────────
  if (pathname === '/jobs/feed' || pathname.startsWith('/jobs/feed/')) {
    if (role !== 'tutor') {
      return forbidden('Access to the job feed requires the tutor role.');
    }
    return response;
  }

  // ── /jobs/my  — student-only ─────────────────────────────────────────
  if (pathname === '/jobs/my' || pathname.startsWith('/jobs/my/')) {
    if (role !== 'student') {
      return forbidden('Access to my jobs requires the student role.');
    }
    return response;
  }

  // ── /jobs/post  — student-only ───────────────────────────────────────
  if (pathname === '/jobs/post' || pathname.startsWith('/jobs/post/')) {
    if (role !== 'student') {
      return forbidden('Access to job posting requires the student role.');
    }
    return response;
  }

  // ── /jobs/[jobId]/apply  — tutor-only ────────────────────────────────
  const applyPattern = /^\/jobs\/[^/]+\/apply/;
  if (applyPattern.test(pathname)) {
    if (role !== 'tutor') {
      return forbidden('Access to job application requires the tutor role.');
    }
    return response;
  }

  // ── /jobs/[jobId]  — student-only ─────────────────────────────────────
  // Matches /jobs/<uuid> exactly (not sub-paths already matched above)
  const jobDetailPattern = /^\/jobs\/[^/]+$/;
  if (jobDetailPattern.test(pathname)) {
    if (role !== 'student') {
      return forbidden('Access to job details requires the student role.');
    }
    return response;
  }

  // ── Any other /jobs route — must be authenticated (role check deferred) ─
  return response;
}

export const config = {
  matcher: [
    /*
     * Run on all paths except Next.js internals and static assets.
     * The runtime check inside the function narrows protection to /jobs.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
