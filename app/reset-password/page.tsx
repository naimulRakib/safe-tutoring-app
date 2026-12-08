'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { KeyRound } from 'lucide-react';
import { createClient } from '@/app/utils/supabase/client';

/** Reached from the emailed link (via /auth/callback, which signs the person in for this). */
export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => setReady(!!data.user));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) { setError('Use at least 8 characters.'); return; }
    if (password !== confirm) { setError('The two passwords are not the same.'); return; }
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password });
    setBusy(false);
    if (error) { setError(/same|different/i.test(error.message) ? 'Choose a password different from the old one.' : 'That did not work. Please ask for a new reset link.'); return; }
    router.replace('/home');
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-zinc-900/50 border border-zinc-800 rounded-2xl p-8">
        <h1 className="text-2xl font-black flex items-center gap-2"><KeyRound className="text-emerald-400" size={22} /> Choose a new password</h1>
        {ready === false ? (
          <div className="mt-5 space-y-3">
            <p className="text-zinc-300">This page only works from the link in a reset email, and that link has expired or was already used.</p>
            <Link href="/forgot-password" className="text-emerald-400 font-bold">Send a new reset link</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4">
            <input type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New password (at least 8 characters)" aria-label="New password"
              className="w-full bg-black/40 border border-zinc-800 rounded-xl px-4 py-3 text-sm focus:border-emerald-500 outline-none" />
            <input type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type it again" aria-label="Confirm new password"
              className="w-full bg-black/40 border border-zinc-800 rounded-xl px-4 py-3 text-sm focus:border-emerald-500 outline-none" />
            {error && <p role="alert" data-testid="form-error" className="text-sm text-red-300">{error}</p>}
            <button disabled={busy || ready === null} className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl py-3 disabled:opacity-50">
              {busy ? 'Please wait…' : 'Save new password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
