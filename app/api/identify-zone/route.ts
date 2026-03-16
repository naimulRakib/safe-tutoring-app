import { NextResponse } from 'next/server';
import Groq from "groq-sdk";
import { createClient } from '@/app/utils/supabase/server';
import logger from '@/app/utils/logger';

// Initialize Groq
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY || '' });

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { lat, lng } = await req.json();

    if (!lat || !lng) return NextResponse.json({ zone: "Unknown Location" }, { status: 400 });

    // =========================================================
    // STEP 1: FREE MAP SEARCH (OpenStreetMap / Nominatim)
    // =========================================================
    const osmUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
    
    const geoRes = await fetch(osmUrl, { 
        headers: { 'User-Agent': 'StudentRadar-Hackathon/1.0' } 
    });
    
    if (!geoRes.ok) {
       const errorText = await geoRes.text();
       logger.error({ errorText }, "OSM Error:");
       return NextResponse.json({ zone: "Map Error" }, { status: 500 });
    }
    
    const geoData = await geoRes.json();
    const address = geoData.address || {};

    // =========================================================
    // STEP 2: AI PROMPTING SYSTEM (Groq / Llama 3)
    // =========================================================
    const systemPrompt = `
      You are a Bangladeshi Location Expert AI.
      
      YOUR TASK:
      Analyze the JSON address data provided and output ONLY the "Main Local Area" name.

      RULES:
      1. Prioritize names like 'suburb', 'neighbourhood', 'city_district', 'quarter', or 'village'.
      2. Examples of target output: "Kandirpar", "Jhawtola", "Azimpur", "Mirpur 10", "GEC Circle".
      3. Do NOT output specific house numbers, roads, or the full district (like "Cumilla District").
      4. If the location is 'Jhawtola', output "Jhawtola".
      5. Output ONLY the name in only english. No extra text.
    `;

    const completion = await groq.chat.completions.create({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `JSON Address: ${JSON.stringify(address)}` }
      ],
      model: "llama-3.3-70b-versatile",
      temperature: 0.1,
      max_tokens: 15,
    });

    const detectedZone = completion.choices[0]?.message?.content?.trim() || "Unknown Area";

    logger.debug(`📍 AI Detected: ${detectedZone} (from ${lat}, ${lng})`);

    return NextResponse.json({ zone: detectedZone });

  } catch (error: any) {
    logger.error({ err: error }, "Zone Detect Error:");
    return NextResponse.json({ zone: "Unknown Area" }, { status: 500 });
  }
}