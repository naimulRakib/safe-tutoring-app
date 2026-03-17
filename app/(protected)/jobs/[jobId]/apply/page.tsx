/**
 * app/(protected)/jobs/[jobId]/apply/page.tsx
 *
 * Tutor-facing job detail page with apply form.
 * RSC, tutor-only. NO student_id or PII exposed.
 */

import type { JSX } from 'react';
import { redirect, notFound } from 'next/navigation';
import Link from 'next/link';
import { eq, and } from 'drizzle-orm';
import { createClient } from '@/app/utils/supabase/server';
import { db } from '@/app/db/client';
import { tuitionJobs, jobApplications } from '@/app/db/schema';
import ApplyForm from './ApplyForm';
import {
  MapPin, DollarSign, Clock, BookOpen, ArrowLeft,
  Users, Briefcase, Calendar, Target,
} from 'lucide-react';

// ── helpers ─────────────────────────────────────────────────────────────────

function StatusBadge({ status, count }: { status: string; count: number }): JSX.Element {
  if (status === 'hired') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20">
        Hired
      </span>
    );
  }
  if (status === 'reviewing' || count >= 5) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold bg-yellow-500/10 text-yellow-400 border border-yellow-500/20">
        Under Review ({count}/5)
      </span>
    );
  }
  if (status === 'closed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold bg-zinc-800 text-zinc-400 border border-zinc-700">
        Closed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
      Open ({count}/5 applied)
    </span>
  );
}

// ── page ────────────────────────────────────────────────────────────────────

export default async function TutorJobDetailPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}): Promise<JSX.Element> {
  const { jobId } = await params;

  // Validate UUID format
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(jobId)) notFound();

  // ── auth check ──────────────────────────────────────────────────────────
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if ((profile?.role as string | undefined) !== 'tutor') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-8">
        <p className="text-4xl font-bold text-red-500">403</p>
      </div>
    );
  }

  // ── fetch job (safe columns only — NO student_id) ───────────────────────
  const [job] = await db
    .select({
      id:                tuitionJobs.id,
      subject:           tuitionJobs.subject,
      location:          tuitionJobs.location,
      hourly_rate:       tuitionJobs.hourly_rate,
      description:       tuitionJobs.description,
      status:            tuitionJobs.status,
      application_count: tuitionJobs.application_count,
      created_at:        tuitionJobs.created_at,
      subjects:          tuitionJobs.subjects,
      student_area:      tuitionJobs.student_area,
      preferred_areas:   tuitionJobs.preferred_areas,
      budget_min:        tuitionJobs.budget_min,
      budget_max:        tuitionJobs.budget_max,
      hours_per_class:   tuitionJobs.hours_per_class,
      days_per_week:     tuitionJobs.days_per_week,
    })
    .from(tuitionJobs)
    .where(eq(tuitionJobs.id, jobId));

  if (!job) notFound();

  // ── check if tutor already applied ──────────────────────────────────────
  const [existingApp] = await db
    .select({ id: jobApplications.id })
    .from(jobApplications)
    .where(
      and(
        eq(jobApplications.job_id, jobId),
        eq(jobApplications.tutor_id, user.id),
      ),
    );

  const hasApplied = !!existingApp;
  const isOpen = job.status === 'open';
  const canApply = isOpen && !hasApplied && job.application_count < 5;

  // ── computed values ─────────────────────────────────────────────────────
  const subjects = job.subjects?.length ? job.subjects : [job.subject];
  const budgetMin = job.budget_min || job.hourly_rate;
  const budgetMax = job.budget_max || job.hourly_rate;
  const hoursPerClass = job.hours_per_class || 1;
  const daysPerWeek = job.days_per_week || 3;
  const monthlyMin = budgetMin * hoursPerClass * daysPerWeek * 4;
  const monthlyMax = budgetMax * hoursPerClass * daysPerWeek * 4;

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100 font-sans selection:bg-emerald-500/30 pb-20">
      {/* Background */}
      <div
        className="fixed inset-0 z-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(#10b981 0.5px, transparent 0.5px)`,
          backgroundSize: '24px 24px',
        }}
      />

      <main className="relative z-10 max-w-3xl mx-auto pt-8 px-4 sm:px-6">
        {/* Back link */}
        <Link
          href="/jobs/feed"
          className="inline-flex items-center gap-2 text-zinc-500 hover:text-emerald-400 text-xs font-bold uppercase tracking-wider mb-6 transition-colors"
        >
          <ArrowLeft size={14} /> Back to Job Feed
        </Link>

        {/* Job Header */}
        <header className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="flex-1 space-y-3">
              <StatusBadge status={job.status} count={job.application_count} />
              <h1 className="text-2xl sm:text-3xl font-black text-white">{subjects.join(', ')}</h1>
              <div className="flex items-center gap-1.5 text-zinc-400 text-sm">
                <MapPin size={14} className="text-emerald-500" />
                {job.student_area || job.location}
              </div>
            </div>

            <div className="shrink-0 flex flex-col items-center bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-4 py-3">
              <Users size={16} className="text-emerald-400 mb-1" />
              <span className="text-emerald-400 font-black text-lg leading-none">
                {job.application_count}/5
              </span>
              <span className="text-emerald-700 text-[9px] font-mono mt-0.5 uppercase">
                applied
              </span>
            </div>
          </div>

          {/* Subject chips */}
          {subjects.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-5">
              {subjects.map((sub, i) => (
                <span
                  key={i}
                  className="px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-xs font-bold text-emerald-400"
                >
                  {sub}
                </span>
              ))}
            </div>
          )}
        </header>

        {/* Job Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
          {/* Budget */}
          <div className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-zinc-500 text-xs font-bold uppercase tracking-wider mb-3">
              <DollarSign size={12} className="text-emerald-500" /> Budget
            </div>
            <p className="text-white font-black text-lg">
              ৳{budgetMin.toLocaleString()} – ৳{budgetMax.toLocaleString()}
              <span className="text-zinc-500 text-xs font-normal ml-1">/hr</span>
            </p>
            <p className="text-zinc-500 text-xs mt-1">
              Est. ৳{monthlyMin.toLocaleString()} – ৳{monthlyMax.toLocaleString()} /month
            </p>
          </div>

          {/* Schedule */}
          <div className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-zinc-500 text-xs font-bold uppercase tracking-wider mb-3">
              <Calendar size={12} className="text-emerald-500" /> Schedule
            </div>
            <p className="text-white font-black text-lg">
              {hoursPerClass}h
              <span className="text-zinc-500 text-xs font-normal mx-1">per class</span>
              {daysPerWeek}
              <span className="text-zinc-500 text-xs font-normal ml-1">days/wk</span>
            </p>
            <p className="text-zinc-500 text-xs mt-1">
              {(hoursPerClass * daysPerWeek).toFixed(1)} hours per week total
            </p>
          </div>

          {/* Location */}
          <div className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-zinc-500 text-xs font-bold uppercase tracking-wider mb-3">
              <MapPin size={12} className="text-emerald-500" /> Primary Area
            </div>
            <p className="text-white font-bold">{job.student_area || job.location}</p>
          </div>

          {/* Preferred Zones */}
          {job.preferred_areas && job.preferred_areas.length > 0 && (
            <div className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-5">
              <div className="flex items-center gap-2 text-zinc-500 text-xs font-bold uppercase tracking-wider mb-3">
                <Target size={12} className="text-emerald-500" /> Preferred Teaching Zones
              </div>
              <div className="flex flex-wrap gap-1.5">
                {job.preferred_areas.map((area, i) => (
                  <span
                    key={i}
                    className="px-2.5 py-1 bg-zinc-950 border border-zinc-800 rounded-lg text-[10px] font-bold text-zinc-400"
                  >
                    {area}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Description */}
        <div className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-5 sm:p-8 mb-6">
          <div className="flex items-center gap-2 text-zinc-500 text-xs font-bold uppercase tracking-wider mb-4">
            <BookOpen size={12} className="text-emerald-500" /> Description
          </div>
          <p className="text-zinc-300 text-sm leading-relaxed whitespace-pre-wrap">
            {job.description}
          </p>
        </div>

        {/* Metadata */}
        <div className="flex flex-wrap gap-6 text-xs text-zinc-500 mb-8 px-2">
          <div className="flex items-center gap-1.5">
            <Clock size={12} />
            Posted {new Date(job.created_at).toLocaleDateString('en-US', {
              year: 'numeric', month: 'short', day: 'numeric',
            })}
          </div>
          <div className="flex items-center gap-1.5">
            <Briefcase size={12} />
            {job.application_count} application{job.application_count !== 1 ? 's' : ''} received
          </div>
        </div>

        {/* Apply Section */}
        <div className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-5 sm:p-8">
          <h2 className="text-lg font-black text-white mb-4 flex items-center gap-2">
            <Briefcase size={18} className="text-emerald-400" />
            {canApply ? 'Apply for This Position' : 'Application Status'}
          </h2>

          {job.status === 'closed' && (
            <div className="text-center py-8 text-zinc-500">
              <p className="font-bold">This job has been closed.</p>
            </div>
          )}

          {job.status === 'hired' && (
            <div className="text-center py-8 text-blue-400">
              <p className="font-bold">A tutor has been hired for this position.</p>
            </div>
          )}

          {(job.status === 'open' || job.status === 'reviewing') && job.application_count >= 5 && !hasApplied && (
            <div className="text-center py-8 text-yellow-400">
              <p className="font-bold">Maximum applications reached (5/5).</p>
              <p className="text-zinc-500 text-sm mt-1">This job is currently under review.</p>
            </div>
          )}

          {(isOpen || (job.status === 'reviewing' && hasApplied)) && (
            <ApplyForm jobId={jobId} hasApplied={hasApplied} />
          )}
        </div>
      </main>
    </div>
  );
}
