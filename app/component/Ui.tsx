import Link from 'next/link';
import { ArrowRight, GraduationCap, MessageSquare, Search, ShieldCheck, UserCheck } from 'lucide-react';
import type { TutorCard } from '@/lib/portal/queries';
import TutorCardView from './portal/TutorCardView';
import { btnGhost, btnPrimary } from './portal/ui';
import { LanguageToggle } from './LangProvider';
import { translator, type Lang } from '@/lib/i18n/dict';

const STEPS = [
  { icon: Search, title: 'home.s1.title', body: 'home.s1.body' },
  { icon: UserCheck, title: 'home.s2.title', body: 'home.s2.body' },
  { icon: MessageSquare, title: 'home.s3.title', body: 'home.s3.body' },
] as const;

/**
 * Landing page. Pure presentation: app/page.tsx fetches the real tutors from the
 * database and passes them in, so nothing here is placeholder content and the
 * component can be tested without a database.
 */
export default function HomeUI({ featured = [], lang = 'en' }: { featured?: TutorCard[]; lang?: Lang }) {
  const t = translator(lang);
  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col">
      <nav className="max-w-5xl w-full mx-auto px-4 h-16 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2 font-black tracking-tight">
          <span className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <GraduationCap size={18} className="text-emerald-400" />
          </span>
          ScholarGrid
        </Link>
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <Link href="/login" className={btnGhost}>{t('nav.login')}</Link>
          <Link href="/signup" className={btnPrimary}>{t('nav.signup')}</Link>
        </div>
      </nav>

      <main className="flex-1">
        <section className="max-w-4xl mx-auto px-4 text-center pt-16 pb-14">
          <div className="inline-flex items-center gap-2 bg-emerald-500/10 text-emerald-400 px-4 py-1.5 rounded-full text-xs font-bold mb-6 border border-emerald-500/20 uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5" /> {t('home.badge')}
          </div>
          <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight">
            {t('home.title1')} <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-cyan-400">{t('home.title2')}</span>
          </h1>
          <p className="text-zinc-400 max-w-2xl mx-auto mt-5 text-lg leading-relaxed">
            {t('home.lead')}
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center mt-8">
            <Link href="/signup?role=student" className={`${btnPrimary} px-8 py-4`}>{t('home.needTutor')} <ArrowRight size={16} /></Link>
            <Link href="/signup?role=tutor" className={`${btnGhost} px-8 py-4`}>{t('home.wantTeach')}</Link>
          </div>
        </section>

        <section className="max-w-5xl mx-auto px-4 pb-16 grid md:grid-cols-3 gap-4">
          {STEPS.map((s, i) => (
            <div key={s.title} className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-6">
              <span className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-400 mb-4"><s.icon size={20} /></span>
              <p className="text-xs font-bold text-zinc-500 mb-1">{t('home.step')} {(i + 1).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en')}</p>
              <p className="font-bold text-lg">{t(s.title)}</p>
              <p className="text-sm text-zinc-400 mt-1">{t(s.body)}</p>
            </div>
          ))}
        </section>

        {featured.length > 0 && (
          <section className="max-w-5xl mx-auto px-4 pb-20">
            <div className="flex items-end justify-between mb-4">
              <h2 className="text-xl font-bold">{t('home.featured')}</h2>
              <Link href="/tutors" className="text-sm text-emerald-400 hover:text-emerald-300 font-semibold">{t('home.seeAll')}</Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {featured.map((t) => <TutorCardView key={t.tutorId} tutor={t} />)}
            </div>
          </section>
        )}
      </main>

      <footer className="py-8 text-center text-zinc-600 text-xs border-t border-zinc-900">
        ScholarGrid · {t('brand.tagline')} · <Link href="/terms" className="hover:text-zinc-400">{t('footer.terms')}</Link> · <Link href="/privacy" className="hover:text-zinc-400">{t('footer.privacy')}</Link>
      </footer>
    </div>
  );
}
