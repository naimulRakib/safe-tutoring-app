'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpen, ChevronRight, LockKeyhole, Mail } from 'lucide-react';
import { createClient } from '@/app/utils/supabase/client';
import { LanguageToggle, useT } from '@/app/component/LangProvider';

export default function LoginPage() {
  const supabase = createClient();
  const router = useRouter();
  const t = useT();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Already signed in? Go straight in.
  useEffect(() => {
    supabase.auth.getUser()
      .then(({ data: { user } }) => (user ? router.replace('/home') : setCheckingAuth(false)))
      .catch(() => setCheckingAuth(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setError(/confirm/i.test(error.message) ? t('login.err.unconfirmed')
          : /invalid|credentials|banned/i.test(error.message) ? t('login.err.wrong') : t('login.err.other'));
        return;
      }
      if (data.session) {
        // Back to the page that sent them here (set by the route protection), only ever a path on this site.
        const next = new URLSearchParams(window.location.search).get('next');
        const safeNext = next && /^\/[A-Za-z0-9/_\-]*$/.test(next) && !next.startsWith('//') ? next : '/home';
        router.refresh();
        router.replace(safeNext);
      }
    } catch {
      setError(t('login.err.other'));
    } finally {
      setLoading(false);
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center" aria-busy="true">
        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const input = 'w-full bg-zinc-950/50 border border-zinc-800 rounded-2xl py-4 pl-12 pr-4 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30 transition-all';

  return (
    <div className="min-h-screen bg-[#050505] text-white relative overflow-hidden flex items-center justify-center p-6">
      <div className="fixed inset-0 z-0 opacity-20 pointer-events-none"
        style={{ backgroundImage: 'radial-gradient(#10b981 0.5px, transparent 0.5px)', backgroundSize: '30px 30px' }} />
      <div className="absolute top-4 right-4 z-10"><LanguageToggle /></div>

      <main className="w-full max-w-md relative z-10">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-3 font-black text-3xl tracking-tight">
            <span className="w-10 h-10 bg-emerald-500 text-black rounded-xl flex items-center justify-center"><BookOpen size={24} /></span>
            Scholar<span className="text-emerald-500 -ml-3">Grid</span>
          </Link>
        </div>

        <div className="bg-zinc-900/40 border border-zinc-800 rounded-[2rem] p-8 shadow-2xl">
          <h1 className="text-2xl font-black">{t('login.title')}</h1>
          <p className="text-sm text-zinc-400 mt-1">{t('login.subtitle')}</p>

          <form onSubmit={handleLogin} className="space-y-5 mt-6">
            {error && <p role="alert" data-testid="login-error" className="bg-red-500/10 border border-red-500/30 text-red-300 text-sm rounded-xl px-4 py-3">{error}</p>}
            <label className="block space-y-2">
              <span className="text-sm font-medium text-zinc-300">{t('login.email')}</span>
              <span className="relative block">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" aria-hidden />
                <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
              </span>
            </label>
            <label className="block space-y-2">
              <span className="text-sm font-medium text-zinc-300">{t('login.password')}</span>
              <span className="relative block">
                <LockKeyhole className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" aria-hidden />
                <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
              </span>
            </label>
            <button type="submit" disabled={loading}
              className="w-full bg-emerald-500 text-black font-black py-4 rounded-2xl hover:bg-emerald-400 transition-all active:scale-[0.98] disabled:opacity-50 flex justify-center items-center gap-2">
              {loading ? <span className="w-5 h-5 border-2 border-black/30 border-t-black rounded-full animate-spin" aria-label="…" /> : <>{t('login.submit')} <ChevronRight size={18} aria-hidden /></>}
            </button>
          </form>

          <div className="mt-6 pt-6 border-t border-zinc-800 text-center space-y-3 text-sm">
            <Link href="/forgot-password" className="block text-zinc-400 hover:text-emerald-400">{t('login.forgot')}</Link>
            <p className="text-zinc-400">{t('login.new')} <Link href="/signup" className="text-emerald-400 font-bold hover:text-emerald-300">{t('login.create')}</Link></p>
          </div>
        </div>
      </main>
    </div>
  );
}
