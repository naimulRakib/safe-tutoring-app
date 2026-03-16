'use client';

import React from 'react';
import { UserCircle, BookOpen, MapPin, Package, ShieldCheck, X, ScanFace, Check, UploadCloud } from 'lucide-react';
import { Row } from './Row';
import { ACADEMIC_CLASSES, SUBJECT_LIST, safeSplit } from './constants';

interface StudentProfileFormProps {
  studentBasic: any;
  setStudentBasic: (v: any) => void;
  studentTuition: any;
  setStudentTuition: (v: any) => void;
  studentPriority: any;
  setStudentPriority: (v: any) => void;
  studentCourse: any;
  setStudentCourse: (v: any) => void;
  studentFiles: { id_card_url: string; id_card_details?: any };
  extracting: string | null;
  onAddSubject: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  onRemoveSubject: (sub: string) => void;
  onFileUpload: (e: any, type: 'cv' | 'nid' | 'student_id') => void;
}

export const StudentProfileForm = ({
  studentBasic, setStudentBasic,
  studentTuition, setStudentTuition,
  studentPriority, setStudentPriority,
  studentCourse, setStudentCourse,
  studentFiles,
  extracting,
  onAddSubject, onRemoveSubject,
  onFileUpload,
}: StudentProfileFormProps) => (
  <div className="space-y-8 animate-in fade-in">

    {/* PERSONAL INFO */}
    <section>
      <h3 className="text-xs font-bold text-emerald-500 mb-4 flex items-center gap-2 border-b border-emerald-500/20 pb-1 w-fit"><UserCircle size={14}/> PERSONAL INFO</h3>
      <div className="space-y-1">
        <Row label="Full Name"><input value={studentBasic.full_name} onChange={e => setStudentBasic({...studentBasic, full_name: e.target.value})} className="input-dark" placeholder="Real Name" /></Row>
        <Row label="Age / Gender">
          <div className="flex gap-2">
            <input type="number" value={studentBasic.age} onChange={e => setStudentBasic({...studentBasic, age: e.target.value})} className="input-dark w-20" placeholder="Age" />
            <select value={studentBasic.gender} onChange={e => setStudentBasic({...studentBasic, gender: e.target.value})} className="input-dark flex-1"><option value="Any">Any</option><option value="Male">Male</option><option value="Female">Female</option></select>
          </div>
        </Row>
        <Row label="Mobile"><input value={studentBasic.mobile} onChange={e => setStudentBasic({...studentBasic, mobile: e.target.value})} className="input-dark" placeholder="+880..." /></Row>
        <Row label="Institution"><input value={studentBasic.institution} onChange={e => setStudentBasic({...studentBasic, institution: e.target.value})} className="input-dark" placeholder="School/College Name" /></Row>
        <Row label="Class Level">
          <select value={studentBasic.class_level} onChange={e => setStudentBasic({...studentBasic, class_level: e.target.value})} className="input-dark">
            <option value="">Select Class</option>
            {ACADEMIC_CLASSES.map(cls => <option key={cls} value={cls}>{cls}</option>)}
          </select>
        </Row>
      </div>
    </section>

    {/* TUITION NEEDS */}
    <section>
      <h3 className="text-xs font-bold text-blue-500 mb-4 flex items-center gap-2 border-b border-blue-500/20 pb-1 w-fit"><BookOpen size={14}/> TUITION NEEDS</h3>
      <div className="space-y-1">
        <Row label="Subjects">
          <div className="w-full">
            <select onChange={onAddSubject} className="input-dark mb-2">
              <option value="">+ Add Subject</option>
              {SUBJECT_LIST.map(sub => <option key={sub} value={sub}>{sub}</option>)}
            </select>
            <div className="flex flex-wrap gap-2">
              {safeSplit(studentTuition.subjects).map((sub: string, idx: number) => (
                <span key={idx} className="bg-blue-900/30 text-blue-300 text-[10px] px-2 py-1 rounded flex items-center gap-1 border border-blue-800">
                  {sub} <button onClick={() => onRemoveSubject(sub)} className="hover:text-red-400"><X size={10} /></button>
                </span>
              ))}
            </div>
          </div>
        </Row>
        <Row label="Budget (Tk)">
          <div className="flex gap-2 items-center">
            <input type="number" value={studentTuition.salary_min} onChange={e => setStudentTuition({...studentTuition, salary_min: e.target.value})} className="input-dark w-1/2" placeholder="Min" />
            <input type="number" value={studentTuition.salary_max} onChange={e => setStudentTuition({...studentTuition, salary_max: e.target.value})} className="input-dark w-1/2" placeholder="Max" />
          </div>
        </Row>
        <Row label="Schedule">
          <div className="flex gap-2">
            <input type="number" value={studentTuition.days_per_week} onChange={e => setStudentTuition({...studentTuition, days_per_week: e.target.value})} className="input-dark w-1/2" placeholder="Days/Wk" />
            <input type="number" value={studentTuition.work_hours} onChange={e => setStudentTuition({...studentTuition, work_hours: e.target.value})} className="input-dark w-1/2" placeholder="Hrs/Day" />
          </div>
        </Row>
      </div>
    </section>

    {/* TUTOR PREFERENCES */}
    <section>
      <h3 className="text-xs font-bold text-purple-500 mb-4 flex items-center gap-2 border-b border-purple-500/20 pb-1 w-fit"><MapPin size={14}/> TUTOR PREFERENCES</h3>
      <div className="space-y-1">
        <Row label="Pref. Gender"><select value={studentPriority.tutor_gender} onChange={e => setStudentPriority({...studentPriority, tutor_gender: e.target.value})} className="input-dark"><option value="Any">No Preference</option><option value="Male">Male Tutor</option><option value="Female">Female Tutor</option></select></Row>
        <Row label="Pref. Inst."><input value={studentPriority.preferred_institution} onChange={e => setStudentPriority({...studentPriority, preferred_institution: e.target.value})} className="input-dark" placeholder="e.g. BUET / DMC" /></Row>
        <Row label="Other Req"><textarea value={studentPriority.other_requirements} onChange={e => setStudentPriority({...studentPriority, other_requirements: e.target.value})} className="input-dark h-16" placeholder="Requirements..." /></Row>
      </div>
    </section>

    {/* CUSTOM COURSE */}
    <section className="bg-zinc-900/50 p-4 rounded-lg border border-zinc-800">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xs font-bold text-yellow-500 flex items-center gap-2"><Package size={14}/> CUSTOM/ Grouping COURSE OFFER</h3>
        <label className="relative inline-flex items-center cursor-pointer">
          <input type="checkbox" checked={studentCourse.active} onChange={e => setStudentCourse({...studentCourse, active: e.target.checked})} className="sr-only peer" />
          <div className="w-9 h-5 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:bg-yellow-500 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-full"></div>
        </label>
      </div>
      {studentCourse.active && (
        <div className="space-y-1 animate-in slide-in-from-top-2">
          <Row label="Topic"><input value={studentCourse.topic} onChange={e => setStudentCourse({...studentCourse, topic: e.target.value})} className="input-dark font-bold text-emerald-400" placeholder="Topic" /></Row>
          <Row label="Details">
            <div className="flex gap-2">
              <input value={studentCourse.duration} onChange={e => setStudentCourse({...studentCourse, duration: e.target.value})} className="input-dark w-1/2" placeholder="Duration" />
              <input type="number" value={studentCourse.offer_price} onChange={e => setStudentCourse({...studentCourse, offer_price: e.target.value})} className="input-dark w-1/2 font-bold text-yellow-500" placeholder="Price" />
            </div>
          </Row>
          <Row label="Desc"><textarea value={studentCourse.details} onChange={e => setStudentCourse({...studentCourse, details: e.target.value})} className="input-dark h-16" placeholder="Describe..." /></Row>
        </div>
      )}
    </section>

    {/* VERIFICATION */}
    <section>
      <h3 className="text-xs font-bold text-gray-400 mb-4 flex items-center gap-2 border-b border-gray-800 pb-1 w-fit"><ShieldCheck size={14}/> VERIFICATION & AI SCAN</h3>
      <div className={`border border-dashed rounded-lg p-4 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors ${studentFiles.id_card_url ? 'border-emerald-500 bg-emerald-900/10' : 'border-zinc-700 hover:bg-zinc-900'}`}>
        <input type="file" onChange={(e) => onFileUpload(e, 'student_id')} className="hidden" id="sid_up" />
        <label htmlFor="sid_up" className="text-center cursor-pointer w-full">
          {extracting === 'student_id' ? (
            <div className="flex flex-col items-center text-emerald-400 animate-pulse"><ScanFace size={30} /><span className="text-xs mt-2 font-mono">AI IS READING ID CARD...</span></div>
          ) : studentFiles.id_card_url ? (
            <div className="text-emerald-500 flex flex-col items-center"><Check size={24} /><span className="text-[10px] font-bold mt-1">ID VERIFIED BY AI</span>{studentFiles.id_card_details && <span className="text-[9px] text-zinc-500 mt-1">Data Extracted Successfully</span>}</div>
          ) : (
            <div className="text-zinc-500 flex flex-col items-center"><UploadCloud size={24} /><span className="text-[10px] block mt-2 font-mono uppercase tracking-widest">UPLOAD STUDENT ID</span></div>
          )}
        </label>
      </div>
    </section>

  </div>
);
