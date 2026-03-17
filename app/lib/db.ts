/**
 * app/lib/db.ts
 *
 * Type definitions for spatial queries using Drizzle ORM with PostGIS.
 *
 * Architecture note: This project now uses Drizzle ORM with postgres-js driver
 * for production-grade connection pooling (max:1, prepare:false) that survives
 * 1000+ DAU on Supabase free tier. The connection config prevents exhaustion
 * of Supabase's ~60 connection limit on Vercel serverless cold starts.
 */

// Re-export types from schema for consistency
export type {
  NearbyTutor,
  NearbyTutorsParams
} from '@/app/db/schema';

// Legacy type alias for backwards compatibility
export type { NearbyTutor as TutorSearchResult } from '@/app/db/schema';