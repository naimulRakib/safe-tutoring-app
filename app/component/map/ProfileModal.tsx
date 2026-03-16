'use client';

import React from 'react';
import {
  X, CheckCircle2, MapPin, GraduationCap,
  DollarSign, Clock, BookOpen, User as UserIcon
} from 'lucide-react';
import { ProfileSkeleton } from './ProfileSkeleton';

interface ProfileModalProps {
  profile: any;
  myRole: string;
  onClose: () => void;
  onEliminate: (id: string) => void;
  onContact: (user: any) => void;
}

export const ProfileModal = ({ profile, myRole, onClose, onEliminate, onContact }: ProfileModalProps) => (
  <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in zoom-in-95 duration-200">
    <div className="bg-white w-full max-w-md rounded-2xl overflow-hidden shadow-2xl relative border border-gray-200 max-h-[90vh] overflow-y-auto">

      <button
        onClick={onClose}
        className="absolute top-3 right-3 p-2 bg-white/20 hover:bg-black/10 rounded-full z-10 backdrop-blur-md transition-colors text-white hover:text-black"
      >
        <X size={20} />
      </button>

      {profile.loading ? (
        <ProfileSkeleton />
      ) : (
        <>
          {/* Profile Banner */}
          <div className={`h-28 ${profile.varsity_verified ? 'bg-gradient-to-r from-blue-600 to-blue-800' : 'bg-gradient-to-r from-zinc-800 to-black'} relative`}>
            <div className="absolute -bottom-10 left-6">
              <div className="w-20 h-20 bg-white rounded-full border-[5px] border-white flex items-center justify-center shadow-lg">
                <UserIcon size={40} className="text-gray-300"/>
              </div>
            </div>
          </div>

          {/* Profile Body */}
          <div className="pt-12 px-6 pb-6">

            {/* Header Info */}
            <div className="flex justify-between items-start mb-6">
              <div>
                <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                  {profile.basic_info?.full_name || profile.name || "User"}
                  {profile.varsity_verified && <CheckCircle2 size={20} className="text-blue-500 fill-white" />}
                </h2>
                <p className="text-sm text-gray-500 flex items-center gap-1 mt-1 font-medium">
                  <MapPin size={14} className="text-gray-400"/> {profile.primary_area}
                </p>
              </div>
              {profile.match_score && (
                <div className="flex flex-col items-center justify-center bg-green-50 px-3 py-2 rounded-xl border border-green-100">
                  <span className="text-2xl font-black text-green-600">{profile.match_score}%</span>
                  <span className="text-[9px] text-green-800 uppercase tracking-widest font-bold">Match</span>
                </div>
              )}
            </div>

            {/* University / Verification Card */}
            {profile.varsity_verified && profile.varsity_infos ? (
              <div className="bg-blue-50/50 border border-blue-100 p-4 rounded-xl mb-5 flex items-start gap-3">
                <div className="bg-blue-100 p-2.5 rounded-full text-blue-600 mt-0.5">
                  <GraduationCap size={20}/>
                </div>
                <div>
                  <p className="text-sm font-bold text-blue-900">{profile.varsity_infos.university || "Verified University"}</p>
                  <p className="text-xs text-blue-700 mt-0.5">
                    {profile.varsity_infos.department} • Batch {profile.varsity_infos.batch}
                  </p>
                </div>
              </div>
            ) : (
              <div className="bg-gray-50 border border-gray-100 p-4 rounded-xl mb-5 flex items-center gap-3">
                <GraduationCap size={18} className="text-gray-400"/>
                <p className="text-sm text-gray-600">{profile.basic_info?.institution || "Institution Unverified"}</p>
              </div>
            )}

            {/* Details Grid */}
            <div className="grid grid-cols-2 gap-3 mb-5">
              <div className="bg-gray-50 p-3 rounded-xl border border-gray-100">
                <p className="text-[10px] text-gray-400 uppercase font-bold mb-1 flex items-center gap-1">
                  <DollarSign size={12}/> {myRole === 'student' ? 'Expected Salary' : 'Budget'}
                </p>
                <p className="text-sm font-bold text-gray-900">
                  {profile.teaching_details?.salary_min || profile.rate || profile.budget || "Negotiable"}
                </p>
              </div>
              <div className="bg-gray-50 p-3 rounded-xl border border-gray-100">
                <p className="text-[10px] text-gray-400 uppercase font-bold mb-1 flex items-center gap-1">
                  <Clock size={12}/> Availability
                </p>
                <p className="text-sm font-bold text-gray-900">
                  {profile.teaching_details?.days_per_week || "3"} Days / Week
                </p>
              </div>
            </div>

            {/* Subjects */}
            <div className="mb-6">
              <p className="text-[10px] text-gray-400 uppercase font-bold mb-2 flex items-center gap-1">
                <BookOpen size={12}/> {myRole === 'student' ? 'Teaching Expertise' : 'Looking for help in'}
              </p>
              <div className="flex flex-wrap gap-2">
                {(() => {
                  const raw = profile.teaching_details?.subject_pref || profile.subjects;
                  const list = Array.isArray(raw) ? raw : (typeof raw === 'string' ? raw.split(',') : []);
                  return list.length ? list.map((s: string, i: number) => (
                    <span key={i} className="px-3 py-1 bg-white border border-gray-200 text-gray-700 text-xs font-semibold rounded-lg shadow-sm">
                      {s.trim()}
                    </span>
                  )) : <span className="text-sm text-gray-400 italic">No specific subjects listed</span>;
                })()}
              </div>
            </div>

            {/* Action Bar */}
            <div className="pt-4 border-t border-gray-100 flex gap-3">
              <button
                onClick={() => {
                  onEliminate(profile.id || profile.tutor_id || profile.student_id);
                  onClose();
                }}
                className="flex-1 bg-red-50 text-red-600 font-bold py-3.5 rounded-xl hover:bg-red-100 transition-all flex justify-center items-center gap-2 border border-transparent hover:border-red-200"
              >
                <X size={18}/> Eliminate
              </button>
              <button
                onClick={() => { onContact(profile); onClose(); }}
                className="flex-[2] bg-black text-white font-bold py-3.5 rounded-xl hover:bg-gray-800 transition-all flex justify-center items-center gap-2 shadow-xl hover:shadow-2xl hover:-translate-y-0.5"
              >
                Contact Now
              </button>
            </div>

          </div>
        </>
      )}
    </div>
  </div>
);
