'use server';

import { z } from 'zod';
import { sql } from 'drizzle-orm';
import { createClient } from '@/app/utils/supabase/server';
import { getDbClient } from '@/app/db/client';
import { tuitionJobs } from '@/app/db/schema';
import { revalidateTag } from 'next/cache';
import { DHAKA_AREAS } from '@/app/lib/dhaka-areas';
import { SUBJECT_LIST } from '@/app/component/profile/constants';

const PostJobSchema = z.object({
  subjects:         z
    .array(z.string().refine(val => SUBJECT_LIST.includes(val), 'Invalid subject'))
    .min(1, 'Select at least one subject')
    .max(5, 'Maximum 5 subjects allowed'),
  student_area:     z.string().refine(area => DHAKA_AREAS.includes(area as any), {
    message: 'Please select a valid area',
  }),
  preferred_areas:  z
    .array(z.string().refine(area => DHAKA_AREAS.includes(area as any), 'Invalid area'))
    .min(1, 'Select at least 1 preferred zone')
    .max(10, 'Maximum 10 zones allowed'),
  budget_min:       z.coerce
    .number()
    .int()
    .min(100, 'Minimum budget is ৳100/hour')
    .max(5000, 'Maximum budget is ৳5000/hour'),
  budget_max:       z.coerce
    .number()
    .int()
    .min(100, 'Minimum budget is ৳100/hour')
    .max(10000, 'Maximum budget is ৳10000/hour'),
  hours_per_class:  z.coerce
    .number()
    .min(0.5, 'Minimum 30 minutes per class')
    .max(5, 'Maximum 5 hours per class'),
  days_per_week:    z.coerce
    .number()
    .int()
    .min(1, 'At least 1 day per week')
    .max(7, 'Maximum 7 days per week'),
  description:      z.string()
    .min(20, 'Description must be at least 20 characters')
    .max(500, 'Description must be under 500 characters'),
  // Optional location fields
  lat:              z.number().optional(),
  lng:              z.number().optional(),
  location_accuracy: z.number().optional(),
}).refine((data) => data.budget_max >= data.budget_min, {
  message: 'Maximum budget must be greater than or equal to minimum budget',
  path: ['budget_max'],
}).refine((data) => !data.preferred_areas.includes(data.student_area), {
  message: 'Your primary area cannot be in preferred areas list',
  path: ['preferred_areas'],
});

export type PostJobInput = z.infer<typeof PostJobSchema>;

export async function postJobAction(input: PostJobInput): Promise<{ jobId: string }> {
  // ── auth check ────────────────────────────────────────────────────────────
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) throw new Error('Unauthenticated');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if ((profile?.role as string | undefined) !== 'student') {
    throw new Error('Forbidden: only students can post jobs');
  }

  // ── input validation ──────────────────────────────────────────────────────
  const parsed = PostJobSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues.map(i => i.message).join('; '));
  }

  const data = parsed.data;

  // ── prepare location data ─────────────────────────────────────────────────
  let locationGeo: any = null;
  let lat: number | null = null;
  let lng: number | null = null;
  let locationAccuracy: number | null = null;

  if (data.lat && data.lng) {
    lat = data.lat;
    lng = data.lng;
    locationAccuracy = data.location_accuracy || null;
    // Build the PostGIS geography point from the coordinates
    locationGeo = sql`ST_SetSRID(ST_MakePoint(${lng}::float8, ${lat}::float8), 4326)::geography`;
  }

  // ── legacy fields for backwards compatibility ────────────────────────────
  const primarySubject = data.subjects[0];
  const legacyLocation = data.student_area;
  const avgBudget = Math.round((data.budget_min + data.budget_max) / 2);

  // ── insert ────────────────────────────────────────────────────────────────
  const db = getDbClient();

  try {
    const [job] = await db
      .insert(tuitionJobs)
      .values({
        student_id:       user.id,
        // Enhanced fields
        subjects:         data.subjects,
        student_area:     data.student_area,
        preferred_areas:  data.preferred_areas,
        budget_min:       data.budget_min,
        budget_max:       data.budget_max,
        hours_per_class:  data.hours_per_class,
        days_per_week:    data.days_per_week,
        description:      data.description,
        // Location fields
        lat:              lat,
        lng:              lng,
        location_geo:     locationGeo,
        location_accuracy: locationAccuracy,
        // Legacy fields for backwards compatibility
        subject:          primarySubject,
        location:         legacyLocation,
        hourly_rate:      avgBudget,
      })
      .returning({ id: tuitionJobs.id });

    // Revalidate relevant caches
    // revalidateTag('job-feed');

    return { jobId: job.id };
  } catch (error: any) {
    console.error('PostJobAction error:', error);
    throw new Error(
      error.code === '23514'
        ? 'Invalid data provided. Please check your inputs.'
        : 'Failed to create job posting. Please try again.'
    );
  }
}