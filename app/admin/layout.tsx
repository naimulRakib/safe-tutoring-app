/**
 * app/admin/layout.tsx
 *
 * Server-side guard for every /admin/* route (e.g. /admin/safety, which
 * streams live SOS locations and emergency contact numbers).
 *
 * Fixed 2026-11-29: this directory previously had NO auth check of any
 * kind — /admin/safety was a plain 'use client' page, outside the
 * (protected) group, and proxy.ts does not cover it either. Anyone with
 * the URL could load it and see every active panic alert.
 *
 * This checks the session server-side and the caller's role in
 * `profiles`, and redirects everyone else before any admin page renders.
 */

import { redirect } from 'next/navigation';
import { createClient } from '@/app/utils/supabase/server';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profile?.role !== 'admin') {
    redirect('/dashboard');
  }

  return <>{children}</>;
}
