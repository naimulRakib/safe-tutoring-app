/**
 * app/(protected)/jobs/[jobId]/StudentJobDetail.tsx
 *
 * React Server Component — student role only.
 * Shows job details + applications with accept/reject/hire buttons.
 *
 * Security: ownership enforced via WHERE student_id = currentUserId.
 * 404 and 403 are indistinguishable to prevent ID enumeration.
 */

import type { JSX } from 'react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { eq, and, sql } from 'drizzle-orm';
import { createClient } from '@/app/utils/supabase/server';
import { db } from '@/app/db/client';
import {
  tuitionJobs,
  jobApplications,
  profiles,
  tutors,
  type TuitionJob,
  type ApplicationWithTutor,
} from '@/app/db/schema';
import ApplicationActions from './ApplicationActions';
import CloseJobButton from './CloseJobButton';
import {
  MapPin, DollarSign, Users, Clock, BookOpen,
  Calendar, Target, ArrowLeft, Briefcase, AlertTriangle,
  CheckCircle, UserCheck,
} from 'lucide-react';

// ── sub-components ────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }): JSX.Element {
  const config: Record<string, { bg: string; text: string; label: string }> = {
    open:      { bg: 'bg-emerald-500/10 border-emerald-500/20', text: 'text-emerald-400', label: 'Open' },
    reviewing: { bg: 'bg-yellow-500/10 border-yellow-500/20',   text: 'text-yellow-400',  label: 'Reviewing' },
    hired:     { bg: 'bg-blue-500/10 border-blue-500/20',       text: 'text-blue-400',     label: 'Hired' },
    closed:    { bg: 'bg-zinc-800 border-zinc-700',              text: 'text-zinc-400',     label: 'Closed' },
  };

  const c = config[status] ?? config.closed;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold border ${c.bg} ${c.text}`}>
      {c.label}
    </span>
  );
}

function ApplicationCard({
  application,
  jobStatus,
  appointmentStatus,
}: {
  application: ApplicationWithTutor;
  jobStatus: string;
  appointmentStatus?: string;
}): JSX.Element {
  return (
    <article className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-5 sm:p-6 space-y-4 hover:border-zinc-700 transition-all">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-bold text-white text-sm">
              {application.display_name ?? 'Anonymous Tutor'}
            </p>
            {appointmentStatus === 'confirmed' && (
              <span className="inline-flex items-center gap-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider">
                <CheckCircle size={10} /> Scheduled
              </span>
            )}
            {appointmentStatus === 'hired' && (
              <span className="inline-flex items-center gap-1 bg-blue-500/10 text-blue-400 border border-blue-500/20 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider">
                <UserCheck size={10} /> Hired
              </span>
            )}
            {appointmentStatus === 'negotiating' && (
              <span className="inline-flex items-center gap-1 bg-yellow-500/10 text-yellow-400 border border-yellow-500/20 px-2 py-0.5 rounded-lg text-[10px] font-bold animate-pulse">
                <Clock size={10} /> Negotiating
              </span>
            )}
          </div>
          {application.subject_specialization && (
            <span className="inline-flex items-center gap-1.5 mt-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2.5 py-0.5 rounded-lg text-[10px] font-bold">
              {application.subject_specialization}
            </span>
          )}
        </div>
        <time className="text-[10px] text-zinc-500 font-mono">
          {new Date(application.created_at).toLocaleDateString('en-US', {
            year: 'numeric', month: 'short', day: 'numeric',
          })}
        </time>
      </div>

      <div className="bg-zinc-950/50 border border-zinc-800/30 rounded-xl p-3">
        <p className="text-xs text-zinc-400 leading-relaxed whitespace-pre-wrap">
          &ldquo;{application.message}&rdquo;
        </p>
      </div>

      <ApplicationActions
        applicationId={application.id}
        tutorId={application.tutor_id}
        displayName={application.display_name ?? 'Tutor'}
        currentStatus={application.status}
        jobStatus={jobStatus}
        bridgeApplicationId={application.bridge_application_id}
      />
    </article>
  );
}

// ── props ─────────────────────────────────────────────────────────────────────

interface StudentJobDetailProps {
  jobId: string;
}

// ── main RSC ─────────────────────────────────────────────────────────────────

export default async function StudentJobDetail({
  jobId,
}: StudentJobDetailProps): Promise<JSX.Element> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profileData } = await supabase
    .from('profiles')
    .select('role, not_hiring_count')
    .eq('id', user.id)
    .single();
  const role = (profileData?.role as string | undefined) ?? '';

  if (role !== 'student') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-8">
        <p className="text-4xl font-bold text-red-500">403</p>
      </div>
    );
  }

  // ── fetch job (ownership enforced) ──────────────────────────────────────
  let job: TuitionJob | undefined;
  try {
    const [row] = await db
      .select()
      .from(tuitionJobs)
      .where(
        and(
          eq(tuitionJobs.id, jobId),
          eq(tuitionJobs.student_id, user.id),
        ),
      );
    job = row;
  } catch (error) {
    console.error('[StudentJobDetail] job fetch error:', error);
    throw error;
  }

  if (!job) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-8">
        <div className="text-center">
          <p className="text-4xl font-bold text-gray-500">404</p>
          <p className="mt-2 text-lg text-gray-400">Job not found.</p>
        </div>
      </div>
    );
  }

  // ── fetch applications ──────────────────────────────────────────────────
  let applications: ApplicationWithTutor[] = [];
  try {
    const rows = await db
      .select({
        id:                    jobApplications.id,
        message:               jobApplications.message,
        created_at:            jobApplications.created_at,
        display_name:          profiles.username,
        subject_specialization: sql<string | null>`${tutors.teaching_details}->>'subject_pref'`,
        status:                jobApplications.status,
        tutor_id:              jobApplications.tutor_id,
        bridge_application_id: jobApplications.bridge_application_id,
      })
      .from(jobApplications)
      .leftJoin(profiles, eq(profiles.id, jobApplications.tutor_id))
      .leftJoin(tutors, eq(tutors.id, jobApplications.tutor_id))
      .where(eq(jobApplications.job_id, jobId));

    applications = rows as ApplicationWithTutor[];
  } catch (error) {
    console.error('[StudentJobDetail] applications fetch error:', error);
    throw error;
  }

  // ── fetch appointment statuses for applications with bridge IDs ────
  const bridgeIds = applications
    .filter(a => a.bridge_application_id)
    .map(a => a.bridge_application_id!);

  const apptStatusMap: Record<string, string> = {};
  if (bridgeIds.length > 0) {
    const { data: apptRows } = await supabase
      .from('appointments')
      .select('application_id, status')
      .in('application_id', bridgeIds)
      .neq('status', 'cancelled');

    if (apptRows) {
      for (const row of apptRows) {
        apptStatusMap[row.application_id] = row.status;
      }
    }
  }

  // Sort: hired first, then accepted, then pending, then rejected
  const statusOrder: Record<string, number> = { hired: 0, accepted: 1, pending: 2, rejected: 3 };
  applications.sort((a, b) => (statusOrder[a.status] ?? 4) - (statusOrder[b.status] ?? 4));

  // ── computed values ─────────────────────────────────────────────────────
  const subjects = job.subjects?.length ? job.subjects : [job.subject];
  const budgetMin = job.budget_min || job.hourly_rate;
  const budgetMax = job.budget_max || job.hourly_rate;
  const hoursPerClass = job.hours_per_class || 1;
  const daysPerWeek = job.days_per_week || 3;
  const monthlyMin = budgetMin * hoursPerClass * daysPerWeek * 4;
  const monthlyMax = budgetMax * hoursPerClass * daysPerWeek * 4;
  const notHiringCount = (profileData as any)?.not_hiring_count || 0;

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100 font-sans selection:bg-emerald-500/30 pb-20">
      <div
        className="fixed inset-0 z-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(#10b981 0.5px, transparent 0.5px)`,
          backgroundSize: '24px 24px',
        }}
      />

      <main className="relative z-10 max-w-4xl mx-auto pt-8 px-4 sm:px-6">
        <Link
          href="/jobs/my"
          className="inline-flex items-center gap-2 text-zinc-500 hover:text-emerald-400 text-xs font-bold uppercase tracking-wider mb-6 transition-colors"
        >
          <ArrowLeft size={14} /> My Jobs
        </Link>

        {/* Job Header */}
        <header className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl sm:rounded-[2rem] p-5 sm:p-8 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="flex-1 space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <StatusBadge status={job.status} />
                {notHiringCount > 0 && (
                  <span className="inline-flex items-center gap-1 bg-yellow-500/10 text-yellow-500 border border-yellow-500/20 px-2.5 py-1 rounded-lg text-[10px] font-bold">
                    <AlertTriangle size={10} /> {notHiringCount} closed without hiring
                  </span>
                )}
              </div>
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
              <span className="text-emerald-700 text-[9px] font-mono mt-0.5 uppercase">applied</span>
            </div>
          </div>

          {subjects.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-5">
              {subjects.map((sub, i) => (
                <span key={i} className="px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-xs font-bold text-emerald-400">
                  {sub}
                </span>
              ))}
            </div>
          )}
        </header>

        {/* Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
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

          <div className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-zinc-500 text-xs font-bold uppercase tracking-wider mb-3">
              <Calendar size={12} className="text-emerald-500" /> Schedule
            </div>
            <p className="text-white font-black text-lg">
              {hoursPerClass}h <span className="text-zinc-500 text-xs font-normal mx-1">per class</span>
              {daysPerWeek} <span className="text-zinc-500 text-xs font-normal ml-1">days/wk</span>
            </p>
          </div>

          {job.preferred_areas && job.preferred_areas.length > 0 && (
            <div className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-5 sm:col-span-2">
              <div className="flex items-center gap-2 text-zinc-500 text-xs font-bold uppercase tracking-wider mb-3">
                <Target size={12} className="text-emerald-500" /> Preferred Teaching Zones
              </div>
              <div className="flex flex-wrap gap-1.5">
                {job.preferred_areas.map((area, i) => (
                  <span key={i} className="px-2.5 py-1 bg-zinc-950 border border-zinc-800 rounded-lg text-[10px] font-bold text-zinc-400">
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
          <p className="text-zinc-300 text-sm leading-relaxed whitespace-pre-wrap">{job.description}</p>
        </div>

        {/* Close Job Button */}
        <div className="flex justify-end mb-8">
          <CloseJobButton jobId={job.id} jobStatus={job.status} />
        </div>

        {/* Applications */}
        <div>
          <h2 className="text-xl font-black text-white mb-6 flex items-center gap-3">
            <Briefcase size={20} className="text-emerald-400" />
            Applications
            <span className="text-emerald-400">({applications.length})</span>
          </h2>

          {applications.length === 0 ? (
            <div className="bg-zinc-900/40 border-2 border-dashed border-zinc-800 rounded-2xl p-12 text-center">
              <p className="text-zinc-500 text-sm">
                No applications yet. Tutors will find your job via the Job Board or Radar.
              </p>
            </div>
          ) : (
            <div className="grid gap-4">
              {applications.map((app) => (
                <ApplicationCard
                  key={app.id}
                  application={app}
                  jobStatus={job.status}
                  appointmentStatus={app.bridge_application_id ? apptStatusMap[app.bridge_application_id] : undefined}
                />
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
