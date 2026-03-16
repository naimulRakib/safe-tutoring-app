'use client';

import React from 'react';
import { UserCircle, Briefcase, BookOpen, MapPin, Package, FileText, X, ScanFace } from 'lucide-react';
import { Row } from './Row';
import { DHAKA_AREAS, ACADEMIC_CLASSES, SUBJECT_LIST, safeSplit } from './constants';

interface TutorProfileFormProps {
  tutorBasic: any;
  setTutorBasic: (v: any) => void;
  tutorTeaching: any;
  setTutorTeaching: (v: any) => void;
  tutorCourse: any;
  setTutorCourse: (v: any) => void;
  tutorBio: string;
  setTutorBio: (v: string) => void;
  tutorFiles: { cv_url: string; nid_url: string; id_card_url?: string; cv_details?: any; nid_details?: any; id_card_details?: any };
  extracting: string | null;
  onAddSubject: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  onRemoveSubject: (sub: string) => void;
  onAddOptionalArea: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  onRemoveOptionalArea: (area: string) => void;
  onFileUpload: (e: any, type: 'cv' | 'nid' | 'student_id' | 'tutor_id') => void;
}

export const TutorProfileForm = ({
  tutorBasic, setTutorBasic,
  tutorTeaching, setTutorTeaching,
  tutorCourse, setTutorCourse,
  tutorBio, setTutorBio,
  tutorFiles,
  extracting,
  onAddSubject, onRemoveSubject,
  onAddOptionalArea, onRemoveOptionalArea,
  onFileUpload,
}: TutorProfileFormProps) => (
  <div className="space-y-8 animate-in fade-in">

    {/* PERSONAL IDENTIFICATION */}
    <section>
      <h3 className="text-xs font-bold text-emerald-500 mb-4 flex items-center gap-2 border-b border-emerald-500/20 pb-1 w-fit"><UserCircle size={14}/> PERSONAL IDENTIFICATION</h3>
      <div className="space-y-1">
        <Row label="Full Name"><input value={tutorBasic.full_name} onChange={e => setTutorBasic({...tutorBasic, full_name: e.target.value})} className="input-dark" /></Row>
        <Row label="Age"><input type="number" value={tutorBasic.age} onChange={e => setTutorBasic({...tutorBasic, age: e.target.value})} className="input-dark w-24" /></Row>
        <Row label="Gender">
          <select value={tutorBasic.gender || ''} onChange={e => setTutorBasic({...tutorBasic, gender: e.target.value})} className="input-dark">
            <option value="">Select Gender</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
            <option value="Other">Other</option>
            <option value="Prefer not to say">Prefer not to say</option>
          </select>
        </Row>
        <Row label="Mobile"><input value={tutorBasic.mobile} onChange={e => setTutorBasic({...tutorBasic, mobile: e.target.value})} className="input-dark" /></Row>
        <Row label="Address"><input value={tutorBasic.current_address} onChange={e => setTutorBasic({...tutorBasic, current_address: e.target.value})} className="input-dark" /></Row>
      </div>
    </section>

    {/* ACADEMIC BACKGROUND */}
    <section>
      <h3 className="text-xs font-bold text-blue-500 mb-4 flex items-center gap-2 border-b border-blue-500/20 pb-1 w-fit"><Briefcase size={14}/> ACADEMIC BACKGROUND</h3>
      <div className="space-y-1">
        <Row label="Institution"><input value={tutorBasic.institution} onChange={e => setTutorBasic({...tutorBasic, institution: e.target.value})} className="input-dark" placeholder="e.g. BUET" /></Row>
        <Row label="Level/Degree"><input value={tutorBasic.edu_level} onChange={e => setTutorBasic({...tutorBasic, edu_level: e.target.value})} className="input-dark" placeholder="e.g. B.Sc in CSE" /></Row>
        <Row label="Occupation"><input value={tutorBasic.occupation} onChange={e => setTutorBasic({...tutorBasic, occupation: e.target.value})} className="input-dark" placeholder="Student / Job Holder" /></Row>
      </div>
    </section>

    {/* TEACHING PREFERENCES */}
    <section>
      <h3 className="text-xs font-bold text-purple-500 mb-4 flex items-center gap-2 border-b border-purple-500/20 pb-1 w-fit"><BookOpen size={14}/> TEACHING PREFERENCES</h3>
      <div className="space-y-1">
        <Row label="Subjects">
          <div className="w-full">
            <select onChange={onAddSubject} className="input-dark mb-2">
              <option value="">+ Add Subject</option>
              {SUBJECT_LIST.map(sub => <option key={sub} value={sub}>{sub}</option>)}
            </select>
            <div className="flex flex-wrap gap-2">
              {safeSplit(tutorTeaching.subject_pref).map((sub: string, idx: number) => (
                <span key={idx} className="bg-purple-900/30 text-purple-300 text-[10px] px-2 py-1 rounded flex items-center gap-1 border border-purple-800">
                  {sub} <button onClick={() => onRemoveSubject(sub)} className="hover:text-red-400"><X size={10} /></button>
                </span>
              ))}
            </div>
          </div>
        </Row>
        <Row label="Class Pref">
          <select value={tutorTeaching.class_pref} onChange={e => setTutorTeaching({...tutorTeaching, class_pref: e.target.value})} className="input-dark">
            <option value="">Select Class Preference</option>
            <option value="All Classes">All Classes</option>
            {ACADEMIC_CLASSES.map(cls => <option key={cls} value={cls}>{cls}</option>)}
          </select>
        </Row>
        <Row label="Schedule">
          <div className="flex gap-2">
            <input value={tutorTeaching.days_per_week} onChange={e => setTutorTeaching({...tutorTeaching, days_per_week: e.target.value})} className="input-dark w-1/2" placeholder="Days/Wk" type="number"/>
            <input value={tutorTeaching.hours_per_day} onChange={e => setTutorTeaching({...tutorTeaching, hours_per_day: e.target.value})} className="input-dark w-1/2" placeholder="Hrs/Day" type="number"/>
          </div>
        </Row>
        <Row label="Expected Pay">
          <div className="flex gap-2 items-center">
            <input value={tutorTeaching.salary_min} onChange={e => setTutorTeaching({...tutorTeaching, salary_min: e.target.value})} className="input-dark w-1/2" placeholder="Min" type="number"/>
            <span className="text-zinc-600">-</span>
            <input value={tutorTeaching.salary_max} onChange={e => setTutorTeaching({...tutorTeaching, salary_max: e.target.value})} className="input-dark w-1/2" placeholder="Max" type="number"/>
          </div>
        </Row>
      </div>
    </section>

    {/* TUITION ZONES */}
    <section>
      <h3 className="text-xs font-bold text-emerald-500 mb-4 flex items-center gap-2 border-b border-emerald-500/20 pb-1 w-fit"><MapPin size={14}/> TUITION ZONES</h3>
      <div className="mb-4">
        <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">Main Preferred Area</label>
        <select value={tutorTeaching.preferred_area} onChange={e => setTutorTeaching({...tutorTeaching, preferred_area: e.target.value})} className="input-dark">
          <option value="">Select Main Area</option>
          {DHAKA_AREAS.map(area => <option key={area} value={area}>{area}</option>)}
        </select>
      </div>
      <div className="mb-2">
        <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">Optional Areas (Add Multiple)</label>
        <select onChange={onAddOptionalArea} className="input-dark mb-2">
          <option value="">+ Add Area</option>
          {DHAKA_AREAS.map(area => <option key={area} value={area}>{area}</option>)}
        </select>
        <div className="flex flex-wrap gap-2">
          {tutorTeaching.optional_areas?.map((area: string, idx: number) => (
            <span key={idx} className="bg-zinc-800 text-zinc-300 text-[10px] px-2 py-1 rounded flex items-center gap-1 border border-zinc-700">
              {area} <button onClick={() => onRemoveOptionalArea(area)} className="hover:text-red-400"><X size={10} /></button>
            </span>
          ))}
        </div>
      </div>
    </section>

    {/* CUSTOM COURSE */}
    <section className="bg-zinc-900/50 p-4 rounded-lg border border-zinc-800">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xs font-bold text-yellow-500 flex items-center gap-2"><Package size={14}/> CUSTOM COURSE OFFER</h3>
        <label className="relative inline-flex items-center cursor-pointer">
          <input type="checkbox" checked={tutorCourse.active} onChange={e => setTutorCourse({...tutorCourse, active: e.target.checked})} className="sr-only peer" />
          <div className="w-9 h-5 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:bg-yellow-500 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-full"></div>
        </label>
      </div>
      {tutorCourse.active && (
        <div className="space-y-1 animate-in slide-in-from-top-2">
          <Row label="Course Title"><input value={tutorCourse.title} onChange={e => setTutorCourse({...tutorCourse, title: e.target.value})} className="input-dark" /></Row>
          <Row label="Duration"><input value={tutorCourse.duration} onChange={e => setTutorCourse({...tutorCourse, duration: e.target.value})} className="input-dark" /></Row>
          <Row label="Price"><input value={tutorCourse.price} onChange={e => setTutorCourse({...tutorCourse, price: e.target.value})} className="input-dark font-bold text-yellow-500" /></Row>
          <Row label="Details"><textarea value={tutorCourse.details} onChange={e => setTutorCourse({...tutorCourse, details: e.target.value})} className="input-dark h-20" /></Row>
        </div>
      )}
    </section>

    {/* BIO & VERIFICATION */}
    <section>
      <h3 className="text-xs font-bold text-gray-400 mb-4 flex items-center gap-2 border-b border-gray-800 pb-1 w-fit"><FileText size={14}/> BIO & VERIFICATION</h3>
      <div className="space-y-4">
        <textarea value={tutorBio} onChange={e => setTutorBio(e.target.value)} className="input-dark w-full h-24" placeholder="Write a bio for students to see..." />
        <div className="flex gap-4">
          <div className={`flex-1 border border-dashed rounded-lg p-3 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors ${tutorFiles.cv_url ? 'border-emerald-500 bg-emerald-900/10' : 'border-zinc-700 hover:bg-zinc-900'}`}>
            <input type="file" onChange={(e) => onFileUpload(e, 'cv')} className="hidden" id="cv_up" />
            <label htmlFor="cv_up" className="text-center cursor-pointer w-full text-[10px] text-zinc-400">
              {extracting === 'cv' ? <ScanFace size={24} className="mx-auto text-emerald-400 animate-pulse"/> : tutorFiles.cv_url ? 'CV UPLOADED' : 'UPLOAD CV'}
            </label>
          </div>
          <div className={`flex-1 border border-dashed rounded-lg p-3 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors ${tutorFiles.id_card_url ? 'border-blue-500 bg-blue-900/10' : 'border-zinc-700 hover:bg-zinc-900'}`}>
            <input type="file" onChange={(e) => onFileUpload(e, 'tutor_id')} className="hidden" id="tutor_id_up" />
            <label htmlFor="tutor_id_up" className="text-center cursor-pointer w-full text-[10px] text-zinc-400">
              {extracting === 'tutor_id' ? <ScanFace size={24} className="mx-auto text-blue-400 animate-pulse"/> : tutorFiles.id_card_url ? 'ID CARD UPLOADED' : 'UPLOAD ID CARD'}
            </label>
            <span className="text-[8px] text-blue-500/60 text-center leading-tight">University / Institution ID (public)</span>
          </div>
          <div className={`flex-1 border border-dashed rounded-lg p-3 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors ${tutorFiles.nid_url ? 'border-zinc-600 bg-zinc-800/30' : 'border-zinc-700 hover:bg-zinc-900'}`}>
            <input type="file" onChange={(e) => onFileUpload(e, 'nid')} className="hidden" id="nid_up" />
            <label htmlFor="nid_up" className="text-center cursor-pointer w-full text-[10px] text-zinc-400">
              {extracting === 'nid' ? <ScanFace size={24} className="mx-auto text-emerald-400 animate-pulse"/> : tutorFiles.nid_url ? 'NID UPLOADED' : 'UPLOAD NID'}
            </label>
            <span className="text-[8px] text-zinc-600 text-center leading-tight">Private — admin only</span>
          </div>
        </div>
      </div>
    </section>

  </div>
);
