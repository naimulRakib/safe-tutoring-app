"use client";

import React, { useState, useEffect, useRef } from 'react';
import {
  X, CheckCircle2, ArrowRightCircle,
  ChevronDown, ChevronRight, Undo2, AlertCircle
} from 'lucide-react';
import UserCard from './UserCard';
import { ProfileModal } from './ProfileModal';
import { createClient } from '@/app/utils/supabase/client';

// --- INTERFACES ---
interface RadarSidebarProps {
  show: boolean;
  onClose: () => void;
  smartFilter: boolean;
  primaryList: any[];
  optionalList: any[];
  myRole: string;
  onContactUser: (u: any) => void;
  userLoc: [number, number] | null;
  totalCount: number;
}

export default function RadarSidebar({
  show,
  onClose,
  smartFilter,
  primaryList,
  optionalList,
  myRole,
  onContactUser,
  userLoc
}: RadarSidebarProps) {

  const supabase = createClient();

  // --- STATE ---
  const [visiblePrimary, setVisiblePrimary] = useState<any[]>(primaryList);
  const [visibleOptional, setVisibleOptional] = useState<any[]>(optionalList);
  const [selectedProfile, setSelectedProfile] = useState<any | null>(null);

  const [expandPrimary, setExpandPrimary] = useState(true);
  const [expandOptional, setExpandOptional] = useState(true);

  const [recentlyEliminated, setRecentlyEliminated] = useState<{ user: any, list: 'primary' | 'optional' } | null>(null);
  const undoTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Sync props to state
  useEffect(() => {
    setVisiblePrimary(primaryList);
    setVisibleOptional(optionalList);
  }, [primaryList, optionalList]);

  // --- ACTIONS ---

  // 1. ELIMINATE WITH UNDO
  const handleEliminate = (userId: string) => {
    const inPrimary = visiblePrimary.find(u => (u.id === userId || u.tutor_id === userId || u.student_id === userId));
    const inOptional = visibleOptional.find(u => (u.id === userId || u.tutor_id === userId || u.student_id === userId));

    const userToRemove = inPrimary || inOptional;
    const listType = inPrimary ? 'primary' : 'optional';

    if (userToRemove) {
      setRecentlyEliminated({ user: userToRemove, list: listType });
      if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = setTimeout(() => setRecentlyEliminated(null), 4000);

      if (listType === 'primary') {
        setVisiblePrimary(prev => prev.filter(u => u !== userToRemove));
      } else {
        setVisibleOptional(prev => prev.filter(u => u !== userToRemove));
      }
    }
  };

  // 2. RESTORE (UNDO)
  const handleUndo = () => {
    if (!recentlyEliminated) return;
    const { user, list } = recentlyEliminated;
    if (list === 'primary') {
      setVisiblePrimary(prev => [user, ...prev]);
    } else {
      setVisibleOptional(prev => [user, ...prev]);
    }
    setRecentlyEliminated(null);
    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
  };

  // 3. VIEW PROFILE
  const handleViewProfile = async (userId: string, score: number) => {
    setSelectedProfile({ loading: true });
    const tableName = myRole === 'student' ? 'tutors' : 'students';
    const { data } = await supabase
      .from(tableName)
      .select(`*, profiles ( username )`)
      .eq('id', userId)
      .single();

    if (data) {
      setSelectedProfile({ ...data, match_score: score });
    } else {
      const fallback = [...visiblePrimary, ...visibleOptional].find(r =>
        r.id === userId || r.tutor_id === userId || r.student_id === userId
      );
      setSelectedProfile({ ...fallback, match_score: score, loading: false });
    }
  };

  if (!show) return null;

  return (
    <>
      {/* --- SIDEBAR CONTAINER --- */}
      <div className="w-full md:w-[320px] h-full bg-white/95 backdrop-blur-md border-l border-gray-200 shadow-2xl overflow-hidden z-10 transition-transform absolute right-0 md:relative flex flex-col font-sans">

        {/* HEADER */}
        <div className={`px-4 py-3 border-b flex justify-between items-center sticky top-0 z-20 ${smartFilter ? 'bg-black text-white' : 'bg-white text-black'}`}>
          <div>
            <h3 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
              {smartFilter && <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"/>}
              {smartFilter ? 'Smart Radar' : 'Local Results'}
            </h3>
            <p className={`text-[10px] mt-0.5 ${smartFilter ? 'text-gray-400' : 'text-gray-500'}`}>
              {visiblePrimary.length + visibleOptional.length} matches found
            </p>
          </div>
          <button onClick={onClose} className="md:hidden p-1 bg-gray-100/10 rounded-full hover:bg-gray-100/20 transition"><X size={18}/></button>
        </div>

        {/* SCROLLABLE LIST AREA */}
        <div className="flex-1 overflow-y-auto p-2 space-y-2 scrollbar-thin scrollbar-thumb-gray-200">

          {/* 1. PRIMARY SECTION */}
          {visiblePrimary.length > 0 && (
            <div className="bg-white rounded-xl border border-green-100 overflow-hidden shadow-sm">
              <button
                onClick={() => setExpandPrimary(!expandPrimary)}
                className="w-full flex items-center justify-between p-3 bg-green-50/50 hover:bg-green-50 transition-colors"
              >
                <div className="flex items-center gap-2 text-green-800">
                  <CheckCircle2 size={14} className="fill-green-100 text-green-600" />
                  <h4 className="text-xs font-bold uppercase tracking-wide">Top Matches</h4>
                  <span className="text-[10px] bg-green-200 text-green-800 px-1.5 rounded-full">{visiblePrimary.length}</span>
                </div>
                {expandPrimary ? <ChevronDown size={14} className="text-green-700"/> : <ChevronRight size={14} className="text-green-700"/>}
              </button>

              {expandPrimary && (
                <div className="p-2 space-y-2 animate-in slide-in-from-top-2 duration-200">
                  {visiblePrimary.map(user => (
                    <UserCard
                      key={user.id}
                      user={user}
                      myRole={myRole}
                      onContact={onContactUser}
                      userLoc={userLoc}
                      onViewProfile={handleViewProfile}
                      onEliminate={handleEliminate}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2. OPTIONAL SECTION */}
          {visibleOptional.length > 0 && (
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm">
              <button
                onClick={() => setExpandOptional(!expandOptional)}
                className="w-full flex items-center justify-between p-3 bg-gray-50 hover:bg-gray-100 transition-colors"
              >
                <div className="flex items-center gap-2 text-gray-600">
                  <ArrowRightCircle size={14} />
                  <h4 className="text-xs font-bold uppercase tracking-wide">Flexible Matches</h4>
                  <span className="text-[10px] bg-gray-200 text-gray-600 px-1.5 rounded-full">{visibleOptional.length}</span>
                </div>
                {expandOptional ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}
              </button>

              {expandOptional && (
                <div className="p-2 space-y-2 animate-in slide-in-from-top-2 duration-200">
                  {visibleOptional.map(user => (
                    <UserCard
                      key={user.id}
                      user={user}
                      myRole={myRole}
                      onContact={onContactUser}
                      isOptional
                      userLoc={userLoc}
                      onViewProfile={handleViewProfile}
                      onEliminate={handleEliminate}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* EMPTY STATE */}
          {visiblePrimary.length === 0 && visibleOptional.length === 0 && (
            <div className="h-64 flex flex-col items-center justify-center text-gray-400 space-y-2">
              <div className="p-4 bg-gray-50 rounded-full">
                <AlertCircle size={32} className="text-gray-300"/>
              </div>
              <p className="text-xs font-medium">No matches available.</p>
            </div>
          )}
        </div>

        {/* UNDO TOAST */}
        {recentlyEliminated && (
          <div className="absolute bottom-4 left-4 right-4 bg-gray-900 text-white p-3 rounded-lg shadow-xl flex justify-between items-center animate-in slide-in-from-bottom-5 fade-in duration-300 z-30">
            <span className="text-xs">User removed</span>
            <button onClick={handleUndo} className="flex items-center gap-1 text-xs font-bold text-yellow-400 hover:text-yellow-300">
              <Undo2 size={12} /> UNDO
            </button>
          </div>
        )}
      </div>

      {/* --- DETAILED PROFILE MODAL --- */}
      {selectedProfile && (
        <ProfileModal
          profile={selectedProfile}
          myRole={myRole}
          onClose={() => setSelectedProfile(null)}
          onEliminate={handleEliminate}
          onContact={onContactUser}
        />
      )}
    </>
  );
}
