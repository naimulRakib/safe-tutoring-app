/**
 * db/schema/reference.ts — cities, areas, area adjacency, subjects.
 *
 * This is what makes the "commute-aware matching" feature (plan §2.1)
 * possible: `area_links.travel_minutes` is a real Dhaka-traffic travel
 * estimate between two areas, not a straight-line distance. Adding a
 * new city later is a data operation (insert rows here), never a code
 * change — see the plan's "Growth path" row.
 */

import { sql } from 'drizzle-orm';
import { integer, text, timestamp, uniqueIndex, check } from 'drizzle-orm/pg-core';
import { appSchema, geography, now } from './_shared';

export const cities = appSchema.table('cities', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn').notNull(),
  slug: text('slug').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
});

export const areas = appSchema.table('areas', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  cityId: integer('city_id').notNull().references(() => cities.id, { onDelete: 'restrict' }),
  slug: text('slug').notNull(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn'),
  // Nullable on purpose: seeded from app/lib/dhaka-areas.ts, which has no
  // coordinates. Filling these in is a Phase 2 geocoding pass, not
  // something to fabricate here.
  centroid: geography('centroid'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
}, (t) => [
  uniqueIndex('areas_city_slug_key').on(t.cityId, t.slug),
]);

/**
 * Directed adjacency: travel_minutes(from, to) need not equal
 * travel_minutes(to, from) in real Dhaka traffic, so both directions are
 * stored explicitly rather than assumed symmetric.
 */
export const areaLinks = appSchema.table('area_links', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  fromAreaId: integer('from_area_id').notNull().references(() => areas.id, { onDelete: 'cascade' }),
  toAreaId: integer('to_area_id').notNull().references(() => areas.id, { onDelete: 'cascade' }),
  travelMinutes: integer('travel_minutes').notNull(),
}, (t) => [
  uniqueIndex('area_links_from_to_key').on(t.fromAreaId, t.toAreaId),
  check('area_links_travel_minutes_check', sql`${t.travelMinutes} > 0`),
  check('area_links_not_self_check', sql`${t.fromAreaId} <> ${t.toAreaId}`),
]);

export const subjects = appSchema.table('subjects', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  slug: text('slug').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
});

export type City = typeof cities.$inferSelect;
export type Area = typeof areas.$inferSelect;
export type AreaLink = typeof areaLinks.$inferSelect;
export type Subject = typeof subjects.$inferSelect;
