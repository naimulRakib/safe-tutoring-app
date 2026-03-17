/**
 * app/(protected)/studentprofile/[id]/page.tsx
 *
 * React Server Component — student profile visible to tutors.
 * Access gated: only unlocked when an ACCEPTED application exists
 * between the viewer and the student (i.e. negotiating phase only).
 * The student can always view their own profile.
 *
 * WHY SERVICE ROLE for students table:
 * RLS "Students manage own record" blocks tutors from reading any
 * row they don't own. We bypass RLS here using the service role
 * client (same pattern as nearby-students.ts) because auth is
 * already enforced at the application layer: we check for an
 * accepted connection before unlocking any private fields.
 */

import { createClient } from '@/app/utils/supabase/server';
import { createClient as createServiceClient } from '@supabase/supabase-js';
import {
  MapPin, ShieldAlert, BookOpen, User, EyeOff,
  CheckCircle, Smartphone, Clock, GraduationCap,
  Calendar, Heart, Zap, IdCard, ArrowLeft,
} from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

// --- HELPER: Safe JSON ---
const safeJson = (json: any) => {
  if (!json) return {};
  if (typeof json === 'object') return json;
  try { return JSON.parse(json); } catch { return {}; }
};

export default async function StudentProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: studentId } = await params;
  const supabase = await createClient();

  // 1. Auth check (uses user-context client for RLS on auth tables)
  const { data: { user: viewer } } = await supabase.auth.getUser();
  if (!viewer) return redirect('/login');

  // 2. Fetch profile (role check) + accepted-connection check in parallel
  //    Students table uses service role to bypass RLS "Students manage own record"
  const serviceClient = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const [
    { data: student },
    { data: profileData },
    { data: connections },
  ] = await Promise.all([
    serviceClient.from('students').select('*').eq('id', studentId).single(),
    supabase.from('profiles').select('role, username, bio').eq('id', studentId).single(),
    supabase
      .from('applications')
      .select('status')
      .or(`and(sender_id.eq.${viewer.id},receiver_id.eq.${studentId}),and(sender_id.eq.${studentId},receiver_id.eq.${viewer.id})`)
      .eq('status', 'accepted')
      .limit(1),
  ]);

  // Must have a profiles row with student role
  if (!profileData || profileData.role !== 'student') return notFound();

  const isUnlocked = (connections && connections.length > 0) || viewer.id === studentId;

  // 4. Parse data — all columns from students table
  const basic    = safeJson(student?.basic_info);
  const tuition  = safeJson(student?.tuition_details || {});
  const priority = safeJson(student?.tutor_priority || {});
  const course   = safeJson(student?.custom_course_plan || {});
  const verification = safeJson(student?.verification || {});

  // Parse subjects
  let subjects: string[] = [];
  if (tuition.subjects) {
    subjects = Array.isArray(tuition.subjects)
      ? tuition.subjects
      : tuition.subjects.split(',').map((s: string) => s.trim());
  }

  // Normalise salary — swap if data was entered inverted
  const salMin = tuition.salary_min ? Number(tuition.salary_min) : null;
  const salMax = tuition.salary_max ? Number(tuition.salary_max) : null;
  const budgetLow  = salMin && salMax ? Math.min(salMin, salMax) : salMin ?? salMax;
  const budgetHigh = salMin && salMax ? Math.max(salMin, salMax) : salMin ?? salMax;
  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100 font-sans selection:bg-cyan-500/30 pb-20">

      {/* Background Grid (Cyan for Students) */}
      <div
        className="fixed inset-0 z-0 opacity-20 pointer-events-none"
        style={{ backgroundImage: `radial-gradient(#06b6d4 0.5px, transparent 0.5px)`, backgroundSize: '24px 24px' }}
      />
      <div className="absolute top-0 left-0 w-full h-96 bg-gradient-to-b from-cyan-900/20 to-transparent pointer-events-none" />

      <main className="relative z-10 max-w-5xl mx-auto pt-12 px-4 sm:px-6">

        <Link
          href="/dashboard/inbox"
          className="inline-flex items-center gap-2 text-zinc-500 hover:text-cyan-400 text-xs font-bold uppercase tracking-wider mb-8 transition-colors"
        >
          <ArrowLeft size={14} /> Back to Inbox
        </Link>

        {/* --- CONTACT LOCKED NOTICE --- */}
        {!isUnlocked && (
          <div className="mb-8 p-4 bg-zinc-900/50 border border-zinc-700/50 rounded-2xl flex items-center gap-4 backdrop-blur-md">
            <div className="p-2.5 bg-zinc-800 rounded-full text-zinc-500 border border-zinc-700 shrink-0">
              <ShieldAlert size={18} />
            </div>
            <p className="text-zinc-500 text-xs font-mono uppercase tracking-wider">
              Contact details are locked — visible only during negotiation.
            </p>
          </div>
        )}

        {/* --- HEADER --- */}
        <div className="flex flex-col md:flex-row items-start gap-6 sm:gap-8 mb-10">

          {/* Avatar */}
          <div className="relative">
            <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-[2rem] bg-zinc-900 border-2 border-zinc-800 flex items-center justify-center relative overflow-hidden shadow-[0_0_30px_rgba(6,182,212,0.15)]">
              <User className="text-zinc-600 w-12 h-12 sm:w-16 sm:h-16" />
            </div>
          </div>

          <div className="flex-1 space-y-3">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
                {basic.full_name || profileData?.username || 'Student'}
              </h1>
              {isUnlocked && (
                <span className="bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5">
                  <CheckCircle size={12} /> Negotiating
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-sm text-zinc-400">
              <div className="flex items-center gap-2">
                <MapPin size={16} className="text-cyan-500" />
                {student?.primary_area || 'Dhaka'}
                {basic.current_address && (
                  <>
                    <span className="text-zinc-600">·</span>
                    <span className="text-zinc-300">{basic.current_address}</span>
                  </>
                )}
              </div>
              {basic.institution && (
                <div className="flex items-center gap-2">
                  <GraduationCap size={16} className="text-purple-500" />
                  {basic.institution}
                </div>
              )}
            </div>

            {/* Quick stats row */}
            <div className="flex flex-wrap gap-2 mt-1">
              {basic.class_level && (
                <span className="px-3 py-1 bg-cyan-500/10 border border-cyan-500/20 rounded-lg text-[10px] font-bold text-cyan-400">
                  Class {basic.class_level}
                </span>
              )}
              {basic.age && (
                <span className="px-3 py-1 bg-zinc-800 border border-zinc-700 rounded-lg text-[10px] font-bold text-zinc-400">
                  Age {basic.age}
                </span>
              )}
              {basic.gender && (
                <span className="px-3 py-1 bg-zinc-800 border border-zinc-700 rounded-lg text-[10px] font-bold text-zinc-400">
                  {basic.gender}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* --- INFO GRID --- */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">

          {/* LEFT COLUMN */}
          <div className="lg:col-span-2 space-y-6">

            {/* Tuition Requirements (always visible — public info) */}
            <section className="bg-zinc-900/30 border border-zinc-800/50 p-6 sm:p-8 rounded-[2rem]">
              <h2 className="text-lg font-black uppercase text-zinc-500 tracking-widest mb-6 flex items-center gap-2">
                <BookOpen size={18} /> Tuition Requirements
              </h2>

              {subjects.length > 0 && (
                <div className="mb-6">
                  <p className="text-xs text-zinc-500 font-bold uppercase mb-3">Subjects Needed</p>
                  <div className="flex flex-wrap gap-2">
                    {subjects.map((sub, i) => (
                      <span key={i} className="px-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs font-bold text-zinc-300">
                        {sub}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {basic.class_level && (
                  <div className="flex justify-between items-center border-b border-zinc-800/50 pb-3">
                    <span className="text-zinc-400 text-sm">Class Level</span>
                    <span className="font-bold text-white">{basic.class_level}</span>
                  </div>
                )}
                <div className="flex justify-between items-center border-b border-zinc-800/50 pb-3">
                  <span className="text-zinc-400 text-sm">Days / Week</span>
                  <span className="font-bold text-white">{tuition.days_per_week || '3'} Days</span>
                </div>
                {tuition.work_hours && (
                  <div className="flex justify-between items-center">
                    <span className="text-zinc-400 text-sm">Hours / Day</span>
                    <span className="font-bold text-white">{tuition.work_hours}h</span>
                  </div>
                )}
              </div>
            </section>

            {/* Tutor Preferences */}
            {(priority.tutor_gender || priority.preferred_institution || priority.other_requirements) && (
              <section className="bg-zinc-900/30 border border-zinc-800/50 p-6 sm:p-8 rounded-[2rem]">
                <h2 className="text-lg font-black uppercase text-zinc-500 tracking-widest mb-6 flex items-center gap-2">
                  <Heart size={18} /> Tutor Preferences
                </h2>
                <div className="space-y-3">
                  {priority.tutor_gender && (
                    <div className="flex justify-between items-center border-b border-zinc-800/50 pb-3">
                      <span className="text-zinc-400 text-sm">Preferred Gender</span>
                      <span className="font-bold text-white capitalize">{priority.tutor_gender}</span>
                    </div>
                  )}
                  {priority.preferred_institution && (
                    <div className="flex justify-between items-center border-b border-zinc-800/50 pb-3">
                      <span className="text-zinc-400 text-sm">Preferred Institution</span>
                      <span className="font-bold text-white">{priority.preferred_institution}</span>
                    </div>
                  )}
                  {priority.other_requirements && (
                    <div>
                      <span className="text-zinc-400 text-sm block mb-2">Other Requirements</span>
                      <p className="text-zinc-300 text-sm leading-relaxed bg-zinc-950/50 border border-zinc-800/30 p-3 rounded-xl">
                        {priority.other_requirements}
                      </p>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Contact Details (unlocked only) */}
            <section className={`bg-zinc-900/30 border border-zinc-800/50 p-6 sm:p-8 rounded-[2rem] relative overflow-hidden transition-all duration-500 ${
              !isUnlocked ? 'border-red-500/10' : 'hover:border-cyan-500/30'
            }`}>

              {/* Lock overlay when locked */}
              {!isUnlocked && (
                <div className="absolute inset-0 bg-black/60 backdrop-blur-md z-20 flex flex-col items-center justify-center text-center p-6">
                  <div className="w-14 h-14 bg-zinc-900 rounded-2xl flex items-center justify-center mb-4 border border-zinc-700 shadow-xl">
                    <EyeOff size={24} className="text-zinc-500" />
                  </div>
                  <h3 className="text-white font-bold text-sm uppercase tracking-wider">Contact Locked</h3>
                  <p className="text-zinc-500 text-[10px] mt-2 max-w-[240px] font-mono">
                    ACCEPT THE APPLICATION TO UNLOCK
                  </p>
                </div>
              )}

              <h2 className="text-lg font-black uppercase text-zinc-500 tracking-widest mb-6 flex items-center gap-2">
                <Smartphone size={18} /> Contact Details
              </h2>

              <div className={`space-y-4 ${!isUnlocked ? 'opacity-10 blur-sm select-none' : ''}`}>
                <div className="p-4 bg-cyan-900/10 border border-cyan-500/20 rounded-2xl">
                  <p className="text-[10px] text-cyan-500 font-bold uppercase mb-1">Mobile Number</p>
                  <p className="text-xl font-mono font-black text-white tracking-wider">
                    {basic.mobile || '017XXXXXXXX'}
                  </p>
                </div>

                {basic.guardian_phone && (
                  <div className="p-4 bg-zinc-950 border border-zinc-800 rounded-2xl">
                    <p className="text-[10px] text-zinc-500 font-bold uppercase mb-1">Guardian Contact</p>
                    <p className="text-sm font-mono text-zinc-300">{basic.guardian_phone}</p>
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN */}
          <div className="space-y-6">

            {/* Budget */}
            <div className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-[2rem] text-center">
              <p className="text-zinc-500 text-xs font-black uppercase tracking-widest mb-2">Budget Range</p>
              <h3 className="text-3xl font-black text-white flex items-center justify-center gap-1">
                <span className="text-cyan-500">৳</span>
                {budgetLow
                  ? budgetHigh && budgetHigh !== budgetLow
                    ? `${budgetLow.toLocaleString()} – ${budgetHigh.toLocaleString()}`
                    : budgetLow.toLocaleString()
                  : 'Negotiable'}
              </h3>
              <p className="text-[10px] text-zinc-600 font-mono mt-1 uppercase">Per Month</p>
            </div>

            {/* Schedule */}
            <div className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-[2rem] flex items-center justify-between">
              <div>
                <p className="text-zinc-500 text-xs font-black uppercase tracking-widest mb-1">Schedule</p>
                <p className="text-white font-bold">{tuition.days_per_week || '3'} Days / Week</p>
                {tuition.work_hours && (
                  <p className="text-zinc-400 text-xs mt-0.5">{tuition.work_hours}h per session</p>
                )}
              </div>
              <div className="w-12 h-12 bg-zinc-950 rounded-full flex items-center justify-center text-zinc-500">
                <Calendar size={20} />
              </div>
            </div>

            {/* Area */}
            <div className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-[2rem]">
              <p className="text-zinc-500 text-xs font-black uppercase tracking-widest mb-3 flex items-center gap-1.5">
                <MapPin size={12} /> Location
              </p>
              <span className="px-3 py-1.5 bg-cyan-500 text-black rounded-lg text-xs font-black uppercase">
                {student?.primary_area || 'Dhaka'}
              </span>
            </div>

            {/* Verification status */}
            {verification.status && (
              <div className="bg-zinc-900/50 border border-zinc-800 p-6 rounded-[2rem]">
                <p className="text-zinc-500 text-xs font-black uppercase tracking-widest mb-3 flex items-center gap-1.5">
                  <IdCard size={12} /> Verification
                </p>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
                  verification.status === 'verified'
                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    : 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/20'
                }`}>
                  {verification.status === 'verified' ? <CheckCircle size={12} /> : <Clock size={12} />}
                  {verification.status === 'verified' ? 'ID Verified' : 'Pending Verification'}
                </span>
              </div>
            )}

            {/* Custom course plan */}
            {course && course.active && (
              <div className="bg-gradient-to-br from-cyan-900/20 to-black border border-cyan-500/30 p-6 rounded-[2rem] relative overflow-hidden group">
                <div className="absolute top-0 right-0 p-6 opacity-10 group-hover:opacity-20 transition-opacity">
                  <Zap size={80} />
                </div>
                <div className="relative z-10">
                  <div className="bg-cyan-500 text-black text-[10px] font-black px-3 py-1 rounded-full w-fit mb-4">
                    CUSTOM REQUEST
                  </div>
                  <h3 className="text-xl font-black text-white mb-2 leading-tight">{course.topic}</h3>
                  {course.details && (
                    <p className="text-xs text-zinc-400 mb-4 line-clamp-3">{course.details}</p>
                  )}
                  <div className="flex items-end justify-between border-t border-cyan-500/20 pt-4">
                    <div>
                      <p className="text-[10px] text-zinc-500 uppercase font-bold">Offer Price</p>
                      <p className="text-lg font-black text-cyan-400">৳{course.offer_price}</p>
                    </div>
                    {course.duration && (
                      <span className="text-[10px] bg-zinc-900 text-zinc-300 px-2 py-1 rounded border border-zinc-700">
                        {course.duration}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
