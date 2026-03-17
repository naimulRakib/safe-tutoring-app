/**
 * app/db/client.ts
 * ----------------
 * Production-grade database client for server-side code (Server Actions, Route Handlers, RSCs).
 *
 * CONNECTION POOL RATIONALE
 * - max: 1 — Vercel spawns a new process per invocation; without this guard
 *   each cold start opens a fresh connection, exhausting free-tier Supabase
 *   connection slots (~60 connections) within minutes at 1000+ DAU
 * - prepare: false — Supavisor transaction-pooling mode does not support
 *   prepared statements; omitting this causes runtime errors
 * - idle_timeout: 20 and max_lifetime: 1800 to prevent stale connections
 *   across warm instances
 * - DATABASE_URL must use port 6543 (Supavisor pooler), not port 5432
 *
 * SQL INJECTION DEFENCE
 * All spatial params (lat, lng, radius_m, subj) are passed exclusively through
 * Drizzle sql template placeholders — never string-interpolated.
 */

import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

// Guard at module initialization — throws on first import if missing
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error(
    'DATABASE_URL is not set. Add it to .env.local with port 6543 (Supavisor pooler).'
  );
}

// Validate that DATABASE_URL uses Supavisor pooler port
if (!DATABASE_URL.includes(':6543/')) {
  throw new Error(
    'DATABASE_URL must use port 6543 (Supavisor pooler), not port 5432. ' +
    'Update your DATABASE_URL in .env.local.'
  );
}

// Create postgres client with production constraints
const client = postgres(DATABASE_URL, {
  max: 1, // Vercel spawns new process per invocation
  prepare: false, // Supavisor transaction-pooling mode does not support prepared statements
  idle_timeout: 20, // Prevent stale connections across warm instances
  max_lifetime: 1800, // 30 minutes max connection lifetime
});

// Create Drizzle database instance
export const db = drizzle(client);

/**
 * Returns the configured Drizzle database instance.
 * Throws immediately if DATABASE_URL is misconfigured so issues surface
 * at startup, not at query time.
 */
export function getDbClient() {
  return db;
}