/**
 * app/db/schema.ts
 * ----------------
 * Drizzle ORM schema definitions for the tutors table with PostGIS integration.
 *
 * SPATIAL TYPE CONSTRAINT
 * The location column uses customType with raw SQL 'geography(Point, 4326)'
 * NOT geometry — geography measures ST_DWithin/ST_Distance in metres, not degrees.
 * A 5000-unit radius on geometry would cover ~5000°, not 5km (silent bug).
 *
 * GIST INDEX CONSTRAINT
 * The .using("gist") index is mandatory for spatial performance. Without it,
 * every ST_DWithin call becomes a full table scan, saturating free-tier CPU
 * at 10,000 rows and 1,000 DAU within minutes.
 */

import { sql } from 'drizzle-orm';
import {
  pgTable,
  pgView,
  uuid,
  text,
  boolean,
  integer,
  jsonb,
  doublePrecision,
  timestamp,
  customType,
  index,
} from 'drizzle-orm/pg-core';

// Custom PostGIS geography type for spatial queries
// geography(Point, 4326) ensures distance calculations are in metres, not degrees
const geography = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'geography(Point, 4326)';
  },
});

// Profiles table (master user records)
export const profiles = pgTable('profiles', {
  id: uuid('id').primaryKey(),
  username: text('username'),
  bio: text('bio'),
  role: text('role'), // 'student' | 'tutor' | 'stranger'
  not_hiring_count: integer('not_hiring_count').default(0),
});

// Tutors table (extends profiles with same id as FK)
export const tutors = pgTable(
  'tutors',
  {
    id: uuid('id').primaryKey(),
    primary_area: text('primary_area'),
    basic_info: jsonb('basic_info').$type<{
      full_name?: string;
      institution?: string;
    }>(),
    teaching_details: jsonb('teaching_details').$type<{
      subject_pref?: string | string[];
      class_pref?: string;
      preferred_area?: string;
      optional_areas?: string[];
      salary_min?: number;
      salary_max?: number;
      days_per_week?: number;
    }>(),
    varsity_infos: jsonb('varsity_infos').$type<{
      university?: string;
      department?: string;
      batch?: string;
    }>(),
    custom_course: jsonb('custom_course').$type<{
      active?: boolean;
      title?: string;
      details?: string;
      price?: number;
      duration?: string;
    }>(),
    verification: jsonb('verification').$type<{
      cv_url?: string;
      id_card_url?: string;
      nid_url?: string;
      is_verified?: boolean;
    }>(),
    varsity_verified: boolean('varsity_verified').default(false),
    // PostGIS geography column for spatial queries
    location: geography('location'),
  },
  (table) => ({
    // GiST index on location column — mandatory for spatial performance
    // The actual GiST index is created via SQL migration for proper PostGIS support
    locationGistIndex: index('idx_tutors_location_gist').on(table.location),
  })
);

// ============================================================
// JOB BOARD TABLES
// ============================================================

/**
 * tuitionJobs — created by students.
 * Drizzle connects via the service role (DATABASE_URL / Supavisor),
 * so RLS is not enforced here.  Every query against this table MUST
 * include an explicit WHERE student_id = <currentUserId> clause to
 * provide application-layer isolation.  RLS on the Supabase side
 * provides defence-in-depth for any Supabase JS client access.
 */
export const tuitionJobs = pgTable('tuition_jobs', {
  id:                uuid('id').primaryKey().defaultRandom(),
  student_id:        uuid('student_id').notNull(),
  subject:           text('subject').notNull(),
  location:          text('location').notNull(),
  hourly_rate:       integer('hourly_rate').notNull(),
  description:       text('description').notNull(),
  // 'open' | 'reviewing' | 'closed' | 'hired'
  status:            text('status').notNull().default('open'),
  application_count: integer('application_count').notNull().default(0),
  hired_tutor_id:    uuid('hired_tutor_id'),
  created_at:        timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  // Spatial columns — populated when the student has a valid geo-cookie.
  // NULL means the job was posted without GPS and won't appear on the tutor radar.
  lat:               doublePrecision('lat'),
  lng:               doublePrecision('lng'),
  location_geo:      geography('location_geo'),
  // Zone-based location fields for radar matching (no GPS required)
  student_area:      text('student_area'),
  preferred_areas:   text('preferred_areas').array(),
  // Enhanced job posting fields
  subjects:          text('subjects').array(),
  budget_min:        integer('budget_min'),
  budget_max:        integer('budget_max'),
  hours_per_class:   doublePrecision('hours_per_class'),
  days_per_week:     integer('days_per_week'),
  location_accuracy: doublePrecision('location_accuracy'),
});

/**
 * jobApplications — submitted by tutors.
 * Same service-role caveat as tuitionJobs: every SELECT must carry
 * an explicit WHERE tutor_id = <currentUserId> clause.
 */
export const jobApplications = pgTable('job_applications', {
  id:                     uuid('id').primaryKey().defaultRandom(),
  job_id:                 uuid('job_id').notNull(),
  tutor_id:               uuid('tutor_id').notNull(),
  message:                text('message').notNull(),
  status:                 text('status').notNull().default('pending'),
  bridge_application_id:  uuid('bridge_application_id'),
  created_at:             timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * tuitionJobsPublic — Postgres VIEW (defined in job_board_rls.sql).
 * Exposes only safe fields (no student_id / PII) and only rows
 * where status = 'open'.  Tutors query this view exclusively;
 * no tutor-facing query may reference tuitionJobs directly.
 */
export const tuitionJobsPublic = pgView('tuition_jobs_public', {
  id:          uuid('id').notNull(),
  subject:     text('subject').notNull(),
  location:    text('location').notNull(),
  hourly_rate: integer('hourly_rate').notNull(),
  description: text('description').notNull(),
  created_at:  timestamp('created_at', { withTimezone: true }).notNull(),
}).existing();

// ---- Job board TypeScript types ------------------------------------------------

export type TuitionJob = typeof tuitionJobs.$inferSelect;
export type NewTuitionJob = typeof tuitionJobs.$inferInsert;
export type JobApplication = typeof jobApplications.$inferSelect;
export type NewJobApplication = typeof jobApplications.$inferInsert;

/** Safe shape returned from tuition_jobs_public VIEW — no PII. */
export type PublicJob = {
  id:                string;
  subject:           string;
  location:          string;
  hourly_rate:       number;
  description:       string;
  created_at:        Date;
  application_count: number;
  subjects?:         string[] | null;
  budget_min?:       number | null;
  budget_max?:       number | null;
  student_area?:     string | null;
  status?:           string;
};

/** Application row enriched with safe tutor display fields. */
export type ApplicationWithTutor = {
  id:                    string;
  message:               string;
  created_at:            Date;
  display_name:          string | null;
  subject_specialization: string | null;
  status:                string;
  tutor_id:              string;
  bridge_application_id: string | null;
};

// ---- Existing NearbyTutor types ------------------------------------------------

// Type definitions for query results
export type NearbyTutor = {
  id: string;
  primary_area: string | null;
  username: string | null;
  bio: string | null;
  basic_info: {
    full_name?: string;
    institution?: string;
  } | null;
  teaching_details: {
    subject_pref?: string | string[];
    class_pref?: string;
    preferred_area?: string;
    optional_areas?: string[];
    salary_min?: number;
    salary_max?: number;
    days_per_week?: number;
  } | null;
  varsity_infos: {
    university?: string;
    department?: string;
    batch?: string;
  } | null;
  custom_course: {
    active?: boolean;
    title?: string;
    details?: string;
    price?: number;
    duration?: string;
  } | null;
  verification: {
    cv_url?: string;
    id_card_url?: string;
    nid_url?: string;
    is_verified?: boolean;
  } | null;
  varsity_verified: boolean;
  tutor_lat: number;
  tutor_lng: number;
  distance_metres: number;
};

export type NearbyTutorsParams = {
  lat: number;
  lng: number;
  radiusMeters: number;
  subject: string;
};

// ---- NearbyJob types (returned by search_jobs_nearby()) ------------------------

/** Job posting row returned by the search_jobs_nearby() PostGIS function. */
export type NearbyJob = {
  id:              string;
  subject:         string;
  location:        string;
  hourly_rate:     number;
  description:     string;
  status:          string;
  created_at:      Date;
  job_lat:         number;
  job_lng:         number;
  distance_metres: number;
  student_area:    string | null;
  preferred_areas: string[] | null;
};

export type NearbyJobsParams = {
  lat: number;
  lng: number;
  radiusMeters: number;
  subject: string;
};

// ---- NearbyStudent types (returned by get_students_for_tutor_zone()) -----------

/**
 * Public-safe student record returned by the SECURITY DEFINER RPC.
 * Columns mirror exactly what 005_student_zone_radar.sql returns.
 * Personal data (last name, phone, NID, GPS) is excluded at the SQL layer.
 */
export type NearbyStudent = {
  id: string;
  display_name: string; // first name only
  grade_level: string | null;
  subjects_needed: string[];
  preferred_areas: string[];
  budget_min: number | null;
  budget_max: number | null;
  primary_area: string | null; // zone name for ZONE_CENTROIDS lookup
  match_type: 'PRIMARY' | 'OPTIONAL';
  match_rank: number;
  // Full-precision coordinates for accurate map positioning
  lat?: number | null;
  lng?: number | null;
  match_score?: number;
  basic_info?: any;
  tuition_details?: any;
  username?: string;
  bio?: string;
  is_student?: boolean;
};

export type NearbyStudentsParams = {
  tutorId: string;
};