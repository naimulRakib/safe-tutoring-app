'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { KeyRound, Mail } from 'lucide-react';
import { createClient } from '@/app/utils/supabase/client';

export default function ForgotPasswordPage() {
  return <Suspense><ForgotPassword /></Suspense>;
}

/**
 * Ask for a reset link. The answer is the SAME whether or not the email has an
 * account, so this page can't be used to find out who is signed up.
 */
function ForgotPassword() {
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setBusy(false);
    // Only a limit/network problem is shown; "no such user" is deliberately not revealed.
    if (error && /rate|limit|network|fetch/i.test(error.message)) setError('Too many attempts or a connection problem. Please wait a minute and try again.');
    else setSent(true);
  };

  return (
    <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-zinc-900/50 border border-zinc-800 rounded-2xl p-8">
        <h1 className="text-2xl font-black flex items-center gap-2"><KeyRound className="text-emerald-400" size={22} /> Reset your password</h1>
        {params.get('expired') && !sent && (
          <p role="alert" className="mt-4 text-sm text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
            That reset link has expired or was already used. Ask for a new one below.
          </p>
        )}
        {sent ? (
          <div className="mt-5 space-y-4" data-testid="reset-sent">
            <p className="text-zinc-300 flex items-start gap-2"><Mail size={18} className="text-emerald-400 mt-0.5 shrink-0" />
              If <b className="mx-1">{email}</b> has an account, we&apos;ve sent a link to reset the password. Check your inbox (and spam).</p>
            <Link href="/login" className="inline-block text-emerald-400 font-bold">Back to log in</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4">
            <p className="text-sm text-zinc-400">Enter the email you signed up with and we&apos;ll send you a link to choose a new password.</p>
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email"
              className="w-full bg-black/40 border border-zinc-800 rounded-xl px-4 py-3 text-sm focus:border-emerald-500 outline-none" />
            {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
            <button disabled={busy} className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl py-3 disabled:opacity-50">
              {busy ? 'Please wait…' : 'Send reset link'}
            </button>
            <Link href="/login" className="block text-center text-sm text-zinc-400 hover:text-white">Back to log in</Link>
          </form>
        )}
      </div>
    </div>
  );
}
