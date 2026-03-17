'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { applyForJobAction } from '@/app/actions/applyForJobAction';
import { Send, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';

interface ApplyFormProps {
  jobId: string;
  hasApplied: boolean;
}

export default function ApplyForm({ jobId, hasApplied }: ApplyFormProps) {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  if (hasApplied) {
    return (
      <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-6 text-center">
        <CheckCircle size={32} className="text-emerald-400 mx-auto mb-3" />
        <h3 className="text-white font-bold text-lg">Application Sent</h3>
        <p className="text-zinc-400 text-sm mt-1">
          You have already applied for this job. The student will review your application.
        </p>
      </div>
    );
  }

  if (status === 'success') {
    return (
      <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-6 text-center animate-in zoom-in-95">
        <CheckCircle size={32} className="text-emerald-400 mx-auto mb-3" />
        <h3 className="text-white font-bold text-lg">Application Submitted!</h3>
        <p className="text-zinc-400 text-sm mt-1">
          The student will be notified about your application. You'll receive a message when they respond.
        </p>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 10) {
      setErrorMsg('Message must be at least 10 characters.');
      return;
    }

    setStatus('loading');
    setErrorMsg('');

    try {
      await applyForJobAction(jobId, message.trim());
      setStatus('success');
      router.refresh();
    } catch (err: any) {
      setStatus('error');
      setErrorMsg(err.message || 'Failed to submit application.');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">
          Your Message to the Student
        </label>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Introduce yourself, mention your relevant experience, and why you're interested in this tutoring position..."
          rows={5}
          maxLength={2000}
          className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white placeholder-zinc-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500/50 resize-none transition-all"
          disabled={status === 'loading'}
        />
        <div className="flex justify-between mt-1.5">
          <span className={`text-[10px] font-mono ${message.length < 10 ? 'text-zinc-600' : 'text-zinc-500'}`}>
            {message.length < 10 ? `${10 - message.length} more chars needed` : 'Ready'}
          </span>
          <span className="text-[10px] text-zinc-600 font-mono">
            {message.length}/2000
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3 text-red-400 text-xs">
          <AlertCircle size={14} className="shrink-0" />
          {errorMsg}
        </div>
      )}

      <button
        type="submit"
        disabled={status === 'loading' || message.trim().length < 10}
        className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-600
                   text-black disabled:cursor-not-allowed font-bold py-3.5 rounded-2xl text-sm
                   flex items-center justify-center gap-2 transition-all uppercase tracking-wider"
      >
        {status === 'loading' ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Submitting...
          </>
        ) : (
          <>
            <Send size={14} />
            Apply for This Job
          </>
        )}
      </button>
    </form>
  );
}
