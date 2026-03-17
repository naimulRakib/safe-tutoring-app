/**
 * app/(protected)/radar/students/page.tsx
 *
 * Student Radar — TUTOR ONLY.
 * Direct URL: /radar/students  (also accessible via /radar?view=students tab)
 *
 * Shows students who are actively looking for a tutor, filtered to the tutor's
 * zone. Only PUBLIC non-personal info is displayed — no full name, no contact,
 * no GPS. Data comes from the SECURITY DEFINER function that bypasses RLS.
 */

import { Suspense } from 'react';
import Link from 'next/link';
import {
  MapPin, BookOpen, DollarSign, ArrowRight, Users,
  Radar, ShieldCheck, GraduationCap, Sparkles, Briefcase,
} from 'lucide-react';
import { createClient } from '@/app/utils/supabase/server';
import { fetchStudentsInTutorZone } from '@/app/actions/nearby-students';
import type { NearbyStudent } from '@/app/db/schema';

// ── Page ─────────────────────────────────────────────────────────────────────

export default async function StudentRadarPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center">
        <p className="text-zinc-500">Please sign in to use the radar.</p>
      </div>
    );
  }

  // Role gate — tutors only
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profile?.role !== 'tutor') {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center">
        <div className="text-center space-y-3">
          <ShieldCheck size={40} className="text-zinc-700 mx-auto" />
          <p className="text-zinc-400 font-bold">This radar is for tutors only.</p>
          <Link href="/radar" className="text-emerald-400 text-sm hover:underline">
            Go to Tutor Finder →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100 font-sans pb-20">
      {/* Dot grid */}
      <div
        className="fixed inset-0 z-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(#6366f1 0.5px, transparent 0.5px)`,
          backgroundSize: '24px 24px',
        }}
      />
      <div className="absolute top-0 left-0 w-full h-72 bg-gradient-to-b from-indigo-900/20 to-transparent pointer-events-none" />

      <main className="relative z-10 max-w-5xl mx-auto pt-16 px-6">

        {/* Header */}
        <div className="mb-10">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center">
              <Radar size={18} className="text-indigo-400" />
            </div>
            <h1 className="text-3xl font-black text-white tracking-tight">
              Student Radar
            </h1>
          </div>
          <p className="text-zinc-400 text-sm ml-13">
            Students actively looking for a tutor in{' '}
            <span className="text-indigo-400 font-bold">your zone</span>.
            Only public info shown — subjects, class level, and budget.
          </p>

          {/* Nav toggle */}
          <div className="mt-4 flex items-center gap-1.5 bg-zinc-900/60 border border-zinc-800 rounded-2xl p-1.5 w-fit">
            <Link
              href="/radar?view=jobs"
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold
                         text-zinc-400 hover:text-white hover:bg-zinc-800 transition-all"
            >
              <Briefcase size={12} /> Job Requests
            </Link>
            <span
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold
                         bg-indigo-500 text-white shadow-lg shadow-indigo-500/20"
            >
              <Radar size={12} /> Student Profiles
            </span>
          </div>
        </div>

        {/* Results */}
        <Suspense fallback={<StudentRadarSkeleton />}>
          <StudentResults tutorId={user.id} />
        </Suspense>

      </main>
    </div>
  );
}

// ── Data Fetching RSC ─────────────────────────────────────────────────────────

async function StudentResults({ tutorId }: { tutorId: string }) {
  const students = await fetchStudentsInTutorZone(tutorId);

  if (students.length === 0) {
    return <EmptyState />;
  }

  const primary  = students.filter((s) => s.match_type === 'PRIMARY');
  const optional = students.filter((s) => s.match_type === 'OPTIONAL');

  return (
    <div className="space-y-10">
      {/* Privacy info banner */}
      <div className="flex items-start gap-3 bg-indigo-500/5 border border-indigo-500/20 rounded-2xl p-4">
        <ShieldCheck size={15} className="text-indigo-400 mt-0.5 shrink-0" />
        <p className="text-zinc-500 text-xs leading-relaxed">
          Only public info is shown. Students must enable{' '}
          <span className="text-indigo-400 font-semibold">Looking for Tutor</span>{' '}
          in their profile to appear here. No personal contact details are exposed.
        </p>
      </div>

      {primary.length > 0 && (
        <section>
          <div className="flex items-center gap-2 mb-4">
            <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
            <h2 className="text-xs font-black uppercase tracking-widest text-indigo-400">
              In Your Zone — {primary.length} student{primary.length !== 1 ? 's' : ''}
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {primary.map((s) => <StudentCard key={s.id} student={s} />)}
          </div>
        </section>
      )}

      {optional.length > 0 && (
        <section>
          <div className="flex items-center gap-2 mb-4">
            <span className="w-2 h-2 rounded-full bg-zinc-500" />
            <h2 className="text-xs font-black uppercase tracking-widest text-zinc-500">
              Prefer Your Zone — {optional.length} student{optional.length !== 1 ? 's' : ''}
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {optional.map((s) => <StudentCard key={s.id} student={s} />)}
          </div>
        </section>
      )}
    </div>
  );
}

// ── Student Card ──────────────────────────────────────────────────────────────

function StudentCard({ student }: { student: NearbyStudent }) {
  const isPrimary = student.match_type === 'PRIMARY';

  const budgetLabel = (() => {
    if (student.budget_min && student.budget_max)
      return `৳${student.budget_min.toLocaleString()}–${student.budget_max.toLocaleString()} / mo`;
    if (student.budget_min)
      return `৳${student.budget_min.toLocaleString()}+ / mo`;
    if (student.budget_max)
      return `Up to ৳${student.budget_max.toLocaleString()} / mo`;
    return 'Budget flexible';
  })();

  return (
    <div className="bg-zinc-900/40 border border-zinc-800/60 rounded-[2rem] p-6 flex flex-col gap-5
                    hover:border-zinc-700 transition-all">

      {/* Top row */}
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-black text-white text-base">{student.display_name}</span>
            {isPrimary && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full
                               bg-indigo-500/10 border border-indigo-500/30
                               text-indigo-300 text-[9px] font-black uppercase tracking-wider">
                <Sparkles size={8} /> Zone Match
              </span>
            )}
          </div>

          {student.grade_level && (
            <div className="flex items-center gap-1 text-zinc-500 text-xs">
              <GraduationCap size={10} className="text-indigo-400" />
              {student.grade_level}
            </div>
          )}

          {student.primary_area && (
            <div className="flex items-center gap-1 text-zinc-500 text-xs">
              <MapPin size={10} className="text-emerald-400" />
              {student.primary_area}
            </div>
          )}
        </div>

        <div className="w-11 h-11 rounded-2xl bg-indigo-500/10 border border-indigo-500/20
                        flex items-center justify-center flex-shrink-0">
          <Users size={18} className="text-indigo-400" />
        </div>
      </div>

      {/* Subjects */}
      {student.subjects_needed.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {student.subjects_needed.slice(0, 5).map((sub, i) => (
            <span key={i}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg
                         bg-zinc-950 border border-zinc-800 text-zinc-300 text-[11px] font-bold">
              <BookOpen size={9} className="text-indigo-400" />
              {sub}
            </span>
          ))}
          {student.subjects_needed.length > 5 && (
            <span className="px-2.5 py-1 text-zinc-600 text-[11px] font-bold">
              +{student.subjects_needed.length - 5}
            </span>
          )}
        </div>
      )}

      {/* Preferred areas badges */}
      {student.preferred_areas.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-zinc-600 text-[10px] font-bold uppercase tracking-wider">Prefers:</span>
          {student.preferred_areas.slice(0, 3).map((area, i) => (
            <span key={i}
              className="flex items-center gap-1 px-2 py-0.5 rounded-lg
                         bg-emerald-500/5 border border-emerald-500/20
                         text-emerald-600 text-[10px] font-bold">
              <MapPin size={8} /> {area}
            </span>
          ))}
        </div>
      )}

      {/* Budget */}
      <div className="flex items-center gap-1.5 text-xs text-zinc-400">
        <DollarSign size={12} className="text-emerald-500" />
        {budgetLabel}
      </div>

      {/* CTA */}
      <Link
        href={`/applications/new?to=${student.id}`}
        className="mt-auto w-full bg-indigo-500/10 hover:bg-indigo-500/20
                   border border-indigo-500/30 hover:border-indigo-500/60
                   text-indigo-300 font-bold py-3 rounded-2xl text-xs
                   flex items-center justify-center gap-2 transition-all
                   uppercase tracking-wider"
      >
        Send Request <ArrowRight size={13} />
      </Link>
    </div>
  );
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

function StudentRadarSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i}
          className="bg-zinc-900/40 border border-zinc-800/60 rounded-[2rem] p-6 space-y-5 animate-pulse">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2 flex-1">
              <div className="h-4 w-28 bg-zinc-800 rounded" />
              <div className="h-3 w-20 bg-zinc-800/60 rounded" />
              <div className="h-3 w-16 bg-zinc-800/60 rounded" />
            </div>
            <div className="w-11 h-11 bg-zinc-800 rounded-2xl" />
          </div>
          <div className="flex gap-2">
            <div className="h-6 w-20 bg-zinc-800 rounded-lg" />
            <div className="h-6 w-16 bg-zinc-800 rounded-lg" />
          </div>
          <div className="h-3 w-32 bg-zinc-800/60 rounded" />
          <div className="h-11 w-full bg-zinc-800 rounded-2xl" />
        </div>
      ))}
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="w-20 h-20 rounded-[2rem] bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-6">
        <Radar size={36} className="text-zinc-700" />
      </div>
      <h2 className="text-white font-black text-xl mb-2">No Students in Your Zone</h2>
      <p className="text-zinc-500 text-sm max-w-sm leading-relaxed">
        No students with <span className="text-indigo-400 font-bold">Looking for Tutor</span> enabled
        were found in your zone. Students appear here once they update their profile.
      </p>
      <p className="text-zinc-600 text-xs mt-3 max-w-xs">
        Make sure your tutor profile has a <span className="text-emerald-400 font-bold">Primary Area</span> set
        so zone-matching works.
      </p>
      <Link
        href="/jobs/feed"
        className="mt-8 bg-indigo-500 hover:bg-indigo-400 text-white font-black px-8 py-3
                   rounded-2xl text-sm flex items-center gap-2 transition-all"
      >
        Browse Job Feed <ArrowRight size={16} />
      </Link>
    </div>
  );
}
