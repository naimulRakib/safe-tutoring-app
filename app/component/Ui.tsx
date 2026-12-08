import Link from 'next/link';
import { ArrowRight, GraduationCap, MessageSquare, Search, ShieldCheck, UserCheck } from 'lucide-react';
import type { TutorCard } from '@/lib/portal/queries';
import TutorCardView from './portal/TutorCardView';
import { btnGhost, btnPrimary } from './portal/ui';

const STEPS = [
  { icon: Search, title: 'Post what you need', body: 'Choose the subject, class and area. It takes a minute.' },
  { icon: UserCheck, title: 'Tutors apply to you', body: 'Tutors who teach your subject in your area send you a message.' },
  { icon: MessageSquare, title: 'Chat, then choose', body: 'Talk in the app first. Phone numbers are shared only after you accept someone.' },
];

/**
 * Landing page. Pure presentation: app/page.tsx fetches the real tutors from the
 * database and passes them in, so nothing here is placeholder content and the
 * component can be tested without a database.
 */
export default function HomeUI({ featured = [] }: { featured?: TutorCard[] }) {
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
          <Link href="/login" className={btnGhost}>Log in</Link>
          <Link href="/signup" className={btnPrimary}>Sign up</Link>
        </div>
      </nav>

      <main className="flex-1">
        <section className="max-w-4xl mx-auto px-4 text-center pt-16 pb-14">
          <div className="inline-flex items-center gap-2 bg-emerald-500/10 text-emerald-400 px-4 py-1.5 rounded-full text-xs font-bold mb-6 border border-emerald-500/20 uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5" /> Your phone number stays private until you choose
          </div>
          <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight">
            Find a home tutor <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-cyan-400">in your area.</span>
          </h1>
          <p className="text-zinc-400 max-w-2xl mx-auto mt-5 text-lg leading-relaxed">
            Students post a tuition request. Tutors who match apply. You chat, pick the one you like, and review them afterwards.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center mt-8">
            <Link href="/signup?role=student" className={`${btnPrimary} px-8 py-4`}>I need a tutor <ArrowRight size={16} /></Link>
            <Link href="/signup?role=tutor" className={`${btnGhost} px-8 py-4`}>I want to teach</Link>
          </div>
        </section>

        <section className="max-w-5xl mx-auto px-4 pb-16 grid md:grid-cols-3 gap-4">
          {STEPS.map((s, i) => (
            <div key={s.title} className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-6">
              <span className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-400 mb-4"><s.icon size={20} /></span>
              <p className="text-xs font-bold text-zinc-500 mb-1">STEP {i + 1}</p>
              <p className="font-bold text-lg">{s.title}</p>
              <p className="text-sm text-zinc-400 mt-1">{s.body}</p>
            </div>
          ))}
        </section>

        {featured.length > 0 && (
          <section className="max-w-5xl mx-auto px-4 pb-20">
            <div className="flex items-end justify-between mb-4">
              <h2 className="text-xl font-bold">Tutors on ScholarGrid</h2>
              <Link href="/tutors" className="text-sm text-emerald-400 hover:text-emerald-300 font-semibold">See all tutors →</Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {featured.map((t) => <TutorCardView key={t.tutorId} tutor={t} />)}
            </div>
          </section>
        )}
      </main>

      <footer className="py-8 text-center text-zinc-600 text-xs border-t border-zinc-900">
        ScholarGrid · Home tutoring in Dhaka · <Link href="/terms" className="hover:text-zinc-400">Terms</Link> · <Link href="/privacy" className="hover:text-zinc-400">Privacy</Link>
      </footer>
    </div>
  );
}
