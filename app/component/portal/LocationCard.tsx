'use client';

import { useState, useTransition } from 'react';
import { hideMyLocation, shareMyLocation } from '@/lib/portal/actions';
import { Card, btnDanger, btnPrimary } from './ui';

/**
 * Share or stop sharing my location. Nothing is saved until the person presses
 * the button, and "Stop sharing" deletes the stored coordinates.
 * Tutors appear on students' maps; a student's location is only used to work out
 * distances to tutors and is never shown to anyone.
 */
export default function LocationCard({
  role, sharing, since,
}: { role: 'student' | 'tutor'; sharing: boolean; since: string | null }) {
  const [on, setOn] = useState(sharing);
  const [when, setWhen] = useState(since);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [, startTransition] = useTransition();

  const share = () => {
    setError(null);
    if (!navigator.geolocation) { setError('Your browser cannot share a location.'); return; }
    setWorking(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => startTransition(async () => {
        const res = await shareMyLocation(pos.coords.latitude, pos.coords.longitude);
        setWorking(false);
        if (res.ok) { setOn(true); setWhen(new Date().toISOString()); } else setError(res.error);
      }),
      () => { setWorking(false); setError('We could not get your location. Check that location is allowed for this site.'); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const stop = () => {
    setError(null);
    setWorking(true);
    startTransition(async () => {
      const res = await hideMyLocation();
      setWorking(false);
      if (res.ok) { setOn(false); setWhen(null); } else setError(res.error);
    });
  };

  return (
    <Card className={on ? 'border-emerald-500/40' : ''} data-testid="location-card">
      <h2 className="font-bold">{role === 'tutor' ? 'Show me on the map' : 'Use my location'}</h2>
      <p className="text-sm text-zinc-400 mt-1">
        {role === 'tutor'
          ? 'Students see you at your exact spot, so they can find a tutor close to them. Without this you appear at the centre of your area.'
          : 'Used only to work out how far tutors are from you. It is never shown to anyone.'}
        {' '}You can stop at any time, and your saved location is deleted.
      </p>
      {on && (
        <p className="text-sm text-emerald-300 mt-2">
          Sharing{when ? ` since ${new Date(when).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}.
        </p>
      )}
      {error && <p role="alert" className="text-sm text-red-300 mt-2">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={share} disabled={working} className={btnPrimary}>
          {working ? 'Please wait…' : on ? 'Update my location' : 'Share my location'}
        </button>
        {on && <button type="button" onClick={stop} disabled={working} className={btnDanger}>Stop sharing</button>}
      </div>
    </Card>
  );
}
