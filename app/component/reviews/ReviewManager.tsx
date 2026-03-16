'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/app/utils/supabase/client';
import { Star, CheckCircle, User, Loader2, AlertCircle, GraduationCap, Zap, Clock } from 'lucide-react';
import ReviewModal from './ReviewModal';

type ReviewTier = 'demo' | 'hire_start' | '30_day';

interface ReviewItem {
  key: string;
  type: 'appointment' | 'contract';
  appointmentId?: string;
  contractId?: string;
  partnerId: string;
  partnerName: string;
  date: string;
  tier: ReviewTier;
  reviewerRole: 'student' | 'tutor';
}

const TIER_META: Record<ReviewTier, { label: string; color: string; icon: React.ReactNode; desc: string }> = {
  demo: {
    label: 'DEMO SESSION',
    color: 'text-emerald-400 bg-emerald-900/20 border-emerald-500/30',
    icon: <Zap size={10} />,
    desc: 'Rate your experience from the demo class.',
  },
  hire_start: {
    label: 'HIRE START',
    color: 'text-blue-400 bg-blue-900/20 border-blue-500/30',
    icon: <GraduationCap size={10} />,
    desc: 'Initial review after hiring.',
  },
  '30_day': {
    label: '30-DAY MILESTONE',
    color: 'text-yellow-400 bg-yellow-900/20 border-yellow-500/30',
    icon: <Clock size={10} />,
    desc: '30 days of continued tuition — share your updated feedback.',
  },
};

export default function ReviewManager() {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [myRole, setMyRole] = useState<'student' | 'tutor' | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState<any | null>(null);

  useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }
      setUserId(user.id);

      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

      const role = profile?.role as 'student' | 'tutor' | null;
      setMyRole(role);

      if (!role || (role !== 'student' && role !== 'tutor')) {
        setLoading(false);
        return;
      }

      const reviewItems: ReviewItem[] = [];

      // ── 1. Demo session reviews (appointments where is_verified_onsite = true) ──
      const { data: appointments } = await supabase
        .from('appointments')
        .select(`
          id, created_at,
          application:application_id (
            sender_id, receiver_id,
            sender:sender_id ( username ),
            receiver:receiver_id ( username )
          )
        `)
        .eq('is_verified_onsite', true)
        .order('created_at', { ascending: false });

      for (const appt of appointments ?? []) {
        const app = appt.application as any;
        if (!app) continue;

        const isSender = app.sender_id === user.id;
        const isReceiver = app.receiver_id === user.id;
        if (!isSender && !isReceiver) continue;

        const partnerId = isSender ? app.receiver_id : app.sender_id;
        const partnerName = isSender
          ? (app.receiver?.username || 'Partner')
          : (app.sender?.username || 'Partner');

        const { count } = await supabase
          .from('reviews')
          .select('id', { count: 'exact', head: true })
          .eq('reviewer_id', user.id)
          .eq('appointment_id', appt.id);

        if ((count ?? 0) === 0) {
          reviewItems.push({
            key: appt.id,
            type: 'appointment',
            appointmentId: appt.id,
            partnerId,
            partnerName,
            date: appt.created_at,
            tier: 'demo',
            reviewerRole: role,
          });
        }
      }

      // ── 2. Contract-based reviews (hire start + 30-day milestone) ──
      const contractQuery = role === 'tutor'
        ? supabase.from('contracts').select('*').eq('tutor_id', user.id).in('status', ['active', 'completed'])
        : supabase.from('contracts').select('*').eq('student_id', user.id).eq('status', 'active');

      const { data: contracts } = await contractQuery.order('created_at', { ascending: false });

      for (const contract of contracts ?? []) {
        const partnerId = role === 'tutor' ? contract.student_id : contract.tutor_id;

        const { data: partnerProfile } = await supabase
          .from('profiles')
          .select('username')
          .eq('id', partnerId)
          .maybeSingle();
        const partnerName = partnerProfile?.username || 'Partner';

        const { count } = await supabase
          .from('reviews')
          .select('id', { count: 'exact', head: true })
          .eq('reviewer_id', user.id)
          .eq('contract_id', contract.id);

        const reviewCount = count ?? 0;
        const contractAgeInDays =
          (Date.now() - new Date(contract.created_at).getTime()) / (1000 * 60 * 60 * 24);

        if (reviewCount === 0) {
          reviewItems.push({
            key: contract.id,
            type: 'contract',
            contractId: contract.id,
            partnerId,
            partnerName,
            date: contract.created_at,
            tier: 'hire_start',
            reviewerRole: role,
          });
        } else if (reviewCount === 1 && contractAgeInDays >= 30 && contract.status === 'active') {
          reviewItems.push({
            key: `${contract.id}_30d`,
            type: 'contract',
            contractId: contract.id,
            partnerId,
            partnerName,
            date: contract.created_at,
            tier: '30_day',
            reviewerRole: role,
          });
        }
      }

      setItems(reviewItems);
      setLoading(false);
    };

    init();
  }, []);

  // ── RENDER ──

  if (loading) return (
    <div className="p-10 text-center flex flex-col items-center justify-center text-zinc-500 gap-2">
      <Loader2 className="animate-spin text-emerald-500" />
      <span className="text-xs font-mono">Syncing Review Records...</span>
    </div>
  );

  return (
    <div className="w-full space-y-6">

      {/* Header */}
      <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
        <div>
          <h2 className="text-xl font-black uppercase tracking-widest text-white flex items-center gap-2">
            <Star className="text-yellow-500" /> Review Center
          </h2>
          <p className="text-xs text-zinc-500 mt-1">
            {myRole === 'tutor'
              ? 'Evaluate your students at key milestones.'
              : 'Rate your tutors anonymously at key milestones.'}
          </p>
        </div>
        {myRole === 'student' && (
          <span className="text-[9px] bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 px-2 py-1 rounded-full font-bold uppercase tracking-widest flex items-center gap-1">
            <User size={9} /> Reviews are anonymous
          </span>
        )}
      </div>

      {/* Empty state */}
      {items.length === 0 ? (
        <div className="p-10 border border-dashed border-zinc-800 rounded-2xl text-center flex flex-col items-center">
          <AlertCircle size={32} className="text-zinc-600 mb-3" />
          <p className="text-zinc-400 font-bold">No Pending Reviews</p>
          <p className="text-zinc-600 text-xs mt-1">
            Reviews unlock after demo sessions are verified or when you hire / get hired.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {items.map((item) => {
            const meta = TIER_META[item.tier];
            const isStudentReviewing = item.reviewerRole === 'student';

            return (
              <div
                key={item.key}
                className="bg-zinc-900/30 border border-zinc-800 p-5 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 hover:border-zinc-700 transition-all"
              >
                {/* Left: Avatar + Info */}
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-zinc-800 rounded-full flex items-center justify-center text-zinc-400 border border-zinc-700 shrink-0">
                    {isStudentReviewing ? <GraduationCap size={22} /> : <User size={22} />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-bold text-white">{item.partnerName}</h3>
                      <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded border flex items-center gap-1 ${meta.color}`}>
                        {meta.icon} {meta.label}
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-500">{meta.desc}</p>
                    <p className="text-[9px] text-zinc-600 mt-0.5 font-mono">
                      {new Date(item.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </p>
                  </div>
                </div>

                {/* Right: CTA */}
                <button
                  onClick={() => setShowModal({
                    appointmentId: item.appointmentId,
                    contractId: item.contractId,
                    reviewerId: userId!,
                    revieweeId: item.partnerId,
                    role: item.reviewerRole,
                  })}
                  className={`shrink-0 px-6 py-3 rounded-xl font-black text-xs flex items-center gap-2 hover:scale-105 transition-all shadow-lg shadow-black/50
                    ${isStudentReviewing
                      ? 'bg-cyan-500 hover:bg-cyan-400 text-black'
                      : 'bg-white hover:bg-emerald-400 text-black'
                    }`}
                >
                  <Star size={14} className="fill-current" />
                  {isStudentReviewing ? 'RATE TUTOR' : 'RATE STUDENT'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal */}
      {showModal && userId && (
        <ReviewModal
          {...showModal}
          onClose={() => setShowModal(null)}
          onSuccess={() => {
            setShowModal(null);
            // Remove the reviewed item optimistically
            setItems(prev => prev.filter(i => {
              if (showModal.appointmentId) return i.appointmentId !== showModal.appointmentId;
              if (showModal.contractId) return i.contractId !== showModal.contractId || i.tier === '30_day';
              return true;
            }));
          }}
        />
      )}
    </div>
  );
}
