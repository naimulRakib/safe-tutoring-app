/** Small, server-safe building blocks shared by the student and tutor portals. */
import Link from 'next/link';
import type { HTMLAttributes, ReactNode } from 'react';
import { STATUS_LABEL } from '@/lib/portal/labels';

export const inputCls =
  'w-full bg-black/40 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white placeholder:text-zinc-600 ' +
  'focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/30 outline-none transition';
export const btnPrimary =
  'inline-flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-black font-bold ' +
  'px-5 py-3 rounded-xl text-sm transition active:scale-[0.98] disabled:opacity-50';
export const btnGhost =
  'inline-flex items-center justify-center gap-2 border border-zinc-700 hover:border-zinc-500 text-zinc-200 ' +
  'font-semibold px-4 py-2.5 rounded-xl text-sm transition disabled:opacity-50';
export const btnDanger =
  'inline-flex items-center justify-center gap-2 border border-red-500/40 hover:bg-red-500/10 text-red-300 ' +
  'font-semibold px-4 py-2.5 rounded-xl text-sm transition disabled:opacity-50';

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-black tracking-tight">{title}</h1>
        {subtitle && <p className="text-zinc-400 text-sm mt-1 max-w-xl">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className = '', ...rest }: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={`bg-zinc-900/50 border border-zinc-800 rounded-2xl p-5 ${className}`}>{children}</div>;
}

const BADGE_TONES: Record<string, string> = {
  open: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  accepted: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  closed: 'bg-zinc-700/30 text-zinc-300 border-zinc-600/40',
  rejected: 'bg-zinc-700/30 text-zinc-400 border-zinc-600/40',
  withdrawn: 'bg-zinc-700/30 text-zinc-400 border-zinc-600/40',
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${BADGE_TONES[status] ?? BADGE_TONES.closed}`}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function Pill({ children }: { children: ReactNode }) {
  return <span className="text-xs bg-zinc-800 text-zinc-300 px-2.5 py-1 rounded-full">{children}</span>;
}

export function Notice({ error, saved }: { error?: string | string[]; saved?: string | string[] }) {
  const err = Array.isArray(error) ? error[0] : error;
  if (err) {
    return (
      <div role="alert" className="mb-6 bg-red-500/10 border border-red-500/30 text-red-300 text-sm rounded-xl px-4 py-3">
        {err}
      </div>
    );
  }
  if (saved) {
    return (
      <div role="status" className="mb-6 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm rounded-xl px-4 py-3">
        Saved.
      </div>
    );
  }
  return null;
}

export function EmptyState({ title, body, href, cta }: { title: string; body: string; href?: string; cta?: string }) {
  return (
    <div className="text-center border border-dashed border-zinc-800 rounded-2xl py-14 px-6">
      <p className="font-bold text-lg">{title}</p>
      <p className="text-zinc-400 text-sm mt-1 mb-5 max-w-md mx-auto">{body}</p>
      {href && cta && <Link href={href} className={btnPrimary}>{cta}</Link>}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-xs text-zinc-500 mt-1.5">{hint}</span>}
    </label>
  );
}

export function Stars({ rating, count }: { rating: number | null; count: number }) {
  if (!count || rating == null) return <span className="text-xs text-zinc-500">No reviews yet</span>;
  return (
    <span className="text-xs text-amber-300 font-semibold">
      ★ {rating.toFixed(1)} <span className="text-zinc-500 font-normal">({count})</span>
    </span>
  );
}

export function timeAgo(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days} d ago` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
