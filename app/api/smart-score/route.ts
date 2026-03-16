import { createClient } from '@/app/utils/supabase/server';
import { NextResponse } from 'next/server';
import { ACADEMIC_CLASSES } from '@/app/component/profile/constants';
import logger from '@/app/utils/logger';

// --- SCORING HELPERS ---

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Gender (max 15 pts)
function scoreGender(tutorGender: string | null, studentPref: string): number {
  if (!studentPref || studentPref === 'Any') return 15; // no preference = neutral full
  const tGender = (tutorGender || '').toLowerCase();
  if (!tGender || tGender === 'not_specified' || tGender === 'prefer not to say') return 5;
  return tGender === studentPref.toLowerCase() ? 15 : 0;
}

// Subject overlap (max 35 pts)
function scoreSubjects(tutorSubjectPref: string | null, studentSubjects: string[]): number {
  if (!studentSubjects || studentSubjects.length === 0) return 18; // neutral
  if (!tutorSubjectPref) return 0;
  const tutorSubs = tutorSubjectPref.split(',').map((s) => s.trim().toLowerCase());
  const overlap = studentSubjects.filter((s) => tutorSubs.includes(s.toLowerCase())).length;
  return Math.round((overlap / studentSubjects.length) * 35);
}

// Class level (max 25 pts)
function scoreClass(tutorClassPref: string | null, studentClass: string): number {
  if (!studentClass || !tutorClassPref) return 12; // neutral
  if (tutorClassPref === 'All Classes') return 25;
  if (tutorClassPref === studentClass) return 25;
  const studentIdx = ACADEMIC_CLASSES.indexOf(studentClass);
  const tutorIdx = ACADEMIC_CLASSES.indexOf(tutorClassPref);
  if (studentIdx === -1 || tutorIdx === -1) return 0;
  const diff = Math.abs(studentIdx - tutorIdx);
  if (diff === 1) return 12; // adjacent class
  return 0;
}

// Budget match (max 15 pts)
function scoreBudget(
  tutorSalaryMin: number,
  tutorSalaryMax: number,
  studentBudgetMin: number,
  studentBudgetMax: number
): number {
  if (!studentBudgetMin && !studentBudgetMax) return 8; // student has no budget set
  if (!tutorSalaryMin) return 8; // tutor has no salary set
  const sMax = studentBudgetMax || studentBudgetMin * 1.5;
  const tMax = tutorSalaryMax || tutorSalaryMin * 1.3;

  // Tutor is cheaper than student min → great deal for student
  if (tMax < studentBudgetMin) return 10;
  // Tutor salary_min within student budget range → perfect match
  if (tutorSalaryMin <= sMax) return 15;
  // Tutor slightly over budget (within 20%) → still negotiable
  if (tutorSalaryMin <= sMax * 1.2) return 7;
  return 0;
}

// Distance (max 10 pts)
function scoreDistance(distKm: number | null): number {
  if (distKm === null) return 5; // unknown = neutral
  if (distKm <= 2) return 10;
  if (distKm <= 5) return 7;
  if (distKm <= 10) return 4;
  if (distKm <= 20) return 1;
  return 0;
}

// --- ROUTE ---

export async function POST(req: Request) {
  logger.debug('smart-score: init');

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { genderOverride?: string; studentLat?: number; studentLng?: number } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const { genderOverride, studentLat, studentLng } = body;

  // Fetch student preferences
  const [{ data: profile }, { data: student }] = await Promise.all([
    supabase.from('profiles').select('primary_area').eq('id', user.id).maybeSingle(),
    supabase
      .from('students')
      .select('basic_info, tuition_details, tutor_priority')
      .eq('id', user.id)
      .maybeSingle(),
  ]);

  if (!profile?.primary_area) {
    return NextResponse.json({ error: 'Set your primary area in profile first.' }, { status: 400 });
  }

  const primaryZone = profile.primary_area;

  // Extract student prefs
  const tuitionDetails = (student?.tuition_details as any) || {};
  const basicInfo = (student?.basic_info as any) || {};
  const tutorPriority = (student?.tutor_priority as any) || {};

  const studentSubjects: string[] = Array.isArray(tuitionDetails.subjects)
    ? tuitionDetails.subjects
    : [];
  const studentClass: string = basicInfo.class_level || '';
  const studentBudgetMin: number = parseInt(tuitionDetails.salary_min) || 0;
  const studentBudgetMax: number = parseInt(tuitionDetails.salary_max) || 0;

  // Gender pref: override from toggle, else saved preference, else 'Any'
  const genderPref =
    genderOverride === 'Both'
      ? 'Any'
      : genderOverride || tutorPriority.tutor_gender || 'Any';

  logger.debug({
    zone: primaryZone,
    subjects: studentSubjects,
    class: studentClass,
    genderPref,
  }, 'smart-score: student prefs');

  // Fetch zone tutors (same zone query pattern as /api/search)
  const selectFields = `
    id, gender, primary_area, latitude, longitude,
    basic_info, teaching_details, varsity_verified, varsity_infos
  `;

  const [{ data: primaryTutors, error: err1 }, { data: secondaryTutors, error: err2 }] =
    await Promise.all([
      supabase.from('tutors').select(selectFields).ilike('primary_area', `%${primaryZone}%`),
      supabase
        .from('tutors')
        .select(selectFields)
        .filter('teaching_details', 'cs', `{"optional_areas": ["${primaryZone}"]}`),
    ]);

  if (err1) {
    logger.error({ err: err1 }, 'smart-score: primary tutors fetch failed');
    return NextResponse.json({ error: err1.message }, { status: 500 });
  }
  if (err2) {
    logger.error({ err: err2 }, 'smart-score: secondary tutors fetch failed');
  }

  const allTutors = [...(primaryTutors || []), ...(secondaryTutors || [])];
  const uniqueIds = [...new Set(allTutors.map((t) => t.id))];
  const tutors = uniqueIds.map((id) => allTutors.find((t) => t.id === id)!);

  logger.debug(`smart-score: scoring ${tutors.length} tutors in ${primaryZone}`);

  if (tutors.length === 0) {
    return NextResponse.json({ results: [], student_area: primaryZone });
  }

  // Score each tutor
  const results = tutors.map((tutor) => {
    const td = (tutor.teaching_details as any) || {};
    const bi = (tutor.basic_info as any) || {};

    const distKm =
      studentLat && studentLng && tutor.latitude && tutor.longitude
        ? haversineKm(studentLat, studentLng, tutor.latitude, tutor.longitude)
        : null;

    const breakdown = {
      gender: scoreGender(tutor.gender, genderPref),
      subject: scoreSubjects(td.subject_pref || null, studentSubjects),
      class: scoreClass(td.class_pref || null, studentClass),
      budget: scoreBudget(
        parseInt(td.salary_min) || 0,
        parseInt(td.salary_max) || 0,
        studentBudgetMin,
        studentBudgetMax
      ),
      distance: scoreDistance(distKm),
    };

    const composite = Object.values(breakdown).reduce((sum, v) => sum + v, 0);

    return {
      id: tutor.id,
      name: bi.full_name || 'Tutor',
      gender: tutor.gender,
      primary_area: tutor.primary_area,
      latitude: tutor.latitude,
      longitude: tutor.longitude,
      basic_info: bi,
      teaching_details: td,
      varsity_verified: tutor.varsity_verified,
      varsity_infos: tutor.varsity_infos,
      distance_km: distKm !== null ? parseFloat(distKm.toFixed(1)) : null,
      composite_score: composite,
      score_breakdown: breakdown,
    };
  });

  results.sort((a, b) => b.composite_score - a.composite_score);

  logger.debug(`smart-score: returning ${results.length} results, top score: ${results[0]?.composite_score}`);

  return NextResponse.json({ results, student_area: primaryZone });
}
