'use client';

import { useEffect, useState } from 'react';
import { Phone, Siren } from 'lucide-react';
import { fetchAlertTrail, fetchSosFeed, resolveSosByAdmin } from '@/lib/portal/actions';
import type { SosAlert } from '@/lib/portal/queries';
import { classTime } from '@/lib/portal/time';
import { Card, btnDanger, inputCls } from './ui';
import SosMapLoader from './map/SosMapLoader';

const POLL_MS = 5000;

/** Admin: live SOS alerts. Refreshes every few seconds; the map shows the last position of each and the path of the one you pick. */
export default function SosPanel({ initial }: { initial: SosAlert[] }) {
  const [feed, setFeed] = useState(initial);
  const [selected, setSelected] = useState<string | null>(null);
  const [trail, setTrail] = useState<Array<[number, number]>>([]);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const id = setInterval(async () => {
      setNow(Date.now());
      const res = await fetchSosFeed();
      if ('error' in res) setError(res.error); else { setError(null); setFeed(res.feed); }
    }, POLL_MS);
    const first = setTimeout(() => setNow(Date.now()), 0); // so "x s ago" shows straight away
    return () => { clearInterval(id); clearTimeout(first); };
  }, []);

  // The path of the selected alert (refreshed with the feed).
  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    fetchAlertTrail(selected).then((r) => { if (!cancelled && 'trail' in r) setTrail(r.trail.map((p) => [p.lat, p.lng])); });
    return () => { cancelled = true; };
  }, [selected, feed]);

  const active = feed.filter((a) => a.status === 'active');
  const ago = (iso: string | null) => {
    if (!iso || !now) return '—';
    const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
    return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
  };

  return (
    <div className="space-y-4" data-testid="sos-panel">
      <h2 className="text-lg font-bold flex items-center gap-2">
        <Siren size={18} className={active.length ? 'text-red-400 animate-pulse' : 'text-zinc-500'} /> SOS alerts
        <span className={`text-sm font-semibold rounded-full px-2.5 py-0.5 ${active.length ? 'bg-red-500/20 text-red-300' : 'bg-zinc-800 text-zinc-400'}`} data-testid="sos-active-count">{active.length} active</span>
      </h2>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}

      {feed.length === 0 ? (
        <Card><p className="text-sm text-zinc-400">No alerts. This page updates by itself every few seconds.</p></Card>
      ) : (
        <>
          <SosMapLoader alerts={feed} selectedId={selected} trail={trail} onSelect={setSelected} />
          <div className="space-y-3">
            {feed.map((a) => (
              <Card key={a.alertId} className={a.status === 'active' ? 'border-red-500/50' : 'opacity-70'} data-testid="sos-alert">
                <button type="button" onClick={() => setSelected(a.alertId)} className="w-full text-left">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-lg">{a.userName} <span className="text-xs text-zinc-400 font-normal">({a.userRole})</span></p>
                      <p className="text-xs text-zinc-400">
                        Started {classTime(a.startedAt)} · last position {ago(a.lastPingAt)} · {a.pingCount} update{a.pingCount === 1 ? '' : 's'}
                        {a.sessionId ? ' · during a class' : ''}
                      </p>
                    </div>
                    <span className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${a.status === 'active' ? 'bg-red-500/15 text-red-300 border-red-500/40' : 'bg-zinc-700/30 text-zinc-400 border-zinc-600/40'}`}>
                      {a.status === 'active' ? 'Active' : 'Closed'}
                    </span>
                  </div>
                </button>
                <div className="flex flex-wrap gap-x-6 gap-y-1 mt-3 text-sm">
                  {a.userPhone && <a href={`tel:${a.userPhone}`} className="flex items-center gap-1.5 text-emerald-300"><Phone size={14} /> {a.userPhone}</a>}
                  {a.emergencyPhone
                    ? <a href={`tel:${a.emergencyPhone}`} className="flex items-center gap-1.5 text-amber-300"><Phone size={14} /> {a.emergencyName}: {a.emergencyPhone}</a>
                    : <span className="text-zinc-500">No emergency contact saved</span>}
                </div>
                {a.status === 'active' ? (
                  <form action={resolveSosByAdmin} className="mt-3 flex flex-wrap gap-2">
                    <input type="hidden" name="alertId" value={a.alertId} />
                    <input name="note" maxLength={500} placeholder="What happened? (e.g. called, she is fine)" aria-label="Note" className={`${inputCls} flex-1 min-w-48`} />
                    <button className={btnDanger}>Close alert</button>
                  </form>
                ) : (
                  a.note && <p className="mt-2 text-xs text-zinc-500">Note: {a.note}</p>
                )}
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
