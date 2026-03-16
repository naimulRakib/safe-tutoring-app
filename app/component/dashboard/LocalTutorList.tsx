'use client';

import { useEffect, useState, useCallback } from 'react';
import { MapPin, Clock, CheckCircle, User, AlertCircle, Eye, Ruler } from 'lucide-react';
import SmartScoreBadge from '@/app/component/SmartScoreBadge';

const GENDER_FILTERS = ['Both', 'Male', 'Female'] as const;
type GenderFilter = typeof GENDER_FILTERS[number];

interface LocalTutorListProps {
  studentArea: string;
  userLocation: { lat: number; lng: number } | null;
  onContact: (tutor: any) => void;
  onViewProfile: (tutorId: string) => void;
}

export default function LocalTutorList({
  studentArea,
  userLocation,
  onContact,
  onViewProfile,
}: LocalTutorListProps) {
  const [tutors, setTutors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('Both');

  const fetchSmartScores = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/smart-score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          genderOverride: genderFilter,
          studentLat: userLocation?.lat ?? null,
          studentLng: userLocation?.lng ?? null,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || 'Could not load smart scores.');
        return;
      }

      setTutors(data.results || []);
    } catch (err: any) {
      setErrorMsg('Network error. Could not load list.');
    } finally {
      setLoading(false);
    }
  }, [genderFilter, userLocation]);

  useEffect(() => {
    fetchSmartScores();
  }, [fetchSmartScores]);

  // --- RENDER STATES ---

  if (loading) return (
    <div className="p-8 text-center flex flex-col items-center justify-center gap-2 text-emerald-500 font-mono text-xs animate-pulse">
      <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"></div>
      SMART SCANNING: {studentArea}...
    </div>
  );

  if (errorMsg) return (
    <div className="bg-red-900/20 border border-red-500/50 rounded-xl p-6 text-center">
      <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-2" />
      <p className="text-red-400 text-xs">{errorMsg}</p>
    </div>
  );

  if (tutors.length === 0) return (
    <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-8 text-center backdrop-blur-sm">
      <MapPin className="w-10 h-10 text-zinc-700 mx-auto mb-3" />
      <h3 className="text-zinc-400 font-bold text-sm">No Matches in {studentArea}</h3>
      <p className="text-zinc-600 text-xs mt-1">Try changing the gender filter or expanding your area.</p>
    </div>
  );

  return (
    <div className="w-full space-y-3">

      {/* Header + Gender Toggle */}
      <div className="flex items-center justify-between px-2 bg-black/40 p-2 rounded-lg border border-white/5">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse shadow-[0_0_10px_#10b981]"></div>
          <h3 className="text-xs font-black text-emerald-400 uppercase tracking-widest">
            SECTOR: {studentArea}
          </h3>
        </div>
        <span className="text-[10px] font-mono text-zinc-500">{tutors.length} SCORED</span>
      </div>

      {/* Gender Filter Toggle */}
      <div className="flex items-center gap-1 bg-zinc-900 rounded-lg border border-zinc-800 p-1">
        <span className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider px-2">TUTOR:</span>
        {GENDER_FILTERS.map((g) => (
          <button
            key={g}
            onClick={() => setGenderFilter(g)}
            className={`flex-1 py-1 text-[10px] font-bold rounded transition-all ${
              genderFilter === g
                ? 'bg-emerald-500 text-black shadow-md'
                : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
            }`}
          >
            {g === 'Both' ? 'BOTH' : g === 'Male' ? '♂ MALE' : '♀ FEMALE'}
          </button>
        ))}
      </div>

      {/* Tutor Cards */}
      <div className="grid gap-3 custom-scrollbar pr-1">
        {tutors.map((tutor) => {
          const isVerified = tutor.varsity_verified === true || String(tutor.varsity_verified) === 'true';

          let subjects: string[] = [];
          const rawSub = tutor.teaching_details?.subject_pref;
          if (Array.isArray(rawSub)) subjects = rawSub;
          else if (typeof rawSub === 'string') subjects = rawSub.split(',');

          const distanceDisplay = tutor.distance_km !== null
            ? (tutor.distance_km < 1 ? `${Math.round(tutor.distance_km * 1000)}m` : `${tutor.distance_km}km`)
            : null;

          const score = tutor.composite_score ?? 0;
          const scoreColor = score >= 75 ? 'text-emerald-400' : score >= 50 ? 'text-yellow-400' : 'text-red-400';

          return (
            <div
              key={tutor.id}
              className="bg-[#111] border border-zinc-800 p-4 rounded-xl flex flex-col gap-3 hover:border-emerald-500/30 hover:bg-[#161616] transition-all group shadow-lg"
            >
              {/* Top Row: Avatar + Info + Score */}
              <div className="flex justify-between items-start">
                <div className="flex gap-3">
                  <div className="w-10 h-10 bg-zinc-800 rounded-full flex items-center justify-center text-lg border border-zinc-700 overflow-hidden shrink-0">
                    {tutor.basic_info?.avatar_url ? (
                      <img src={tutor.basic_info.avatar_url} alt="Av" className="w-full h-full object-cover" />
                    ) : (
                      <User className="text-zinc-500" size={18} />
                    )}
                  </div>
                  <div>
                    <h4 className="font-bold text-white text-xs flex items-center gap-1.5">
                      {tutor.name || tutor.basic_info?.full_name || 'Tutor'}
                      {isVerified && <CheckCircle size={12} className="text-blue-500 fill-blue-900/20" />}
                    </h4>
                    <p className="text-[10px] text-zinc-500 mt-0.5 line-clamp-1">
                      {tutor.basic_info?.institution || 'N/A'} • {tutor.basic_info?.edu_level || 'Student'}
                    </p>
                  </div>
                </div>

                {/* Score + Salary */}
                <div className="text-right flex flex-col items-end gap-1">
                  <span className={`font-black text-sm tabular-nums ${scoreColor}`}>
                    {score}<span className="text-[9px] text-zinc-600 font-normal">/100</span>
                  </span>
                  <span className="font-bold text-emerald-500 text-[10px]">
                    ৳{tutor.teaching_details?.salary_min || 'Neg.'}
                  </span>
                  {distanceDisplay && (
                    <span className="flex items-center justify-end gap-1 text-[9px] text-yellow-500 font-mono">
                      <Ruler size={8} /> {distanceDisplay}
                    </span>
                  )}
                </div>
              </div>

              {/* Subject Tags */}
              <div className="flex flex-wrap gap-1.5">
                {subjects.slice(0, 3).map((sub: string, i: number) => (
                  <span key={i} className="px-1.5 py-0.5 bg-zinc-800 text-zinc-400 text-[9px] font-medium rounded border border-zinc-700">
                    {sub.trim()}
                  </span>
                ))}
              </div>

              {/* Smart Score Breakdown */}
              {tutor.score_breakdown && (
                <SmartScoreBadge
                  breakdown={tutor.score_breakdown}
                  composite={score}
                  compact
                />
              )}

              {/* Footer */}
              <div className="flex items-center justify-between pt-3 border-t border-zinc-800/50">
                <div className="flex flex-col gap-0.5">
                  {tutor.primary_area === studentArea ? (
                    <span className="text-[9px] text-emerald-500 font-bold flex items-center gap-1">
                      <MapPin size={8} /> NEIGHBOR
                    </span>
                  ) : (
                    <span className="text-[9px] text-blue-400 font-bold flex items-center gap-1">
                      <MapPin size={8} /> COMMUTER
                    </span>
                  )}
                  <span className="text-[9px] text-zinc-500 flex items-center gap-1">
                    <Clock size={8} /> {tutor.teaching_details?.days_per_week || 3} days/week
                  </span>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => onViewProfile(tutor.id)}
                    className="px-3 py-1.5 bg-zinc-800 text-zinc-300 text-[10px] font-bold rounded hover:bg-zinc-700 transition-colors flex items-center gap-1"
                  >
                    <Eye size={10} /> PROFILE
                  </button>
                  <button
                    onClick={() => onContact(tutor)}
                    className="px-4 py-1.5 bg-white text-black text-[10px] font-black uppercase tracking-widest rounded hover:bg-emerald-400 transition-colors"
                  >
                    Contact
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
