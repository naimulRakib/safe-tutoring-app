'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/app/utils/supabase/client';
import { acceptJobApplicationAction } from '@/app/actions/acceptJobApplicationAction';
import { rejectJobApplicationAction } from '@/app/actions/rejectJobApplicationAction';
import { hireFromJobAction } from '@/app/actions/hireFromJobAction';
import {
  Check, X, UserCheck, MessageSquare, Eye,
  Loader2, CheckCircle, XCircle, Clock,
} from 'lucide-react';

interface ApplicationActionsProps {
  applicationId: string;
  tutorId: string;
  displayName: string;
  currentStatus: string;
  jobStatus: string;
  bridgeApplicationId?: string | null;
}

export default function ApplicationActions({
  applicationId,
  tutorId,
  displayName,
  currentStatus,
  jobStatus,
  bridgeApplicationId,
}: ApplicationActionsProps) {
  const router = useRouter();
  const supabase = createClient();
  const [status, setStatus] = useState(currentStatus);
  const [loading, setLoading] = useState<string | null>(null);
  const [apptStatus, setApptStatus] = useState<string | null>(null);
  const [bridgeId, setBridgeId] = useState<string | null>(bridgeApplicationId || null);

  // Fetch appointment status for accepted applications
  useEffect(() => {
    if (status !== 'accepted' || !bridgeId) return;

    const fetchApptStatus = async () => {
      const { data } = await supabase
        .from('appointments')
        .select('status')
        .eq('application_id', bridgeId)
        .neq('status', 'cancelled')
        .maybeSingle();
      if (data) setApptStatus(data.status);
    };
    fetchApptStatus();

    // Listen for real-time updates
    const channel = supabase.channel(`appt-actions-${bridgeId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'appointments',
        filter: `application_id=eq.${bridgeId}`,
      }, (payload) => {
        const newStatus = (payload.new as any)?.status;
        if (newStatus) setApptStatus(newStatus);
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, bridgeId]);

  const handleAccept = async () => {
    setLoading('accept');
    try {
      const result = await acceptJobApplicationAction(applicationId);
      setStatus('accepted');
      setBridgeId(result.bridgeApplicationId);
      setApptStatus('negotiating');
      router.refresh();
    } catch (err: any) {
      alert(err.message || 'Failed to accept');
    } finally {
      setLoading(null);
    }
  };

  const handleReject = async () => {
    setLoading('reject');
    try {
      await rejectJobApplicationAction(applicationId);
      setStatus('rejected');
      router.refresh();
    } catch (err: any) {
      alert(err.message || 'Failed to reject');
    } finally {
      setLoading(null);
    }
  };

  const handleHire = async () => {
    if (!confirm(`Hire ${displayName}? This will close the job and reject other applicants.`)) return;
    setLoading('hire');
    try {
      await hireFromJobAction(applicationId);
      setStatus('hired');
      router.refresh();
    } catch (err: any) {
      alert(err.message || 'Failed to hire');
    } finally {
      setLoading(null);
    }
  };

  // ── Hired state ─────────────────────────────────────────────────────────
  if (status === 'hired') {
    return (
      <div className="flex items-center gap-3 flex-wrap">
        <span className="inline-flex items-center gap-1.5 bg-blue-500/10 text-blue-400 border border-blue-500/20 px-3 py-1.5 rounded-lg text-xs font-bold">
          <UserCheck size={12} /> Hired
        </span>
        <Link
          href={`/tutorprofile/${tutorId}`}
          className="inline-flex items-center gap-1.5 bg-zinc-800 text-white border border-zinc-700 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-zinc-700 transition-colors"
        >
          <Eye size={12} /> View Profile
        </Link>
      </div>
    );
  }

  // ── Rejected state ─────────────────────────────────────────────────────
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 bg-red-500/10 text-red-400/60 border border-red-500/20 px-3 py-1.5 rounded-lg text-xs font-bold">
        <XCircle size={12} /> Rejected
      </span>
    );
  }

  // ── Job already hired — read-only for any remaining applications ────
  if (jobStatus === 'hired') {
    return (
      <span className="inline-flex items-center gap-1.5 bg-zinc-800 text-zinc-500 border border-zinc-700 px-3 py-1.5 rounded-lg text-xs font-bold">
        <CheckCircle size={12} /> Job Filled
      </span>
    );
  }

  // ── Accepted state (show appt status, gate Hire behind confirmed) ─────
  if (status === 'accepted') {
    const isConfirmed = apptStatus === 'confirmed';
    const isNegotiating = apptStatus === 'negotiating';

    return (
      <div className="flex items-center gap-2 flex-wrap">
        {/* Appointment status badge */}
        {isConfirmed ? (
          <span className="inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider">
            <CheckCircle size={12} /> Scheduled
          </span>
        ) : isNegotiating ? (
          <span className="inline-flex items-center gap-1.5 bg-yellow-500/10 text-yellow-400 border border-yellow-500/20 px-3 py-1.5 rounded-lg text-xs font-bold animate-pulse">
            <Clock size={12} /> Negotiating...
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-3 py-1.5 rounded-lg text-xs font-bold">
            <CheckCircle size={12} /> Accepted
          </span>
        )}

        {/* Hire button — only enabled when schedule is confirmed */}
        <button
          onClick={handleHire}
          disabled={loading === 'hire' || !isConfirmed}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 ${
            isConfirmed
              ? 'bg-blue-500 hover:bg-blue-400 text-white'
              : 'bg-zinc-800 text-zinc-500 cursor-not-allowed border border-zinc-700'
          }`}
          title={isConfirmed ? 'Hire this tutor' : 'Confirm schedule first to hire'}
        >
          {loading === 'hire' ? <Loader2 size={12} className="animate-spin" /> : <UserCheck size={12} />}
          Hire
        </button>

        <Link
          href={`/tutorprofile/${tutorId}`}
          className="inline-flex items-center gap-1.5 bg-zinc-800 text-white border border-zinc-700 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-zinc-700 transition-colors"
        >
          <Eye size={12} /> Profile
        </Link>
        <Link
          href="/dashboard/inbox"
          className="inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-emerald-500/20 transition-colors"
        >
          <MessageSquare size={12} /> Chat
        </Link>
        <button
          onClick={handleReject}
          disabled={loading === 'reject'}
          className="inline-flex items-center gap-1.5 border border-red-500/30 text-red-400 px-2.5 py-1.5 rounded-lg text-xs hover:bg-red-500/10 transition-colors disabled:opacity-50"
          title="Reject"
        >
          {loading === 'reject' ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />}
        </button>
      </div>
    );
  }

  // ── Pending state (accept or reject) ───────────────────────────────────
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <button
        onClick={handleAccept}
        disabled={loading === 'accept'}
        className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-black px-4 py-2 rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
      >
        {loading === 'accept' ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
        Accept & Chat
      </button>
      <button
        onClick={handleReject}
        disabled={loading === 'reject'}
        className="inline-flex items-center gap-1.5 border border-red-500/30 text-red-400 px-3 py-2 rounded-xl text-xs font-bold hover:bg-red-500/10 transition-colors disabled:opacity-50"
      >
        {loading === 'reject' ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />}
        Reject
      </button>
    </div>
  );
}
