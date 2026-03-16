'use client';

import React from 'react';

interface ScoreBreakdown {
  gender: number;
  subject: number;
  class: number;
  budget: number;
  distance: number;
}

interface SmartScoreBadgeProps {
  breakdown: ScoreBreakdown;
  composite: number;
  compact?: boolean;
}

const MAX: Record<keyof ScoreBreakdown, number> = {
  gender: 15,
  subject: 35,
  class: 25,
  budget: 15,
  distance: 10,
};

const LABELS: Record<keyof ScoreBreakdown, string> = {
  gender: 'G',
  subject: 'S',
  class: 'C',
  budget: 'B',
  distance: 'D',
};

const TOOLTIPS: Record<keyof ScoreBreakdown, string> = {
  gender: 'Gender match',
  subject: 'Subject match',
  class: 'Class match',
  budget: 'Budget match',
  distance: 'Distance',
};

function chipColor(score: number, max: number): string {
  const pct = score / max;
  if (pct >= 0.75) return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40';
  if (pct >= 0.4) return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/40';
  return 'bg-red-500/20 text-red-400 border-red-500/40';
}

function scoreColor(composite: number): string {
  if (composite >= 75) return 'text-emerald-400';
  if (composite >= 50) return 'text-yellow-400';
  return 'text-red-400';
}

export default function SmartScoreBadge({ breakdown, composite, compact = false }: SmartScoreBadgeProps) {
  const dims = Object.keys(breakdown) as (keyof ScoreBreakdown)[];

  return (
    <div className={`flex items-center gap-2 ${compact ? '' : 'mt-2'}`}>
      {/* Composite score */}
      <span className={`text-xs font-black tabular-nums ${scoreColor(composite)}`}>
        {composite}
        <span className="text-[9px] font-normal text-zinc-600">/100</span>
      </span>

      {/* Dimension chips */}
      <div className="flex items-center gap-1">
        {dims.map((key) => (
          <div
            key={key}
            title={`${TOOLTIPS[key]}: ${breakdown[key]}/${MAX[key]}`}
            className={`w-5 h-5 rounded text-[9px] font-black flex items-center justify-center border ${chipColor(breakdown[key], MAX[key])}`}
          >
            {LABELS[key]}
          </div>
        ))}
      </div>
    </div>
  );
}
