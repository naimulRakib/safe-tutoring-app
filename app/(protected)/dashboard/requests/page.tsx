'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/app/utils/supabase/client';
import { BellRing, ArrowLeft } from 'lucide-react';
import ProposalList from '@/app/component/dashboard/ProposalList';
import ChatWindow from '@/app/component/ChatWindow';

export default function DashboardRequestsPage() {
  const supabase = createClient();
  const router = useRouter();
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeChatUser, setActiveChatUser] = useState<{id: string, name: string, applicationId?: string, myRole?: string} | null>(null);

  useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return router.replace('/login');

      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('id',user.id)
        .single();

      setProfile(profileData);
      setLoading(false);
    };
    init();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  if (loading) return <div className="min-h-screen bg-[#050505] flex items-center justify-center text-emerald-500 font-mono">LOADING...</div>;

  return (
    <div className="min-h-screen bg-[#050505] text-white font-sans p-4">
      {/* Header */}
      <header className="p-4 border-b border-white/10 bg-black/60 backdrop-blur-md flex justify-between items-center mb-6 rounded-xl">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/dashboard')} className="p-2 hover:bg-white/10 rounded-lg transition-colors">
            <ArrowLeft size={20} />
          </button>
          <BellRing className="text-emerald-500" size={24} />
          <h1 className="text-xl font-black tracking-tighter text-emerald-400">REQUESTS</h1>
        </div>
        <button onClick={() => router.push('/gps')} className="px-3 py-1.5 rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 text-[10px] font-bold transition-all">
          GPS MAP
        </button>
      </header>

      {/* ProposalList Component */}
      <div className="max-w-4xl mx-auto">
        {profile && (
          <ProposalList
            userId={profile.id}
            onAcceptSuccess={(chatUser) => setActiveChatUser(chatUser)}
            isFullPage={true}
          />
        )}
      </div>

      {/* Chat Window */}
      {activeChatUser && profile && (
        <ChatWindow
          currentUserId={profile.id}
          recipientId={activeChatUser.id}
          recipientName={activeChatUser.name}
          applicationId={activeChatUser.applicationId}
          myRole={activeChatUser.myRole || profile.role}
          onClose={() => setActiveChatUser(null)}
        />
      )}
    </div>
  );
}
