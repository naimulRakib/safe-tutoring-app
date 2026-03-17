'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { postJobAction } from '@/app/actions/postJobAction';
import {
  BookOpen, MapPin, DollarSign, FileText, Loader2, ArrowLeft,
  ChevronDown, Check, Clock, Calendar, Crosshair, AlertCircle
} from 'lucide-react';
import Link from 'next/link';
import { DHAKA_AREAS } from '@/app/lib/dhaka-areas';
import { SUBJECT_LIST } from '@/app/component/profile/constants';

interface LocationData {
  lat: number;
  lng: number;
  accuracy: number;
}

export default function PostJobForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // Location state
  const [location, setLocation] = useState<LocationData | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [gettingLocation, setGettingLocation] = useState(false);

  // Zone selection state
  const [studentArea, setStudentArea] = useState('');
  const [preferredAreas, setPreferredAreas] = useState<string[]>([]);
  const [prefDropdownOpen, setPrefDropdownOpen] = useState(false);

  // Subject selection state
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [subjectDropdownOpen, setSubjectDropdownOpen] = useState(false);

  // Budget range state
  const [budgetMin, setBudgetMin] = useState<number>(300);
  const [budgetMax, setBudgetMax] = useState<number>(1000);

  // Time preferences state
  const [hoursPerClass, setHoursPerClass] = useState<number>(1);
  const [daysPerWeek, setDaysPerWeek] = useState<number>(3);
  const [description, setDescription] = useState('');

  const dropdownRef = useRef<HTMLDivElement>(null);
  const subjectDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setPrefDropdownOpen(false);
      }
      if (subjectDropdownRef.current && !subjectDropdownRef.current.contains(e.target as Node)) {
        setSubjectDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // Get user's location
  async function getLocation() {
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by this browser.');
      return;
    }

    setGettingLocation(true);
    setLocationError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
        setGettingLocation(false);
      },
      (error) => {
        let errorMessage = 'Unable to retrieve location.';
        switch (error.code) {
          case error.PERMISSION_DENIED:
            errorMessage = 'Location access denied. Please enable location permissions.';
            break;
          case error.POSITION_UNAVAILABLE:
            errorMessage = 'Location information unavailable.';
            break;
          case error.TIMEOUT:
            errorMessage = 'Location request timed out.';
            break;
        }
        setLocationError(errorMessage);
        setGettingLocation(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }
    );
  }

  function togglePreferredArea(area: string) {
    setPreferredAreas(prev =>
      prev.includes(area) ? prev.filter(a => a !== area) : [...prev, area]
    );
  }

  function toggleSubject(subject: string) {
    setSelectedSubjects(prev =>
      prev.includes(subject) ? prev.filter(s => s !== subject) : [...prev, subject]
    );
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    // Validation
    if (!studentArea) { setError('Please select your area.'); return; }
    if (preferredAreas.length === 0) { setError('Select at least one preferred teaching zone.'); return; }
    if (selectedSubjects.length === 0) { setError('Please select at least one subject.'); return; }
    if (budgetMin <= 0 || budgetMax <= budgetMin) { setError('Please set a valid budget range.'); return; }
    if (!description.trim()) { setError('Please provide a description.'); return; }

    setPending(true);

    try {
      const jobData = {
        subjects: selectedSubjects,
        student_area: studentArea,
        preferred_areas: preferredAreas,
        budget_min: budgetMin,
        budget_max: budgetMax,
        hours_per_class: hoursPerClass,
        days_per_week: daysPerWeek,
        description: description.trim(),
        // Include location if available
        ...(location && {
          lat: location.lat,
          lng: location.lng,
          location_accuracy: location.accuracy,
        }),
      };

      const { jobId } = await postJobAction(jobData);
      router.push(`/jobs/${jobId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      setPending(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#050505] text-white p-4 md:p-8 font-sans selection:bg-cyan-500/30">
      <div className="max-w-2xl mx-auto">

        {/* Back link */}
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-zinc-500 hover:text-white text-xs font-bold uppercase tracking-widest mb-8 transition-colors"
        >
          <ArrowLeft size={14} /> Dashboard
        </Link>

        {/* Header */}
        <header className="mb-10">
          <span className="bg-cyan-500 text-black px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-tighter">
            Student Action
          </span>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter uppercase italic mt-3">
            Post a <span className="text-cyan-400">Tuition</span> Job
          </h1>
          <p className="text-zinc-500 text-sm mt-2 max-w-lg">
            Provide detailed requirements. Qualified tutors in your zones will apply with proposals.
          </p>
        </header>

        <form onSubmit={handleSubmit} className="space-y-6">

          {/* Location Capture */}
          <div className="bg-zinc-900/40 border border-zinc-800 rounded-2xl p-6">
            <label className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-zinc-400 mb-3">
              <Crosshair size={14} className="text-cyan-400" /> Location for Distance Calculation
            </label>

            {!location && !locationError && (
              <button
                type="button"
                onClick={getLocation}
                disabled={gettingLocation}
                className="w-full bg-black/50 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-center flex items-center justify-center gap-2 transition-colors hover:border-cyan-500/30 focus:border-cyan-500/50 focus:outline-none disabled:opacity-50"
              >
                {gettingLocation ? (
                  <><Loader2 size={14} className="animate-spin" /> Getting location...</>
                ) : (
                  <><Crosshair size={14} /> Get My Location</>
                )}
              </button>
            )}

            {location && (
              <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3 text-emerald-400 text-sm">
                <div className="flex items-center gap-2 font-medium">
                  <Check size={14} />
                  Location captured successfully
                </div>
                <p className="text-emerald-600 text-xs mt-1">
                  Accuracy: ~{Math.round(location.accuracy)}m • This helps tutors find you
                </p>
              </div>
            )}

            {locationError && (
              <div className="bg-amber-950/20 border border-amber-500/30 rounded-xl p-3 text-amber-400 text-sm">
                <div className="flex items-start gap-2">
                  <AlertCircle size={14} className="mt-0.5 shrink-0" />
                  <div>
                    <p className="font-medium">Optional location capture failed</p>
                    <p className="text-amber-600 text-xs mt-1">{locationError}</p>
                    <button
                      type="button"
                      onClick={() => { setLocationError(null); getLocation(); }}
                      className="text-amber-400 underline text-xs mt-2"
                    >
                      Try again
                    </button>
                  </div>
                </div>
              </div>
            )}

            <p className="text-zinc-600 text-[10px] mt-2">
              Optional: Allows tutors to see accurate distance. Zone selection below is required.
            </p>
          </div>

          {/* Subject Selection - Multi-select */}
          <div className="bg-zinc-900/40 border border-zinc-800 rounded-2xl p-6" ref={subjectDropdownRef}>
            <label className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-zinc-400 mb-3">
              <BookOpen size={14} className="text-cyan-400" /> Subjects Required
            </label>

            {/* Subject dropdown trigger */}
            <button
              type="button"
              onClick={() => setSubjectDropdownOpen(p => !p)}
              className="w-full bg-black/50 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-left flex items-center justify-between transition-colors hover:border-cyan-500/30 focus:border-cyan-500/50 focus:outline-none"
            >
              <span className={selectedSubjects.length === 0 ? 'text-zinc-600' : 'text-white'}>
                {selectedSubjects.length === 0
                  ? 'Select subjects you need tutoring for…'
                  : `${selectedSubjects.length} subject${selectedSubjects.length > 1 ? 's' : ''} selected`}
              </span>
              <ChevronDown
                size={14}
                className={`text-zinc-500 transition-transform ${subjectDropdownOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {/* Selected subject chips */}
            {selectedSubjects.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-3">
                {selectedSubjects.map(subject => (
                  <span
                    key={subject}
                    className="inline-flex items-center gap-1 bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-[10px] font-bold px-2.5 py-1 rounded-lg"
                  >
                    {subject}
                    <button
                      type="button"
                      onClick={() => toggleSubject(subject)}
                      className="text-cyan-600 hover:text-red-400 ml-0.5 transition-colors"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Subject dropdown panel */}
            {subjectDropdownOpen && (
              <div className="absolute z-50 mt-2 w-full max-w-lg max-h-56 overflow-y-auto bg-zinc-950 border border-zinc-700 rounded-xl shadow-2xl divide-y divide-zinc-800/40">
                {SUBJECT_LIST.map(subject => {
                  const selected = selectedSubjects.includes(subject);
                  return (
                    <button
                      key={subject}
                      type="button"
                      onClick={() => toggleSubject(subject)}
                      className={`w-full flex items-center justify-between px-4 py-2.5 text-sm text-left transition-colors ${
                        selected
                          ? 'bg-cyan-500/10 text-cyan-400'
                          : 'text-zinc-300 hover:bg-zinc-900'
                      }`}
                    >
                      {subject}
                      {selected && <Check size={14} className="text-cyan-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Your Area - single select */}
          <div className="bg-zinc-900/40 border border-zinc-800 rounded-2xl p-6">
            <label className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-zinc-400 mb-3">
              <MapPin size={14} className="text-cyan-400" /> Your Zone (Primary)
            </label>
            <select
              value={studentArea}
              onChange={e => setStudentArea(e.target.value)}
              required
              className="w-full bg-black/50 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white focus:border-cyan-500/50 focus:outline-none transition-colors appearance-none"
            >
              <option value="" disabled>Select your neighbourhood…</option>
              {DHAKA_AREAS.map(area => (
                <option key={area} value={area}>{area}</option>
              ))}
            </select>
            <p className="text-zinc-600 text-[10px] mt-2">
              Tutors in this zone will see your job as the highest priority match.
            </p>
          </div>

          {/* Preferred Teaching Zones - multi-select dropdown */}
          <div className="bg-zinc-900/40 border border-zinc-800 rounded-2xl p-6" ref={dropdownRef}>
            <label className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-zinc-400 mb-3">
              <MapPin size={14} className="text-emerald-400" /> Preferred Teaching Zones
            </label>

            {/* Trigger button */}
            <button
              type="button"
              onClick={() => setPrefDropdownOpen(p => !p)}
              className="w-full bg-black/50 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-left flex items-center justify-between transition-colors hover:border-cyan-500/30 focus:border-cyan-500/50 focus:outline-none"
            >
              <span className={preferredAreas.length === 0 ? 'text-zinc-600' : 'text-white'}>
                {preferredAreas.length === 0
                  ? 'Select zones where tutors can teach you…'
                  : `${preferredAreas.length} zone${preferredAreas.length > 1 ? 's' : ''} selected`}
              </span>
              <ChevronDown
                size={14}
                className={`text-zinc-500 transition-transform ${prefDropdownOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {/* Selected zone chips */}
            {preferredAreas.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-3">
                {preferredAreas.map(area => (
                  <span
                    key={area}
                    className="inline-flex items-center gap-1 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold px-2.5 py-1 rounded-lg"
                  >
                    {area}
                    <button
                      type="button"
                      onClick={() => togglePreferredArea(area)}
                      className="text-emerald-600 hover:text-red-400 ml-0.5 transition-colors"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Dropdown panel */}
            {prefDropdownOpen && (
              <div className="absolute z-50 mt-2 w-full max-w-lg max-h-56 overflow-y-auto bg-zinc-950 border border-zinc-700 rounded-xl shadow-2xl divide-y divide-zinc-800/40">
                {DHAKA_AREAS.map(area => {
                  const selected = preferredAreas.includes(area);
                  const isPrimary = area === studentArea;

                  if (isPrimary) return null; // Don't show primary area in preferred list

                  return (
                    <button
                      key={area}
                      type="button"
                      onClick={() => togglePreferredArea(area)}
                      className={`w-full flex items-center justify-between px-4 py-2.5 text-sm text-left transition-colors ${
                        selected
                          ? 'bg-emerald-500/10 text-emerald-400'
                          : 'text-zinc-300 hover:bg-zinc-900'
                      }`}
                    >
                      {area}
                      {selected && <Check size={14} className="text-emerald-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            <p className="text-zinc-600 text-[10px] mt-2">
              Tutors whose base area matches any of these zones will also see your job.
            </p>
          </div>

          {/* Budget Range */}
          <div className="bg-zinc-900/40 border border-zinc-800 rounded-2xl p-6">
            <label className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-zinc-400 mb-3">
              <DollarSign size={14} className="text-cyan-400" /> Budget Range (৳ per hour)
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-500 mb-2">Minimum</label>
                <input
                  type="number"
                  value={budgetMin}
                  onChange={e => setBudgetMin(Number(e.target.value))}
                  min={100}
                  max={5000}
                  required
                  className="w-full bg-black/50 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white focus:border-cyan-500/50 focus:outline-none transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-500 mb-2">Maximum</label>
                <input
                  type="number"
                  value={budgetMax}
                  onChange={e => setBudgetMax(Number(e.target.value))}
                  min={budgetMin + 50}
                  max={10000}
                  required
                  className="w-full bg-black/50 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white focus:border-cyan-500/50 focus:outline-none transition-colors"
                />
              </div>
            </div>

            <div className="mt-4 bg-black/30 rounded-lg p-3 text-center">
              <p className="text-zinc-300 text-sm font-medium">
                ৳{budgetMin.toLocaleString()} - ৳{budgetMax.toLocaleString()} per hour
              </p>
              <p className="text-zinc-600 text-xs mt-1">
                Monthly estimate: ৳{(budgetMin * hoursPerClass * daysPerWeek * 4).toLocaleString()} - ৳{(budgetMax * hoursPerClass * daysPerWeek * 4).toLocaleString()}
              </p>
            </div>
          </div>

          {/* Time Preferences */}
          <div className="bg-zinc-900/40 border border-zinc-800 rounded-2xl p-6">
            <label className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-zinc-400 mb-4">
              <Clock size={14} className="text-cyan-400" /> Class Schedule Preferences
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-500 mb-2">Hours per class</label>
                <select
                  value={hoursPerClass}
                  onChange={e => setHoursPerClass(Number(e.target.value))}
                  className="w-full bg-black/50 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white focus:border-cyan-500/50 focus:outline-none transition-colors appearance-none"
                >
                  <option value={0.5}>30 minutes</option>
                  <option value={1}>1 hour</option>
                  <option value={1.5}>1.5 hours</option>
                  <option value={2}>2 hours</option>
                  <option value={2.5}>2.5 hours</option>
                  <option value={3}>3 hours</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-500 mb-2">Days per week</label>
                <select
                  value={daysPerWeek}
                  onChange={e => setDaysPerWeek(Number(e.target.value))}
                  className="w-full bg-black/50 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white focus:border-cyan-500/50 focus:outline-none transition-colors appearance-none"
                >
                  <option value={1}>1 day</option>
                  <option value={2}>2 days</option>
                  <option value={3}>3 days</option>
                  <option value={4}>4 days</option>
                  <option value={5}>5 days</option>
                  <option value={6}>6 days</option>
                  <option value={7}>Daily</option>
                </select>
              </div>
            </div>

            <div className="mt-4 bg-black/30 rounded-lg p-3 text-center">
              <p className="text-zinc-300 text-sm">
                <Calendar size={14} className="inline mr-1" />
                {hoursPerClass === 1 ? '1 hour' : `${hoursPerClass} hours`} per class, {daysPerWeek} {daysPerWeek === 1 ? 'day' : 'days'} per week
              </p>
              <p className="text-zinc-600 text-xs mt-1">
                Total weekly hours: {(hoursPerClass * daysPerWeek).toFixed(1)}
              </p>
            </div>
          </div>

          {/* Description */}
          <div className="bg-zinc-900/40 border border-zinc-800 rounded-2xl p-6">
            <label className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-zinc-400 mb-3">
              <FileText size={14} className="text-cyan-400" /> Additional Requirements
            </label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              required
              rows={5}
              placeholder="Describe your specific requirements: current academic level, topics to focus on, preferred teaching style, schedule preferences, any special needs, etc."
              className="w-full bg-black/50 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white placeholder-zinc-600 focus:border-cyan-500/50 focus:outline-none transition-colors resize-none"
            />
            <div className="flex justify-between mt-2">
              <p className="text-zinc-600 text-[10px]">
                Be specific to attract the right tutors
              </p>
              <p className="text-zinc-600 text-[10px]">
                {description.length}/500
              </p>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="bg-red-950/30 border border-red-500/30 rounded-xl p-4 text-red-400 text-sm">
              <AlertCircle size={14} className="inline mr-2" />
              {error}
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={pending}
            className="w-full bg-gradient-to-r from-cyan-500 to-cyan-400 hover:from-cyan-400 hover:to-cyan-300 disabled:opacity-50 disabled:cursor-not-allowed text-black font-black uppercase tracking-widest text-sm py-4 rounded-2xl transition-all duration-200 flex items-center justify-center gap-2 shadow-[0_0_30px_rgba(6,182,212,0.3)] hover:shadow-[0_0_40px_rgba(6,182,212,0.4)]"
          >
            {pending ? (
              <><Loader2 size={16} className="animate-spin" /> Posting Job...</>
            ) : (
              'Post Tuition Job'
            )}
          </button>

          <p className="text-center text-zinc-600 text-xs mt-4">
            Your job will be visible to verified tutors in your selected zones immediately.
          </p>
        </form>

      </div>
    </div>
  );
}