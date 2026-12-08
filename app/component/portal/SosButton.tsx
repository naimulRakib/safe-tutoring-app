'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Siren } from 'lucide-react';
import { pingSos, startSos, stopSos } from '@/lib/portal/actions';

const PING_EVERY_MS = 5000;

/**
 * The SOS button, on every signed-in page.
 *
 * Pressing it (after a confirmation) raises an alert that ScholarGrid admins see
 * live. While it is active this page sends the phone's position every few
 * seconds; the alert survives moving between pages (the server tells us it is
 * still active). It is NOT a replacement for calling 999, and says so.
 */
export default function SosButton({ activeAlertId, hasContact }: { activeAlertId: string | null; hasContact: boolean }) {
  const [alertId, setAlertId] = useState(activeAlertId);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSent, setLastSent] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const failures = useRef(0);

  // Keep the "last sent" label fresh without reading the clock during render.
  useEffect(() => {
    if (!alertId) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [alertId]);

  const here = useCallback(() => new Promise<GeolocationPosition>((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Your browser cannot share a location.')); return; }
    navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error('We could not get your location. Check that location is allowed for this site.')), { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
  }), []);

  // While active: send the position every few seconds.
  useEffect(() => {
    if (!alertId) return;
    let stopped = false;
    const tick = async () => {
      try {
        const pos = await here();
        const res = await pingSos(alertId, pos.coords.latitude, pos.coords.longitude);
        if (stopped) return;
        if (res.ok) { failures.current = 0; setLastSent(Date.now()); setError(null); }
        else if (/not active/i.test(res.error)) setAlertId(null); // an admin closed it
        else setError(res.error);
      } catch (e) {
        if (!stopped && ++failures.current >= 2) setError((e as Error).message);
      }
    };
    void tick();
    const id = setInterval(tick, PING_EVERY_MS);
    return () => { stopped = true; clearInterval(id); };
  }, [alertId, here]);

  const raise = async () => {
    setBusy(true);
    setError(null);
    try {
      const pos = await here();
      const res = await startSos(pos.coords.latitude, pos.coords.longitude, null);
      if (res.ok) { setAlertId(res.alertId); setConfirming(false); } else setError(res.error);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const imSafe = async () => {
    if (!alertId) return;
    setBusy(true);
    const res = await stopSos(alertId);
    setBusy(false);
    if (res.ok) { setAlertId(null); setLastSent(null); setError(null); } else setError(res.error);
  };

  if (alertId) {
    const ago = lastSent && now ? Math.max(0, Math.round((now - lastSent) / 1000)) : null;
    return (
      <div role="alert" data-testid="sos-active" className="fixed top-16 inset-x-0 z-50 bg-red-600 text-white px-4 py-3 shadow-lg">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">
            <p className="font-bold flex items-center gap-2"><Siren size={16} className="animate-pulse" /> SOS is active. ScholarGrid admins can see where you are.</p>
            <p className="text-red-100 text-xs mt-0.5">
              {ago != null ? `Location sent ${ago} s ago.` : 'Sending your location…'} If you are in danger, call <a href="tel:999" className="underline font-bold">999</a> now.
              {error && <span className="block text-white font-semibold">{error}</span>}
            </p>
          </div>
          <button type="button" onClick={imSafe} disabled={busy} className="bg-white text-red-700 font-bold rounded-xl px-4 py-2 text-sm disabled:opacity-60">
            {busy ? 'Please wait…' : "I'm safe, stop"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <button
        type="button" onClick={() => setConfirming(true)} aria-label="SOS emergency button" data-testid="sos-button"
        className="fixed bottom-4 left-4 z-40 w-14 h-14 rounded-full bg-red-600 hover:bg-red-500 text-white font-black text-sm shadow-xl shadow-red-900/50 flex items-center justify-center"
      >
        SOS
      </button>
      {confirming && (
        <div role="dialog" aria-modal="true" aria-label="Send an SOS" className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-red-500/40 rounded-2xl p-6 max-w-md w-full">
            <h2 className="text-xl font-black flex items-center gap-2 text-red-300"><Siren size={20} /> Send an SOS?</h2>
            <p className="text-sm text-zinc-300 mt-3">
              ScholarGrid admins will see your name, phone number and live location until you press &ldquo;I&apos;m safe&rdquo;.
            </p>
            <p className="text-sm text-amber-200 mt-3">
              <b>If you are in immediate danger, call <a href="tel:999" className="underline">999</a> first.</b> Admins check alerts in the app and may not see yours straight away.
            </p>
            {!hasContact && (
              <p className="text-sm text-zinc-300 mt-3">
                Tip: <Link href="/profile" className="underline">add an emergency contact</Link> so admins can reach someone you trust.
              </p>
            )}
            {error && <p role="alert" className="text-sm text-red-300 mt-3">{error}</p>}
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={raise} disabled={busy} className="flex-1 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl py-3 disabled:opacity-60">
                {busy ? 'Getting your location…' : 'Yes, send SOS'}
              </button>
              <button type="button" onClick={() => { setConfirming(false); setError(null); }} className="px-5 border border-zinc-600 rounded-xl text-zinc-200">Cancel</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
