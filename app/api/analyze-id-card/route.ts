import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from "@google/generative-ai";
import { createClient } from '@/app/utils/supabase/server';
import logger from '@/app/utils/logger';

// Initialize Gemini
const apiKey = process.env.GEMINI_API_KEY;
const genAI = apiKey ? new GoogleGenerativeAI(apiKey) : null;

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { imageUrl } = await req.json();

    if (!imageUrl) {
      return NextResponse.json({ success: false, error: "No URL provided" }, { status: 400 });
    }

    if (!genAI) {
      return NextResponse.json({ success: false, error: "Gemini API Key missing" }, { status: 500 });
    }

    logger.debug("🔍 Analyzing ID Card...");

    // 1. Fetch the image and convert to Base64
    const imageResp = await fetch(imageUrl);
    if (!imageResp.ok) throw new Error("Failed to fetch image from URL");
    
    const arrayBuffer = await imageResp.arrayBuffer();
    const base64Image = Buffer.from(arrayBuffer).toString('base64');
    const mimeType = imageResp.headers.get('content-type') || 'image/jpeg';

    // 2. Configure Model (Gemini 2.5 Flash)
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash-preview-09-2025",
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
      }
    });

    // 3. Ultra-Concise Prompt
    const prompt = `Extract JSON: { "student_name": string, "student_id_number": string, "institution_name": string } from this ID card. Return null for missing fields.`;

    // 4. Generate Content
    const result = await model.generateContent([
      prompt,
      {
        inlineData: {
          data: base64Image,
          mimeType: mimeType
        }
      }
    ]);

    const response = await result.response;
    const text = response.text();

    logger.debug({ text }, "🤖 Gemini Raw JSON:");

    // 5. Parse
    let extractedData;
    try {
      extractedData = JSON.parse(text);
    } catch (e) {
      const cleanText = text.replace(/```json/g, '').replace(/```/g, '').trim();
      extractedData = JSON.parse(cleanText);
    }

    return NextResponse.json({ success: true, data: extractedData });

  } catch (error: any) {
    logger.error({ err: error }, "❌ Extraction Failed:");
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}