/**
 * app/(protected)/jobs/my/page.tsx
 *
 * Student's job list page. Shows all jobs posted by the current student.
 * RSC, student-only.
 */

import type { JSX } from 'react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { eq, desc, and, inArray } from 'drizzle-orm';
import { createClient } from '@/app/utils/supabase/server';
import { db } from '@/app/db/client';
import { tuitionJobs, jobApplications } from '@/app/db/schema';
import {
  Briefcase, MapPin, Users, ArrowRight, Plus,
  CheckCircle, Clock, AlertTriangle, UserCheck, MessageSquare,
} from 'lucide-react';

function StatusBadge({ status }: { status: string }): JSX.Element {
  const config: Record<string, { bg: string; text: string; label: string; icon: JSX.Element }> = {
    open: {
      bg: 'bg-emerald-500/10 border-emerald-500/20',
      text: 'text-emerald-400',
      label: 'Open',
      icon: <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />,
    },
    reviewing: {
      bg: 'bg-yellow-500/10 border-yellow-500/20',
      text: 'text-yellow-400',
      label: 'Reviewing',
      icon: <Clock size={9} />,
    },
    hired: {
      bg: 'bg-blue-500/10 border-blue-500/20',
      text: 'text-blue-400',
      label: 'Hired',
      icon: <UserCheck size={9} />,
    },
    closed: {
      bg: 'bg-zinc-800 border-zinc-700',
      text: 'text-zinc-400',
      label: 'Closed',
      icon: <CheckCircle size={9} />,
    },
  };
  const c = config[status] ?? config.closed;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest border ${c.bg} ${c.text}`}>
      {c.icon} {c.label}
    </span>
  );
}

export default async function MyJobsPage(): Promise<JSX.Element> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, not_hiring_count')
    .eq('id', user.id)
    .single();

  if ((profile?.role as string | undefined) !== 'student') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-8">
        <p className="text-4xl font-bold text-red-500">403</p>
      </div>
    );
  }

  const jobs = await db
    .select({
      id:                tuitionJobs.id,
      subject:           tuitionJobs.subject,
      subjects:          tuitionJobs.subjects,
      location:          tuitionJobs.location,
      student_area:      tuitionJobs.student_area,
      hourly_rate:       tuitionJobs.hourly_rate,
      budget_min:        tuitionJobs.budget_min,
      budget_max:        tuitionJobs.budget_max,
      status:            tuitionJobs.status,
      application_count: tuitionJobs.application_count,
      created_at:        tuitionJobs.created_at,
    })
    .from(tuitionJobs)
    .where(eq(tuitionJobs.student_id, user.id))
    .orderBy(desc(tuitionJobs.created_at));

  const notHiringCount = (profile as any)?.not_hiring_count || 0;

  // ── fetch per-job application summary ─────────────────────────────
  const jobIds = jobs.map(j => j.id);
  const jobSummary: Record<string, { negotiating: number; scheduled: number }> = {};

  if (jobIds.length > 0) {
    const acceptedApps = await db
      .select({
        job_id: jobApplications.job_id,
        bridge_application_id: jobApplications.bridge_application_id,
      })
      .from(jobApplications)
      .where(
        and(
          inArray(jobApplications.job_id, jobIds),
          eq(jobApplications.status, 'accepted'),
        ),
      );

    const bridgeIds = acceptedApps
      .filter(a => a.bridge_application_id)
      .map(a => a.bridge_application_id!);

    const apptMap: Record<string, string> = {};
    if (bridgeIds.length > 0) {
      const { data: apptRows } = await supabase
        .from('appointments')
        .select('application_id, status')
        .in('application_id', bridgeIds)
        .neq('status', 'cancelled');
      if (apptRows) {
        for (const row of apptRows) {
          apptMap[row.application_id] = row.status;
        }
      }
    }

    for (const app of acceptedApps) {
      const jid = app.job_id;
      if (!jobSummary[jid]) jobSummary[jid] = { negotiating: 0, scheduled: 0 };

      const apptStatus = app.bridge_application_id ? apptMap[app.bridge_application_id] : undefined;
      if (apptStatus === 'confirmed') {
        jobSummary[jid].scheduled++;
      } else if (apptStatus === 'negotiating') {
        jobSummary[jid].negotiating++;
      }
    }
  }

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100 font-sans selection:bg-emerald-500/30 pb-20">
      <div
        className="fixed inset-0 z-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(#10b981 0.5px, transparent 0.5px)`,
          backgroundSize: '24px 24px',
        }}
      />

      <main className="relative z-10 max-w-4xl mx-auto pt-10 px-4 sm:px-6">
        <header className="mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
                  <Briefcase size={18} className="text-emerald-400" />
                </div>
                <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">My Job Posts</h1>
              </div>
              <p className="text-zinc-400 text-sm">
                Manage your tuition job listings and review applicants.
              </p>
            </div>

            <Link
              href="/jobs/post"
              className="inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-black font-bold px-5 py-2.5 rounded-2xl text-xs uppercase tracking-wider transition-all shrink-0"
            >
              <Plus size={14} /> Post New Job
            </Link>
          </div>

          {notHiringCount > 0 && (
            <div className="mt-4 flex items-center gap-2 bg-yellow-500/5 border border-yellow-500/20 rounded-xl px-4 py-2.5">
              <AlertTriangle size={14} className="text-yellow-500 shrink-0" />
              <p className="text-yellow-500/80 text-xs">
                You have closed {notHiringCount} job{notHiringCount !== 1 ? 's' : ''} without hiring.
              </p>
            </div>
          )}
        </header>

        {jobs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-20 h-20 rounded-[2rem] bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-6">
              <Briefcase size={36} className="text-zinc-700" />
            </div>
            <h2 className="text-white font-black text-xl mb-2">No Jobs Posted</h2>
            <p className="text-zinc-500 text-sm max-w-xs">
              You haven't posted any tuition jobs yet. Create your first listing to find tutors.
            </p>
            <Link
              href="/jobs/post"
              className="mt-8 bg-emerald-500 hover:bg-emerald-400 text-black font-black px-8 py-3 rounded-2xl text-sm flex items-center gap-2 transition-all"
            >
              <Plus size={16} /> Post Your First Job
            </Link>
          </div>
        ) : (
          <div className="grid gap-4">
            {jobs.map((job) => {
              const subjects = job.subjects?.length ? job.subjects : [job.subject];
              const budgetMin = job.budget_min || job.hourly_rate;
              const budgetMax = job.budget_max || job.hourly_rate;
              const summary = jobSummary[job.id];
              const hasActiveNegotiations = summary && (summary.negotiating > 0 || summary.scheduled > 0);

              return (
                <div key={job.id} className="space-y-2">
                  <Link
                    href={`/jobs/${job.id}`}
                    className="block bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-5 sm:p-6 hover:border-zinc-700 transition-all group"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <StatusBadge status={job.status} />
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                            job.application_count >= 5
                              ? 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20'
                              : 'bg-zinc-800/60 text-zinc-400 border-zinc-700/40'
                          }`}>
                            <Users size={9} /> {job.application_count}/5
                          </span>
                        </div>
                        <h2 className="text-lg font-black text-white group-hover:text-emerald-400 transition-colors">
                          {subjects.join(', ')}
                        </h2>
                        <div className="flex items-center gap-4 text-xs text-zinc-500">
                          <span className="flex items-center gap-1.5">
                            <MapPin size={11} className="text-emerald-500" />
                            {job.student_area || job.location}
                          </span>
                          <span className="flex items-center gap-1.5">
                            ৳{budgetMin.toLocaleString()}–{budgetMax.toLocaleString()}/hr
                          </span>
                          <span className="flex items-center gap-1.5">
                            <Clock size={11} />
                            {new Date(job.created_at).toLocaleDateString()}
                          </span>
                        </div>
                      </div>

                      <ArrowRight size={18} className="text-zinc-600 group-hover:text-emerald-400 shrink-0 transition-colors mt-1" />
                    </div>
                  </Link>

                  {/* Per-job negotiation summary + Chat link */}
                  {hasActiveNegotiations && job.status !== 'hired' && job.status !== 'closed' && (
                    <div className="flex items-center gap-2 px-2 flex-wrap">
                      {summary.negotiating > 0 && (
                        <span className="inline-flex items-center gap-1 bg-yellow-500/10 text-yellow-400 border border-yellow-500/20 px-2 py-0.5 rounded-lg text-[10px] font-bold">
                          <Clock size={9} /> {summary.negotiating} negotiating
                        </span>
                      )}
                      {summary.scheduled > 0 && (
                        <span className="inline-flex items-center gap-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-lg text-[10px] font-bold">
                          <CheckCircle size={9} /> {summary.scheduled} scheduled
                        </span>
                      )}
                      <Link
                        href="/dashboard/inbox"
                        className="ml-auto inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-3 py-1 rounded-lg text-[10px] font-bold hover:bg-emerald-500/20 transition-colors"
                      >
                        <MessageSquare size={9} /> Chat
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
