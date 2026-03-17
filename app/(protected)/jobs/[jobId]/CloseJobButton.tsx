'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { closeJobWithoutHiringAction } from '@/app/actions/closeJobWithoutHiringAction';
import { XCircle, Loader2, AlertTriangle } from 'lucide-react';

interface CloseJobButtonProps {
  jobId: string;
  jobStatus: string;
}

export default function CloseJobButton({ jobId, jobStatus }: CloseJobButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [closed, setClosed] = useState(jobStatus === 'closed' || jobStatus === 'hired');

  if (closed) return null;
  if (jobStatus !== 'open' && jobStatus !== 'reviewing') return null;

  const handleClose = async () => {
    if (!confirm('Close this job without hiring? This will reject all pending applications and cannot be undone.')) {
      return;
    }

    setLoading(true);
    try {
      await closeJobWithoutHiringAction(jobId);
      setClosed(true);
      router.refresh();
    } catch (err: any) {
      alert(err.message || 'Failed to close job');
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      onClick={handleClose}
      disabled={loading}
      className="inline-flex items-center gap-2 border border-red-500/30 bg-red-500/5 hover:bg-red-500/10 text-red-400 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
    >
      {loading ? (
        <Loader2 size={14} className="animate-spin" />
      ) : (
        <XCircle size={14} />
      )}
      Close Without Hiring
    </button>
  );
}
