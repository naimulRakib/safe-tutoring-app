import { createClient } from '@/app/utils/supabase/server';
import { NextResponse } from 'next/server';
import Groq from 'groq-sdk';

// Initialize Groq
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY || '' });

// Define interfaces for better type safety
interface TeachingDetails {
  optional_areas?: string[];
}

interface VarsityInfos {
  university?: string;
  department?: string;
}

interface BasicInfo {
  full_name?: string;
}

interface Tutor {
  id: string;
  primary_area: string;
  teaching_details: TeachingDetails | null;
  subjects: string[] | null;
  varsity_verified: boolean;
  varsity_infos: VarsityInfos | null;
  basic_info: BasicInfo | null;
}

interface Profile {
  id: string;
  username: string;
  bio: string | null;
}

// Safe JSON parsing function
function safeParse<T>(jsonString: string | null | undefined): T | null {
  if (!jsonString) return null;
  try {
    return JSON.parse(jsonString) as T;
  } catch (e) {
    return null;
  }
}


export async function POST(req: Request) {
import logger from '@/app/utils/logger';

  logger.debug('1. Init API Route (Groq Version + SSR)');

  try {
    // --- 1. INITIALIZE SUPABASE (SSR Pattern) ---
    const supabase = await createClient();

    // --- 2. PARSE REQUEST ---
    let body;
    try {
      body = await req.json();
    } catch {
      body = {};
    }
    const { userQuery } = body;
    logger.debug(`2. Parsed Query: "${userQuery}"`);

    // --- 3. AUTHENTICATION ---
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ matches: [], message: 'Login required.' }, { status: 401 });
    }

    // --- 4. FETCH STUDENT PREFS ---
    let primaryZone = '';

    // Check Profile (Master Record)
    const { data: profData } = await supabase.from('profiles').select('primary_area').eq('id', user.id).maybeSingle();
    if (profData) primaryZone = (profData as any).primary_area || '';

    if (!primaryZone) {
      return NextResponse.json({ matches: [], message: '⚠️ Set Primary Area in Profile first!', debug: debugLogs });
    }

    const studentZones = [primaryZone.toLowerCase()];
    logger.debug(`4. Target Zone: ${primaryZone}`);

    // --- 5. FETCH TUTORS (Optimized) ---
    const selectQuery = `
      id, 
      primary_area, 
      teaching_details, 
      subjects, 
      varsity_verified, 
      varsity_infos,
      basic_info
    `;

    const [{ data: primaryTutors, error: primaryError }, { data: secondaryTutors, error: secondaryError }] = await Promise.all([
      supabase.from('tutors').select(selectQuery).ilike('primary_area', `%${primaryZone}%`),
      supabase.from('tutors').select(selectQuery).filter('teaching_details', 'cs', `{"optional_areas": ["${primaryZone}"]}`),
    ]);

    if (primaryError) throw new Error(`Primary tutor search failed: ${primaryError.message}`);
    if (secondaryError) throw new Error(`Secondary tutor search failed: ${secondaryError.message}`);

    const allTutors = [...(primaryTutors || []), ...(secondaryTutors || [])];
    const uniqueTutorIds = [...new Set(allTutors.map((t) => t.id))];
    const nearbyTutors = uniqueTutorIds.map((id) => allTutors.find((t) => t.id === id)!);

    logger.debug(`6. Tutors found in/near ${primaryZone}: ${nearbyTutors.length}`);

    if (nearbyTutors.length === 0) {
      return NextResponse.json({
        matches: [],
        message: `No tutors found in ${primaryZone}.`,
        debug: debugLogs,
      });
    }

    // --- 7. HYDRATE CANDIDATES ---
    const tutorIds = nearbyTutors.map((t: any) => t.id);

    // Fetch Profile Context
    const { data: profiles } = await supabase.from('profiles').select('id, username, bio').in('id', tutorIds);

    const candidates = nearbyTutors.map((t: Tutor) => {
      const p = (profiles as Profile[])?.find((x) => x.id === t.id) || { username: 'Tutor', bio: '' };

      const isMainMatch = t.primary_area.toLowerCase() === primaryZone.toLowerCase();

      // University Info Parser
      let varsityText = 'Unverified';
      if (t.varsity_verified) {
        const vInfo = typeof t.varsity_infos === 'string' ? safeParse<VarsityInfos>(t.varsity_infos) : t.varsity_infos;
        varsityText = `${vInfo?.university || 'Uni'} - ${vInfo?.department || ''}`;
      }

      // Name Parser
      const basic = typeof t.basic_info === 'string' ? safeParse<BasicInfo>(t.basic_info) : t.basic_info;
      const realName = basic?.full_name || p.username || 'Tutor';

      return {
        id: t.id,
        name: realName,
        location: t.primary_area,
        match_type: isMainMatch ? '🌟 Primary Match' : '📍 Nearby Match',
        subjects: t.subjects,
        verified: t.varsity_verified,
        bio: p.bio || `Teaches ${t.subjects?.join(', ')}`,
        context: `${varsityText}. Located in ${t.primary_area}.`,
      };
    });

    // --- 8. AI RANKING (GROQ) ---
    const prompt = `
      You are an expert tutor matching system.
      
      USER QUERY: "${userQuery || 'General recommendation'}"
      STUDENT AREA: "${primaryZone}"
      
      CANDIDATES:
      ${JSON.stringify(
        candidates.map((c) => ({
          id: c.id,
          name: c.name,
          sub: c.subjects,
          info: c.context,
        }))
      )}

      TASK:
      1. Rank candidates based on relevance to the USER QUERY.
      2. If query is empty, prioritize verified tutors.
      3. Return a valid JSON Object with a "rankings" array.
      
      FORMAT:
      {
        "rankings": [
          { "id": "uuid", "match_score": 95, "reason": "Teaches Math which user asked for" },
          { "id": "uuid", "match_score": 60, "reason": "Good backup option" }
        ]
      }

      IMPORTANT: Return ONLY JSON. No markdown.
    `;

    logger.debug('8. Asking Groq...');

    let rankings = [];
    try {
      const completion = await groq.chat.completions.create({
        messages: [
          { role: 'system', content: 'You are a JSON-only API.' },
          { role: 'user', content: prompt },
        ],
        model: 'llama-3.3-70b-versatile',
        temperature: 0.1,
        response_format: { type: 'json_object' },
      });

      const aiContent = completion.choices[0].message.content || '{}';
      const parsed = JSON.parse(aiContent);

      if (Array.isArray(parsed)) rankings = parsed;
      else if (parsed.rankings) rankings = parsed.rankings;
      else rankings = [];
    } catch (e: any) {
      logger.debug(`AI Failed: ${e.message}`);
      rankings = candidates.map((c: any) => ({ id: c.id, match_score: 50, reason: 'AI Service Busy' }));
    }

    // --- 9. SAFE MERGE & SORT ---
    const finalResults = rankings
      .map((rank: any) => {
        const original = candidates.find((c: any) => c.id === rank.id);
        if (!original) return null;
        return { ...original, ...rank };
      })
      .filter(Boolean);

    finalResults.sort((a: any, b: any) => (b.match_score || 0) - (a.match_score || 0));

    logger.debug(`9. Success. Returning ${finalResults.length} matches.`);

    return NextResponse.json({
      matches: finalResults,
      search_area: primaryZone,
    });
  } catch (error: any) {
    logger.error({ err: error }, 'API Crash');
    return NextResponse.json(
      {
        matches: [],
        error: error.message,
      },
      { status: 500 }
    );
  }
}