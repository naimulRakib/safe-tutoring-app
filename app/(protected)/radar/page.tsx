/**
 * app/(protected)/radar/page.tsx
 *
 * Role-aware radar RSC.
 *
 * • STUDENT role  → Nearby Tutors   (spatial query on tutors.location)
 * • TUTOR  role   → Two tabs:
 *     "Job Requests"   — open tuition_jobs near GPS location
 *     "Students Radar" — students in tutor's zone (zone-matched, no GPS needed)
 *
 * Authorization layers:
 *   1. middleware.ts redirects unauthenticated users to /login
 *   2. This RSC validates the session via getUser() (cryptographic, not cookie-only)
 *   3. Role is read from profiles and drives which view is rendered
 *
 * Geo-location flow:
 *   - Reads signed sg-geo HttpOnly cookie set by LocationGate → /api/set-geo-cookie
 *   - navigator.geolocation is NEVER called server-side (Node.js has no such API)
 *
 * Tab system (tutor view only):
 *   - ?view=jobs     → GPS-based job requests (default)
 *   - ?view=students → zone-based student radar (no GPS needed)
 */

import { Suspense } from 'react';
import Link from 'next/link';
import {
  MapPin, ShieldCheck, GraduationCap, DollarSign,
  Clock, BookOpen, Navigation, ArrowRight, Star,
  Briefcase, Users, Radar, MessageSquare, BookMarked,
} from 'lucide-react';

import { readGeoCookie, type GeoPayload } from '@/app/utils/geo-cookie';
import { fetchNearbyTutors } from '@/app/actions/nearby-tutors';
import { fetchNearbyJobs } from '@/app/actions/nearby-jobs';
import { fetchStudentsInTutorZone } from '@/app/actions/nearby-students';
import { createClient } from '@/app/utils/supabase/server';
import LocationGate from './LocationGate';
import type { NearbyTutor, NearbyJob, NearbyStudent } from '@/app/db/schema';

// ── Config ────────────────────────────────────────────────────────────────────

const DEFAULT_RADIUS_METRES = 5_000;

// ── Page entry ────────────────────────────────────────────────────────────────

export default async function RadarPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view = 'jobs' } = await searchParams;

  // ── geo check ───────────────────────────────────────────────────────────────
  const geo = await readGeoCookie();
  if (!geo) {
    return <LocationGate />;
  }

  // ── auth + role check ──────────────────────────────────────────────────────
  // getUser() validates the JWT server-side — never use getSession() here.
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return <LocationGate />;
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();
  const role = (profile?.role as string | undefined) ?? 'stranger';

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100 font-sans selection:bg-emerald-500/30 pb-20">
      {/* Dot grid background */}
      <div
        className="fixed inset-0 z-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(#10b981 0.5px, transparent 0.5px)`,
          backgroundSize: '24px 24px',
        }}
      />
      <div className="absolute top-0 left-0 w-full h-72 bg-gradient-to-b from-emerald-900/20 to-transparent pointer-events-none" />

      <main className="relative z-10 max-w-5xl mx-auto pt-16 px-6">

        {role === 'tutor' ? (
          // ── TUTOR VIEW ───────────────────────────────────────────────────────
          <>
            {/* Page header */}
            <div className="mb-8">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
                  <Radar size={18} className="text-emerald-400" />
                </div>
                <h1 className="text-3xl font-black text-white tracking-tight">
                  Tutor Radar
                </h1>
              </div>
              <p className="text-zinc-400 text-sm ml-13">
                Find open job requests near you or discover students looking for
                a tutor in your zone.
              </p>
            </div>

            {/* Tab bar — pure <Link> navigation, no client JS */}
            <TutorRadarTabs activeView={view} />

            {/* Content pane */}
            <Suspense fallback={<RadarSkeleton />}>
              {view === 'students' ? (
                <StudentResults tutorId={user.id} />
              ) : (
                <JobResults geo={geo} radiusMeters={DEFAULT_RADIUS_METRES} />
              )}
            </Suspense>
          </>
        ) : (
          // ── STUDENT VIEW: nearby tutors ────────────────────────────────────
          <>
            <div className="mb-10">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
                  <Navigation size={18} className="text-emerald-400" />
                </div>
                <h1 className="text-3xl font-black text-white tracking-tight">
                  Nearby Tutors
                </h1>
              </div>
              <p className="text-zinc-400 text-sm ml-13">
                Showing tutors within{' '}
                <span className="text-emerald-400 font-bold">
                  {DEFAULT_RADIUS_METRES / 1000} km
                </span>{' '}
                of your location — sorted by distance.
              </p>
            </div>

            <Suspense fallback={<RadarSkeleton />}>
              <TutorResults geo={geo} radiusMeters={DEFAULT_RADIUS_METRES} />
            </Suspense>
          </>
        )}
      </main>
    </div>
  );
}

// ── Tutor radar tab bar ────────────────────────────────────────────────────────

function TutorRadarTabs({ activeView }: { activeView: string }) {
  const isJobs = activeView !== 'students';
  const isStudents = activeView === 'students';

  return (
    <div className="flex gap-1.5 mb-8 bg-zinc-900/60 border border-zinc-800 rounded-2xl p-1.5">
      <Link
        href="/radar?view=jobs"
        className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all ${
          isJobs
            ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20'
            : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
        }`}
      >
        <Briefcase size={13} />
        Job Requests
      </Link>
      <Link
        href="/radar?view=students"
        className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all ${
          isStudents
            ? 'bg-violet-500 text-white shadow-lg shadow-violet-500/20'
            : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
        }`}
      >
        <Users size={13} />
        Students Radar
      </Link>
    </div>
  );
}

// ── TUTOR VIEW: job results RSC ───────────────────────────────────────────────

async function JobResults({
  geo,
  radiusMeters,
}: {
  geo: GeoPayload;
  radiusMeters: number;
}) {
  const jobs = await fetchNearbyJobs({
    lat: geo.lat,
    lng: geo.lng,
    radiusMeters,
    subject: 'all',
  });

  if (jobs.length === 0) {
    return <JobEmptyState radiusKm={radiusMeters / 1000} />;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {jobs.map((job) => (
        <JobCard key={job.id} job={job} />
      ))}
    </div>
  );
}

// ── Job card ──────────────────────────────────────────────────────────────────

function JobCard({ job }: { job: NearbyJob }) {
  const distanceLabel =
    job.distance_metres < 1_000
      ? `${Math.round(job.distance_metres)} m`
      : `${(job.distance_metres / 1_000).toFixed(1)} km`;

  return (
    <div className="bg-zinc-900/40 border border-zinc-800/60 rounded-[2rem] p-6 flex flex-col gap-5 hover:border-zinc-700 transition-all">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-widest">
            <Briefcase size={9} /> Open Request
          </span>
          <h2 className="text-lg font-black text-white">{job.subject}</h2>
          <div className="flex items-center gap-1.5 text-zinc-500 text-xs">
            <MapPin size={12} className="text-emerald-500" />
            {job.location}
          </div>
        </div>
        <div className="shrink-0 flex flex-col items-center bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2">
          <span className="text-emerald-400 font-black text-sm leading-none">
            {distanceLabel}
          </span>
          <span className="text-emerald-700 text-[9px] font-mono mt-0.5 uppercase">
            away
          </span>
        </div>
      </div>

      <p className="text-zinc-400 text-xs leading-relaxed line-clamp-2">
        {job.description}
      </p>

      <div className="flex items-center gap-4 text-xs text-zinc-400">
        <span className="flex items-center gap-1.5">
          <DollarSign size={12} className="text-emerald-500" />
          ৳{job.hourly_rate.toLocaleString()} / hr
        </span>
        <span className="flex items-center gap-1.5">
          <Clock size={12} className="text-zinc-500" />
          {new Date(job.created_at).toLocaleDateString()}
        </span>
      </div>

      <Link
        href={`/jobs/${job.id}/apply`}
        className="mt-auto w-full bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 hover:border-emerald-500/60
                   text-emerald-300 font-bold py-3 rounded-2xl text-xs flex items-center justify-center gap-2
                   transition-all uppercase tracking-wider"
      >
        View &amp; Apply <ArrowRight size={14} />
      </Link>
    </div>
  );
}

// ── TUTOR VIEW: student radar RSC ─────────────────────────────────────────────

async function StudentResults({ tutorId }: { tutorId: string }) {
  const students = await fetchStudentsInTutorZone(tutorId);

  if (students.length === 0) {
    return <StudentEmptyState />;
  }

  const primaryStudents = students.filter((s) => s.match_type === 'PRIMARY');
  const optionalStudents = students.filter((s) => s.match_type === 'OPTIONAL');

  return (
    <div className="space-y-10">
      {/* Info banner */}
      <div className="flex items-start gap-3 bg-violet-500/5 border border-violet-500/20 rounded-2xl p-4">
        <Radar size={16} className="text-violet-400 mt-0.5 shrink-0" />
        <p className="text-zinc-400 text-xs leading-relaxed">
          Students whose home area or preferred teaching zones match your
          registered zone. Only public info is shown — name, class level,
          subjects, and budget. No personal contact details are exposed.
        </p>
      </div>

      {primaryStudents.length > 0 && (
        <section>
          <h2 className="text-xs font-black uppercase tracking-widest text-violet-400 mb-4 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-violet-400 inline-block" />
            In Your Zone ({primaryStudents.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {primaryStudents.map((s) => (
              <StudentCard key={s.id} student={s} />
            ))}
          </div>
        </section>
      )}

      {optionalStudents.length > 0 && (
        <section>
          <h2 className="text-xs font-black uppercase tracking-widest text-zinc-500 mb-4 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-zinc-500 inline-block" />
            Willing to Travel to Your Zone ({optionalStudents.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {optionalStudents.map((s) => (
              <StudentCard key={s.id} student={s} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ── Student card ──────────────────────────────────────────────────────────────

function StudentCard({ student }: { student: NearbyStudent }) {
  const budget =
    student.budget_min && student.budget_max
      ? `৳${student.budget_min.toLocaleString()}–${student.budget_max.toLocaleString()} / mo`
      : student.budget_min
      ? `৳${student.budget_min.toLocaleString()}+ / mo`
      : 'Budget not specified';

  const isPrimary = student.match_type === 'PRIMARY';

  return (
    <div className="bg-zinc-900/40 border border-zinc-800/60 rounded-[2rem] p-6 flex flex-col gap-5 hover:border-zinc-700 transition-all">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1.5">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-widest border ${
              isPrimary
                ? 'bg-violet-500/10 text-violet-400 border-violet-500/20'
                : 'bg-zinc-800/60 text-zinc-500 border-zinc-700/40'
            }`}
          >
            <Users size={9} />
            {isPrimary ? 'Same Zone' : 'Preferred Zone'}
          </span>

          <h2 className="text-lg font-black text-white">
            {student.display_name}
          </h2>

          {student.grade_level && (
            <div className="flex items-center gap-1.5 text-zinc-500 text-xs">
              <BookMarked size={12} className="text-violet-400" />
              {student.grade_level}
            </div>
          )}

          {student.primary_area && (
            <div className="flex items-center gap-1.5 text-zinc-500 text-xs">
              <MapPin size={12} className="text-emerald-500" />
              {student.primary_area}
            </div>
          )}
        </div>

        <div className="shrink-0 w-12 h-12 rounded-2xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center">
          <GraduationCap size={20} className="text-violet-400" />
        </div>
      </div>

      {/* Subjects needed */}
      {student.subjects_needed.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {student.subjects_needed.slice(0, 5).map((sub, i) => (
            <span
              key={i}
              className="px-2.5 py-1 bg-zinc-950 border border-zinc-800 rounded-lg text-[10px] font-bold text-zinc-400"
            >
              {sub}
            </span>
          ))}
          {student.subjects_needed.length > 5 && (
            <span className="px-2.5 py-1 text-zinc-600 text-[10px] font-bold">
              +{student.subjects_needed.length - 5}
            </span>
          )}
        </div>
      )}

      {/* Preferred areas */}
      {student.preferred_areas.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-zinc-600 text-[10px] font-bold uppercase tracking-wider">
            Prefers:
          </span>
          {student.preferred_areas.slice(0, 3).map((area, i) => (
            <span
              key={i}
              className="flex items-center gap-1 px-2 py-0.5 bg-emerald-500/5 border border-emerald-500/20 rounded-lg text-[10px] font-bold text-emerald-600"
            >
              <MapPin size={8} />
              {area}
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-4 text-xs text-zinc-400">
        <span className="flex items-center gap-1.5">
          <DollarSign size={12} className="text-emerald-500" />
          {budget}
        </span>
      </div>

      <Link
        href={`/studentprofile/${student.id}`}
        className="mt-auto w-full bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/30 hover:border-violet-500/60
                   text-violet-300 font-bold py-3 rounded-2xl text-xs flex items-center justify-center gap-2
                   transition-all uppercase tracking-wider"
      >
        <MessageSquare size={13} />
        View &amp; Contact
      </Link>
    </div>
  );
}

// ── STUDENT VIEW: tutor results RSC ───────────────────────────────────────────

async function TutorResults({
  geo,
  radiusMeters,
}: {
  geo: GeoPayload;
  radiusMeters: number;
}) {
  const tutors = await fetchNearbyTutors({
    lat: geo.lat,
    lng: geo.lng,
    radiusMeters,
    subject: 'all',
  });

  if (tutors.length === 0) {
    return <TutorEmptyState radiusKm={radiusMeters / 1000} />;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {tutors.map((tutor) => (
        <TutorCard key={tutor.id} tutor={tutor} />
      ))}
    </div>
  );
}

// ── Tutor card ─────────────────────────────────────────────────────────────────

function TutorCard({ tutor }: { tutor: NearbyTutor }) {
  const name =
    tutor.basic_info?.full_name ||
    tutor.username ||
    'Tutor';

  const distanceLabel =
    tutor.distance_metres < 1_000
      ? `${Math.round(tutor.distance_metres)} m`
      : `${(tutor.distance_metres / 1_000).toFixed(1)} km`;

  const subjects: string[] = (() => {
    const raw = tutor.teaching_details?.subject_pref;
    if (!raw) return [];
    return Array.isArray(raw)
      ? raw
      : String(raw)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
  })();

  const salary = tutor.teaching_details?.salary_min
    ? `৳${tutor.teaching_details.salary_min.toLocaleString()}${
        tutor.teaching_details.salary_max
          ? `–${tutor.teaching_details.salary_max.toLocaleString()}`
          : '+'
      } / mo`
    : 'Negotiable';

  return (
    <div className="bg-zinc-900/40 border border-zinc-800/60 rounded-[2rem] p-6 flex flex-col gap-5 hover:border-zinc-700 transition-all">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-black text-white">{name}</h2>
            {tutor.varsity_verified && (
              <span className="inline-flex items-center gap-1 bg-blue-500/10 text-blue-400 border border-blue-500/20 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest">
                <ShieldCheck size={9} /> Varsity
              </span>
            )}
          </div>

          {tutor.varsity_verified && tutor.varsity_infos?.university && (
            <div className="flex items-center gap-1.5 text-zinc-500 text-xs">
              <GraduationCap size={12} className="text-purple-400" />
              {tutor.varsity_infos.university}
            </div>
          )}

          <div className="flex items-center gap-1.5 text-zinc-500 text-xs">
            <MapPin size={12} className="text-emerald-500" />
            {tutor.primary_area}
          </div>
        </div>

        <div className="shrink-0 flex flex-col items-center bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2">
          <span className="text-emerald-400 font-black text-sm leading-none">
            {distanceLabel}
          </span>
          <span className="text-emerald-700 text-[9px] font-mono mt-0.5 uppercase">
            away
          </span>
        </div>
      </div>

      {subjects.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {subjects.slice(0, 5).map((sub, i) => (
            <span
              key={i}
              className="px-2.5 py-1 bg-zinc-950 border border-zinc-800 rounded-lg text-[10px] font-bold text-zinc-400"
            >
              {sub}
            </span>
          ))}
          {subjects.length > 5 && (
            <span className="px-2.5 py-1 text-zinc-600 text-[10px] font-bold">
              +{subjects.length - 5}
            </span>
          )}
        </div>
      )}

      <div className="flex items-center gap-4 text-xs text-zinc-400">
        <span className="flex items-center gap-1.5">
          <DollarSign size={12} className="text-emerald-500" />
          {salary}
        </span>
        {tutor.teaching_details?.days_per_week && (
          <span className="flex items-center gap-1.5">
            <Clock size={12} className="text-zinc-500" />
            {tutor.teaching_details.days_per_week} days/wk
          </span>
        )}
        {tutor.teaching_details?.class_pref && (
          <span className="flex items-center gap-1.5">
            <BookOpen size={12} className="text-zinc-500" />
            {tutor.teaching_details.class_pref}
          </span>
        )}
      </div>

      <Link
        href={`/tutorprofile/${tutor.id}`}
        className="mt-auto w-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-emerald-500/40
                   text-white font-bold py-3 rounded-2xl text-xs flex items-center justify-center gap-2
                   transition-all uppercase tracking-wider"
      >
        View Profile <ArrowRight size={14} />
      </Link>
    </div>
  );
}

// ── Skeleton (shared) ──────────────────────────────────────────────────────────

function RadarSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="bg-zinc-900/40 border border-zinc-800/60 rounded-[2rem] p-6 space-y-5 animate-pulse"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="h-5 w-36 bg-zinc-800 rounded-lg" />
              <div className="h-3 w-28 bg-zinc-800/60 rounded" />
              <div className="h-3 w-20 bg-zinc-800/60 rounded" />
            </div>
            <div className="w-16 h-14 bg-zinc-800/60 rounded-xl shrink-0" />
          </div>
          <div className="flex gap-2">
            <div className="h-6 w-16 bg-zinc-800 rounded-lg" />
            <div className="h-6 w-20 bg-zinc-800 rounded-lg" />
            <div className="h-6 w-14 bg-zinc-800 rounded-lg" />
          </div>
          <div className="h-4 w-48 bg-zinc-800/60 rounded" />
          <div className="h-11 w-full bg-zinc-800 rounded-2xl" />
        </div>
      ))}
    </div>
  );
}

// ── Empty states ───────────────────────────────────────────────────────────────

function TutorEmptyState({ radiusKm }: { radiusKm: number }) {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="w-20 h-20 rounded-[2rem] bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-6">
        <Star size={36} className="text-zinc-700" />
      </div>
      <h2 className="text-white font-black text-xl mb-2">No Tutors Found Nearby</h2>
      <p className="text-zinc-500 text-sm max-w-xs">
        No tutors were found within{' '}
        <span className="text-emerald-400 font-bold">{radiusKm} km</span> of your
        location. Try searching by subject or browse all tutors.
      </p>
      <Link
        href="/gps"
        className="mt-8 bg-emerald-500 hover:bg-emerald-400 text-black font-black px-8 py-3 rounded-2xl text-sm flex items-center gap-2 transition-all"
      >
        Browse All Tutors <ArrowRight size={16} />
      </Link>
    </div>
  );
}

function JobEmptyState({ radiusKm }: { radiusKm: number }) {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="w-20 h-20 rounded-[2rem] bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-6">
        <Briefcase size={36} className="text-zinc-700" />
      </div>
      <h2 className="text-white font-black text-xl mb-2">No Student Requests Nearby</h2>
      <p className="text-zinc-500 text-sm max-w-xs">
        No open tuition requests found within{' '}
        <span className="text-emerald-400 font-bold">{radiusKm} km</span>.
        Check back later or browse all open listings.
      </p>
      <Link
        href="/jobs/feed"
        className="mt-8 bg-emerald-500 hover:bg-emerald-400 text-black font-black px-8 py-3 rounded-2xl text-sm flex items-center gap-2 transition-all"
      >
        Browse All Jobs <ArrowRight size={16} />
      </Link>
    </div>
  );
}

function StudentEmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="w-20 h-20 rounded-[2rem] bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-6">
        <Users size={36} className="text-zinc-700" />
      </div>
      <h2 className="text-white font-black text-xl mb-2">No Students in Your Zone</h2>
      <p className="text-zinc-500 text-sm max-w-xs">
        No students have listed your registered zone as their home area or
        preferred teaching location yet. Check back as more students join.
      </p>
      <p className="text-zinc-600 text-xs mt-3 max-w-xs">
        Make sure your tutor profile has a{' '}
        <span className="text-emerald-400 font-bold">Primary Area</span> set so
        zone matching works correctly.
      </p>
      <Link
        href="/jobs/feed"
        className="mt-8 bg-violet-500 hover:bg-violet-400 text-white font-black px-8 py-3 rounded-2xl text-sm flex items-center gap-2 transition-all"
      >
        Browse Job Listings <ArrowRight size={16} />
      </Link>
    </div>
  );
}
