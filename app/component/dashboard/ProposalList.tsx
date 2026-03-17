"use client";
import { useEffect, useState } from 'react';
import { createClient } from '@/app/utils/supabase/client';
import { Check, X, Flame, Loader2 } from 'lucide-react';

interface ProposalListProps {
  userId: string;
  onAcceptSuccess: (chatUser: any) => void;
  isFullPage?: boolean;
}

export default function ProposalList({ userId, onAcceptSuccess, isFullPage = false }: ProposalListProps) {
  const supabase = createClient();
  const [proposals, setProposals] = useState<any[]>([]);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchProposals = async () => {
      console.log("🔍 Fetching proposals for:", userId);
      
      const { data, error } = await supabase
        .from('applications')
        .select(`
          *,
          sender:sender_id ( username, role ) 
        `)
        .eq('receiver_id', userId)
        .eq('status', 'pending');

      if (error) {
        console.error("❌ Fetch Error:", error);
      } else {
        setProposals(data || []);
      }
      setLoading(false);
    };
    fetchProposals();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const handleAccept = async (app: any) => {
    if (actionInProgress) return;
    setActionInProgress(app.id);

    // 1. Update Application Status
    await supabase.from('applications').update({ status: 'accepted' }).eq('id', app.id);

    // 2. SAFE INSERT: Check if Appointment already exists
    const { data: existingAppt } = await supabase
      .from('appointments')
      .select('id')
      .eq('application_id', app.id)
      .maybeSingle();

    if (!existingAppt) {
      await supabase.from('appointments').insert({
        application_id: app.id,
        status: 'negotiating'
      });
    }

    // 3. Auto-send system acceptance message so both sides see it
    await supabase.from('messages').insert({
      sender_id: userId,
      receiver_id: app.sender_id,
      content: '✅ Contact accepted! Let\'s discuss the schedule. Use the 📅 scheduler to propose a time.'
    });

    // 4. Remove from pending list and open chat
    setProposals(prev => prev.filter(p => p.id !== app.id));
    setActionInProgress(null);
    onAcceptSuccess({
      id: app.sender_id,
      name: app.sender?.username || "User",
      applicationId: app.id,
      myRole: 'tutor'
    });
  };

  const handleReject = async (id: string) => {
    if (actionInProgress) return;
    setActionInProgress(id);
    await supabase.from('applications').update({ status: 'rejected' }).eq('id', id);
    setProposals(prev => prev.filter(p => p.id !== id));
    setActionInProgress(null);
  };

  if (loading) return <div className="p-8 text-center"><Loader2 className={`animate-spin mx-auto ${isFullPage ? 'text-emerald-500' : 'text-black'}`}/></div>;

  return (
    <div className={`space-y-4 font-sans ${isFullPage ? 'text-white' : ''}`}>
      <h3 className={`font-bold text-lg pb-2 border-b ${isFullPage ? 'text-emerald-400 border-white/10' : 'text-gray-800'}`}>Incoming Requests</h3>
      
      {proposals.length === 0 && (
        <div className={`text-center py-8 text-sm rounded-xl border border-dashed ${
          isFullPage
            ? 'text-zinc-600 bg-zinc-900 border-zinc-700'
            : 'text-gray-400 bg-gray-50 border-gray-200'
        }`}>
          No pending requests found.
        </div>
      )}
      
      {proposals.map((prop) => (
        <div key={prop.id} className={`rounded-xl p-4 shadow-sm relative animate-in slide-in-from-left-2 border ${
          isFullPage
            ? 'bg-zinc-900 border-zinc-800'
            : 'bg-white border-gray-200'
        }`}>
          <div className="flex justify-between items-start mb-2">
            <div>
              <h4 className={`font-bold text-sm ${isFullPage ? 'text-white' : 'text-gray-900'}`}>{prop.sender?.username || "User"}</h4>
              <span className={`text-[10px] uppercase font-bold tracking-wider ${isFullPage ? 'text-zinc-500' : 'text-gray-500'}`}>{prop.sender?.role}</span>
            </div>
            {prop.match_score > 0 && (
              <span className="bg-yellow-50 text-yellow-700 text-[10px] font-bold px-2 py-1 rounded flex items-center gap-1 border border-yellow-100">
                <Flame size={10} className="fill-yellow-500" /> {prop.match_score}% Match
              </span>
            )}
          </div>
          <div className={`p-2.5 rounded-lg mb-4 ${isFullPage ? 'bg-zinc-800' : 'bg-gray-50'}`}>
             <p className={`text-xs italic ${isFullPage ? 'text-zinc-400' : 'text-gray-600'}`}>"{prop.message}"</p>
          </div>
          
          <div className="flex gap-2">
            <button
              onClick={() => handleAccept(prop)}
              disabled={!!actionInProgress}
              className="flex-1 bg-black text-white py-2.5 rounded-lg text-xs font-bold hover:bg-gray-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {actionInProgress === prop.id ? <Loader2 size={14} className="animate-spin"/> : <Check size={14} strokeWidth={3}/>} ACCEPT & CHAT
            </button>
            <button
              onClick={() => handleReject(prop.id)}
              disabled={!!actionInProgress}
              className="px-3 border border-red-200 text-red-500 rounded-lg hover:bg-red-50 transition-colors disabled:opacity-50"
              title="Reject Request"
            >
              <X size={16}/>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}