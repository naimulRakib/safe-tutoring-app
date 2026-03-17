/**
 * app/(protected)/jobs/TutorJobFeed.tsx
 *
 * React Server Component — tutor role only.
 * Shows open tuition jobs with application counts, subjects, budget, and apply links.
 */

import type { JSX } from 'react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { unstable_cache } from 'next/cache';
import { eq } from 'drizzle-orm';
import { createClient } from '@/app/utils/supabase/server';
import { db } from '@/app/db/client';
import { tuitionJobs, type PublicJob } from '@/app/db/schema';
import {
  MapPin, DollarSign, Users, ArrowRight, Briefcase, Calendar, Clock,
} from 'lucide-react';

// ── env guard ────────────────────────────────────────────────────────────────
if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
  throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set.');
}

// ── cached data fetcher ──────────────────────────────────────────────────────

const fetchOpenJobs = unstable_cache(
  async (): Promise<PublicJob[]> => {
    try {
      const rows = await db
        .select({
          id:                tuitionJobs.id,
          subject:           tuitionJobs.subject,
          location:          tuitionJobs.location,
          hourly_rate:       tuitionJobs.hourly_rate,
          description:       tuitionJobs.description,
          created_at:        tuitionJobs.created_at,
          application_count: tuitionJobs.application_count,
          subjects:          tuitionJobs.subjects,
          budget_min:        tuitionJobs.budget_min,
          budget_max:        tuitionJobs.budget_max,
          student_area:      tuitionJobs.student_area,
          status:            tuitionJobs.status,
        })
        .from(tuitionJobs)
        .where(eq(tuitionJobs.status, 'open'));
      return rows.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      ) as PublicJob[];
    } catch (error) {
      console.error('[TutorJobFeed] fetchOpenJobs error:', error);
      throw error;
    }
  },
  ['open-jobs'],
  { revalidate: 60, tags: ['job-feed'] },
);

// ── sub-components ────────────────────────────────────────────────────────────

function Forbidden(): JSX.Element {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-8">
      <div className="text-center">
        <p className="text-4xl font-bold text-red-500">403</p>
        <p className="mt-2 text-lg text-gray-400">
          You do not have permission to view this page.
        </p>
      </div>
    </div>
  );
}

function JobCard({ job }: { job: PublicJob }): JSX.Element {
  const subjects = job.subjects?.length ? job.subjects : [job.subject];
  const budgetMin = job.budget_min || job.hourly_rate;
  const budgetMax = job.budget_max || job.hourly_rate;
  const appCount = job.application_count || 0;

  return (
    <article className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-5 sm:p-6 flex flex-col gap-4 hover:border-zinc-700 transition-all">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-widest">
              <Briefcase size={9} /> Open
            </span>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
              appCount >= 5
                ? 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20'
                : 'bg-zinc-800/60 text-zinc-400 border-zinc-700/40'
            }`}>
              <Users size={9} /> {appCount}/5 applied
            </span>
          </div>
          <h2 className="text-lg font-black text-white">{subjects.join(', ')}</h2>
          <div className="flex items-center gap-1.5 text-zinc-500 text-xs">
            <MapPin size={12} className="text-emerald-500" />
            {job.student_area || job.location}
          </div>
        </div>
      </div>

      {/* Subject chips */}
      {subjects.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {subjects.slice(0, 5).map((sub, i) => (
            <span
              key={i}
              className="px-2.5 py-1 bg-zinc-950 border border-zinc-800 rounded-lg text-[10px] font-bold text-zinc-400"
            >
              {sub}
            </span>
          ))}
        </div>
      )}

      <p className="text-zinc-400 text-xs leading-relaxed line-clamp-2">{job.description}</p>

      <div className="flex items-center gap-4 text-xs text-zinc-400 flex-wrap">
        <span className="flex items-center gap-1.5">
          <DollarSign size={12} className="text-emerald-500" />
          ৳{budgetMin.toLocaleString()}
          {budgetMax !== budgetMin && `–${budgetMax.toLocaleString()}`} /hr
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
        View Details & Apply <ArrowRight size={14} />
      </Link>
    </article>
  );
}

// ── main RSC ─────────────────────────────────────────────────────────────────

export default async function TutorJobFeed(): Promise<JSX.Element> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();
  const role = (profile?.role as string | undefined) ?? '';

  if (role !== 'tutor') return <Forbidden />;

  const jobs = await fetchOpenJobs();

  return (
    <section className="min-h-screen bg-[#050505] text-zinc-100 font-sans">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        <header className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
              <Briefcase size={18} className="text-emerald-400" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">Job Board</h1>
          </div>
          <p className="text-zinc-400 text-sm ml-13">
            Browse available tuition jobs and apply to positions that match your expertise.
          </p>
        </header>

        {jobs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-20 h-20 rounded-[2rem] bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-6">
              <Briefcase size={36} className="text-zinc-700" />
            </div>
            <h2 className="text-white font-black text-xl mb-2">No Open Jobs</h2>
            <p className="text-zinc-500 text-sm max-w-xs">
              No open tuition jobs at the moment. Check back soon or explore the radar for student requests.
            </p>
            <Link
              href="/radar?view=jobs"
              className="mt-8 bg-emerald-500 hover:bg-emerald-400 text-black font-black px-8 py-3 rounded-2xl text-sm flex items-center gap-2 transition-all"
            >
              Open Radar <ArrowRight size={16} />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            {jobs.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
