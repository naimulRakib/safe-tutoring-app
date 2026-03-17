'use client';

import React, { useState, useEffect } from 'react';
import { createClient } from '@/app/utils/supabase/client';
import { GraduationCap, BookOpen, Save, X } from 'lucide-react';
import { safeSplit } from './profile/constants';
import { StudentProfileForm } from './profile/StudentProfileForm';
import { TutorProfileForm } from './profile/TutorProfileForm';

interface ProfileAdvancedProps {
  onClose: () => void;
  role?: string;
}

export default function ProfileAdvanced({ onClose, role: propRole }: ProfileAdvancedProps) {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [extracting, setExtracting] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [currentRole, setCurrentRole] = useState<string | null>(propRole || null);

  // ==========================================
  // 🎓 STUDENT STATE
  // ==========================================
  const [studentBasic, setStudentBasic] = useState({ full_name: '', institution: '', class_level: '', age: '', gender: 'Any', mobile: '' });
  const [studentTuition, setStudentTuition] = useState<any>({ subjects: '', salary_min: '', salary_max: '', days_per_week: '', work_hours: '' });
  const [studentPriority, setStudentPriority] = useState({ tutor_gender: 'Any', preferred_institution: '', other_requirements: '' });
  const [studentCourse, setStudentCourse] = useState({ active: false, topic: '', duration: '', offer_price: '', details: '' });
  const [studentFiles, setStudentFiles] = useState<{ id_card_url: string; id_card_details?: any }>({
    id_card_url: '',
    id_card_details: null
  });

  // ==========================================
  // 👨‍🏫 TUTOR STATE
  // ==========================================
  const [tutorBasic, setTutorBasic] = useState({ full_name: '', age: '', edu_level: '', institution: '', occupation: '', mobile: '', current_address: '', gender: '' });
  const [tutorTeaching, setTutorTeaching] = useState<any>({
    class_pref: '',
    subject_pref: '',
    days_per_week: '',
    hours_per_day: '',
    gender_pref: 'Any',
    salary_min: '',
    salary_max: '',
    preferred_area: '',
    optional_areas: [] as string[]
  });
  const [tutorCourse, setTutorCourse] = useState({ active: false, title: '', duration: '', price: '', details: '' });
  const [tutorBio, setTutorBio] = useState('');
  const [tutorFiles, setTutorFiles] = useState<{ cv_url: string; nid_url: string; id_card_url: string; cv_details?: any; nid_details?: any; id_card_details?: any }>({
    cv_url: '', nid_url: '', id_card_url: '', cv_details: null, nid_details: null, id_card_details: null
  });

  // --- LOAD DATA ---
  useEffect(() => {
    async function loadData() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        setUserId(user.id);

        let activeRole = propRole;
        if (!activeRole) {
          const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
          activeRole = profile?.role;
        }
        setCurrentRole(activeRole || null);

        if (activeRole === 'student') {
          const { data: s } = await supabase.from('students').select('*').eq('id', user.id).maybeSingle();
          if (s) {
            if (s.basic_info) setStudentBasic((prev: any) => ({ ...prev, ...s.basic_info }));
            if (s.tuition_details) setStudentTuition((prev: any) => ({ ...prev, ...s.tuition_details }));
            if (s.tutor_priority) setStudentPriority((prev: any) => ({ ...prev, ...s.tutor_priority }));
            if (s.custom_course_plan) setStudentCourse({ active: true, ...s.custom_course_plan });
            if (s.verification) setStudentFiles({
              id_card_url: s.verification.id_card_url || '',
              id_card_details: s.verification.id_card_details || null
            });
          }
        } else if (activeRole === 'tutor') {
          const { data: t } = await supabase.from('tutors').select('*').eq('id', user.id).maybeSingle();
          if (t) {
            if (t.basic_info) setTutorBasic(prev => ({ ...prev, ...t.basic_info }));
            if (t.gender) setTutorBasic(prev => ({ ...prev, gender: t.gender || '' }));
            if (t.teaching_details) {
              setTutorTeaching((prev: any) => ({
                ...prev,
                ...t.teaching_details,
                optional_areas: t.teaching_details.optional_areas || []
              }));
            }
            if (t.custom_course) setTutorCourse({ active: true, ...t.custom_course });
            if (t.bio) setTutorBio(t.bio);
            if (t.verification) setTutorFiles({
              cv_url: t.verification.cv_url || '',
              nid_url: t.verification.nid_url || '',
              id_card_url: t.verification.id_card_url || '',
              cv_details: t.verification.cv_details || null,
              nid_details: t.verification.nid_details || null,
              id_card_details: t.verification.id_card_details || null
            });
          }
        }
      } catch (error) {
        console.error("Load Error:", error);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propRole]);

  // --- HELPERS ---
  const addOptionalArea = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const area = e.target.value;
    if (area && !tutorTeaching.optional_areas.includes(area) && area !== tutorTeaching.preferred_area) {
      setTutorTeaching((prev: any) => ({ ...prev, optional_areas: [...prev.optional_areas, area] }));
    }
    e.target.value = "";
  };

  const removeOptionalArea = (area: string) => {
    setTutorTeaching((prev: any) => ({ ...prev, optional_areas: prev.optional_areas.filter((a: string) => a !== area) }));
  };

  const addStudentSubject = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const sub = e.target.value;
    if (!sub) return;
    const currentList = safeSplit(studentTuition.subjects);
    if (!currentList.includes(sub)) {
      setStudentTuition((prev: any) => ({ ...prev, subjects: [...currentList, sub].join(', ') }));
    }
    e.target.value = "";
  };

  const removeStudentSubject = (sub: string) => {
    const currentList = safeSplit(studentTuition.subjects);
    setStudentTuition((prev: any) => ({ ...prev, subjects: currentList.filter(s => s !== sub).join(', ') }));
  };

  const addTutorSubject = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const sub = e.target.value;
    if (!sub) return;
    const currentList = safeSplit(tutorTeaching.subject_pref);
    if (!currentList.includes(sub)) {
      setTutorTeaching((prev: any) => ({ ...prev, subject_pref: [...currentList, sub].join(', ') }));
    }
    e.target.value = "";
  };

  const removeTutorSubject = (sub: string) => {
    const currentList = safeSplit(tutorTeaching.subject_pref);
    setTutorTeaching((prev: any) => ({ ...prev, subject_pref: currentList.filter(s => s !== sub).join(', ') }));
  };

  // --- FILE UPLOAD ---
  const handleFileUpload = async (e: any, type: 'cv' | 'nid' | 'student_id' | 'tutor_id') => {
    if (!userId || !e.target.files[0]) return;
    const file = e.target.files[0];
    const filePath = `${userId}/${type}_${Date.now()}.${file.name.split('.').pop()}`;

    try {
      setSaving(true);
      const { error } = await supabase.storage.from('documents').upload(filePath, file);
      if (error) throw error;
      const { data: { publicUrl } } = supabase.storage.from('documents').getPublicUrl(filePath);

      if (type === 'student_id') setStudentFiles(p => ({ ...p, id_card_url: publicUrl }));
      else if (type === 'tutor_id') setTutorFiles(p => ({ ...p, id_card_url: publicUrl }));
      else setTutorFiles(p => ({ ...p, [`${type}_url`]: publicUrl }));

      setExtracting(type);
      const res = await fetch('/api/analyze-id-card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: publicUrl, documentType: type })
      });
      const result = await res.json();
      setExtracting(null);

      if (result.success && result.data) {
        if (type === 'student_id') {
          setStudentFiles(p => ({ ...p, id_card_details: result.data }));
          if (result.data.student_name) setStudentBasic(p => ({ ...p, full_name: result.data.student_name }));
          if (result.data.institution_name) setStudentBasic(p => ({ ...p, institution: result.data.institution_name }));
        } else if (type === 'cv') {
          setTutorFiles(p => ({ ...p, cv_details: result.data }));
          if (result.data.full_name) setTutorBasic(p => ({ ...p, full_name: result.data.full_name }));
        } else if (type === 'nid') {
          setTutorFiles(p => ({ ...p, nid_details: result.data }));
          if (result.data.full_name) setTutorBasic(p => ({ ...p, full_name: result.data.full_name }));
        } else if (type === 'tutor_id') {
          setTutorFiles(p => ({ ...p, id_card_details: result.data }));
          if (result.data.full_name || result.data.student_name) setTutorBasic(p => ({ ...p, full_name: result.data.full_name || result.data.student_name }));
          if (result.data.institution_name) setTutorBasic(p => ({ ...p, institution: result.data.institution_name }));
        }
        alert("✅ AI Scan Complete! Data Extracted.");
      } else {
        alert("Uploaded, but AI couldn't read the text clearly.");
      }
    } catch (err: any) {
      alert("Error: " + err.message);
      setExtracting(null);
    } finally {
      setSaving(false);
    }
  };

  // --- SAVE ---
  const handleSave = async () => {
    if (!userId) return;
    setSaving(true);
    try {
      const { data: profileData } = await supabase.from('profiles').select('location, location_area').eq('id', userId).single();

      if (currentRole === 'student') {
        const payload = {
          id: userId,
          basic_info: { ...studentBasic, age: parseInt(studentBasic.age) || 0 },
          tuition_details: {
            ...studentTuition,
            subjects: safeSplit(studentTuition.subjects),
            salary_min: parseInt(studentTuition.salary_min) || 0,
            salary_max: parseInt(studentTuition.salary_max) || 0,
            days_per_week: parseInt(studentTuition.days_per_week) || 0,
            work_hours: parseFloat(studentTuition.work_hours) || 0
          },
          tutor_priority: studentPriority,
          custom_course_plan: studentCourse.active ? { ...studentCourse, offer_price: parseInt(studentCourse.offer_price) || 0 } : null,
          verification: { ...studentFiles, status: studentFiles.id_card_url ? 'pending' : 'unverified' },
          location: profileData?.location,
          primary_area: profileData?.location_area
        };
        const { error } = await supabase.from('students').upsert(payload);
        if (error) throw error;
      } else if (currentRole === 'tutor') {
        const { gender: tutorGender, ...basicInfoData } = tutorBasic;
        const payload = {
          id: userId,
          gender: tutorGender || null,
          basic_info: { ...basicInfoData, age: parseInt(tutorBasic.age) || 0 },
          teaching_details: {
            ...tutorTeaching,
            subject_pref: safeSplit(tutorTeaching.subject_pref).join(', '),
            days_per_week: parseInt(tutorTeaching.days_per_week) || 0,
            hours_per_day: parseFloat(tutorTeaching.hours_per_day) || 0,
            salary_min: parseInt(tutorTeaching.salary_min) || 0,
            salary_max: parseInt(tutorTeaching.salary_max) || 0
          },
          custom_course: tutorCourse.active ? { ...tutorCourse } : null,
          verification: {
            cv_url: tutorFiles.cv_url,
            nid_url: tutorFiles.nid_url,
            id_card_url: tutorFiles.id_card_url,
            cv_details: tutorFiles.cv_details,
            nid_details: tutorFiles.nid_details,
            id_card_details: tutorFiles.id_card_details,
            is_verified: false
          },
          bio: tutorBio,
          location: profileData?.location,
          primary_area: profileData?.location_area
        };
        const { error } = await supabase.from('tutors').upsert(payload);
        if (error) throw error;
      }
      alert("Profile Saved Successfully!");
      onClose();
    } catch (e: any) { alert(e.message); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="w-full h-96 flex items-center justify-center text-emerald-500 font-mono">LOADING_DATA...</div>;

  return (
    <div className="w-full bg-[#0a0a0a] border border-white/10 rounded-xl shadow-2xl p-6 relative max-h-[85vh] overflow-y-auto font-sans">

      {/* HEADER */}
      <div className="flex justify-between items-start mb-8 border-b border-white/10 pb-4">
        <div>
          <h2 className="text-xl font-black text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-cyan-400 flex items-center gap-2">
            {currentRole === 'tutor' ? <GraduationCap size={20}/> : <BookOpen size={20}/>}
            {currentRole === 'tutor' ? 'TUTOR DATABASE' : 'STUDENT REQ'}
          </h2>
          <p className="text-[10px] text-gray-500 font-mono mt-1 uppercase tracking-widest">
            {currentRole === 'tutor' ? 'Secure Data Entry' : 'Academic Requirements'}
          </p>
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-white"><X size={20}/></button>
      </div>

      {/* STUDENT FORM */}
      {currentRole === 'student' && (
        <StudentProfileForm
          studentBasic={studentBasic} setStudentBasic={setStudentBasic}
          studentTuition={studentTuition} setStudentTuition={setStudentTuition}
          studentPriority={studentPriority} setStudentPriority={setStudentPriority}
          studentCourse={studentCourse} setStudentCourse={setStudentCourse}
          studentFiles={studentFiles}
          extracting={extracting}
          onAddSubject={addStudentSubject}
          onRemoveSubject={removeStudentSubject}
          onFileUpload={handleFileUpload}
        />
      )}

      {/* TUTOR FORM */}
      {currentRole === 'tutor' && (
        <TutorProfileForm
          tutorBasic={tutorBasic} setTutorBasic={setTutorBasic}
          tutorTeaching={tutorTeaching} setTutorTeaching={setTutorTeaching}
          tutorCourse={tutorCourse} setTutorCourse={setTutorCourse}
          tutorBio={tutorBio} setTutorBio={setTutorBio}
          tutorFiles={tutorFiles}
          extracting={extracting}
          onAddSubject={addTutorSubject}
          onRemoveSubject={removeTutorSubject}
          onAddOptionalArea={addOptionalArea}
          onRemoveOptionalArea={removeOptionalArea}
          onFileUpload={handleFileUpload}
        />
      )}

      {/* FOOTER */}
      <div className="sticky bottom-0 pt-6 mt-4 bg-gradient-to-t from-[#0a0a0a] to-transparent">
        <button onClick={handleSave} disabled={saving || extracting !== null} className="w-full bg-white text-black font-bold py-3 rounded-lg hover:bg-zinc-200 transition-all active:scale-[0.98] shadow-lg flex items-center justify-center gap-2 text-xs tracking-widest">
          {saving ? 'SAVING...' : extracting ? 'AI PROCESSING...' : 'SAVE & UPDATE DATABASE'} <Save size={14} />
        </button>
      </div>

      <style jsx>{`
        .input-dark { width: 100%; background-color: #111; border: 1px solid #27272a; border-radius: 4px; padding: 8px 12px; color: white; font-size: 12px; outline: none; transition: border-color 0.2s; }
        .input-dark:focus { border-color: #10B981; }
      `}</style>
    </div>
  );
}
