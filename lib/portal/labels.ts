/**
 * Display labels for the database enums. The VALUES come from the database
 * (db/sql/01_schema.sql); this file only decides how they read on screen.
 * Lists are derived from the schema mirror so a new enum value cannot be
 * forgotten here without a type error.
 */
import { classLevel, curriculum, gender } from '@/db/schema';

type Level = (typeof classLevel.enumValues)[number];
type Curr = (typeof curriculum.enumValues)[number];
type Gender = (typeof gender.enumValues)[number];

export const CLASS_LEVEL_LABEL: Record<Level, string> = {
  primary: 'Primary (1–5)',
  jsc: 'JSC (6–8)',
  ssc: 'SSC (9–10)',
  hsc: 'HSC (11–12)',
  o_level: 'O Level',
  a_level: 'A Level',
  admission: 'University admission',
  university: 'University',
};

export const CURRICULUM_LABEL: Record<Curr, string> = {
  bangla_medium: 'Bangla medium',
  english_version: 'English version',
  english_medium: 'English medium',
  madrasah: 'Madrasah',
};

export const GENDER_LABEL: Record<Gender, string> = { male: 'Male', female: 'Female' };

export const CLASS_LEVELS = classLevel.enumValues;
export const CURRICULUMS = curriculum.enumValues;
export const GENDERS = gender.enumValues;

export const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  closed: 'Closed',
  pending: 'Waiting',
  accepted: 'Accepted',
  rejected: 'Not selected',
  withdrawn: 'Withdrawn',
};

export function taka(n: number | null | undefined): string {
  return n == null ? '—' : `৳${n.toLocaleString('en-US')}`;
}

export function budget(min: number | null, max: number | null): string {
  if (min == null && max == null) return 'Negotiable';
  if (min != null && max != null) return min === max ? taka(min) : `${taka(min)} – ${taka(max)}`;
  return min != null ? `from ${taka(min)}` : `up to ${taka(max)}`;
}
