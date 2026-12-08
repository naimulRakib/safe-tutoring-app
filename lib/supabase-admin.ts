/**
 * lib/supabase-admin.ts — Supabase with the SERVICE key, for the few things only
 * the server may do (retiring the login of a deleted account, removing its files).
 * Server-only: the key must never reach a browser.
 */
import 'server-only';
import { createClient } from '@supabase/supabase-js';

export function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Named SUPABASE_SERVICE_KEY on Vercel, SUPABASE_SERVICE_ROLE_KEY in .env.local.
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error('The Supabase service key is not configured.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
