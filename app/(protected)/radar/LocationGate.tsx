'use client';

/**
 * app/(protected)/radar/LocationGate.tsx
 *
 * Shown when the RSC finds no valid geo cookie.
 * Calls navigator.geolocation (browser API — safe here because this is
 * a Client Component), POSTs the coordinates to /api/set-geo-cookie, then
 * triggers router.refresh() so the parent RSC re-reads the new cookie.
 */

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { MapPin, Loader2, AlertCircle, Compass } from 'lucide-react';

type GateState = 'idle' | 'requesting' | 'posting' | 'error';

interface LocationError {
  message: string;
}

export default function LocationGate() {
  const router = useRouter();
  const [state, setState] = useState<GateState>('idle');
  const [error, setError] = useState<LocationError | null>(null);

  const requestLocation = useCallback(async () => {
    if (!navigator.geolocation) {
      setError({ message: 'Geolocation is not supported by this browser.' });
      setState('error');
      return;
    }

    setState('requesting');
    setError(null);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        setState('posting');
        const { latitude: lat, longitude: lng } = position.coords;

        try {
          const res = await fetch('/api/set-geo-cookie', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lat, lng }),
          });

          if (!res.ok) {
            throw new Error(`Server rejected coordinates (${res.status})`);
          }

          // Trigger a full RSC re-render — the parent Radar page now has
          // a valid geo cookie to read.
          router.refresh();
        } catch (err: unknown) {
          const message =
            err instanceof Error ? err.message : 'Failed to save location.';
          setError({ message });
          setState('error');
        }
      },
      (positionError) => {
        const message =
          positionError.code === positionError.PERMISSION_DENIED
            ? 'Location permission denied. Please allow access in your browser settings.'
            : positionError.code === positionError.POSITION_UNAVAILABLE
              ? 'Location unavailable. Try again in a moment.'
              : 'Location request timed out. Please try again.';

        setError({ message });
        setState('error');
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 }
    );
  }, [router]);

  const isLoading = state === 'requesting' || state === 'posting';

  return (
    <div className="min-h-screen bg-[#050505] flex items-center justify-center px-6">
      {/* Dot grid */}
      <div
        className="fixed inset-0 z-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(#10b981 0.5px, transparent 0.5px)`,
          backgroundSize: '24px 24px',
        }}
      />

      <div className="relative z-10 max-w-sm w-full text-center space-y-8">
        {/* Icon */}
        <div className="inline-flex items-center justify-center w-24 h-24 rounded-[2rem] bg-emerald-900/20 border border-emerald-500/30 mx-auto">
          <Compass
            size={48}
            className={`text-emerald-400 ${isLoading ? 'animate-pulse' : ''}`}
          />
        </div>

        {/* Copy */}
        <div className="space-y-2">
          <h1 className="text-2xl font-black text-white tracking-tight">
            Find Tutors Near You
          </h1>
          <p className="text-zinc-400 text-sm leading-relaxed">
            Share your location to discover verified tutors within 5&nbsp;km,
            sorted by walking distance.
          </p>
        </div>

        {/* CTA */}
        <button
          onClick={requestLocation}
          disabled={isLoading}
          className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:bg-emerald-900/40 disabled:text-emerald-700
                     text-black font-black py-4 rounded-2xl flex items-center justify-center gap-3
                     transition-all shadow-[0_0_20px_rgba(16,185,129,0.2)]
                     hover:shadow-[0_0_30px_rgba(16,185,129,0.4)]"
        >
          {isLoading ? (
            <>
              <Loader2 size={18} className="animate-spin" />
              {state === 'requesting' ? 'Requesting GPS…' : 'Saving location…'}
            </>
          ) : (
            <>
              <MapPin size={18} />
              Share My Location
            </>
          )}
        </button>

        {/* Error feedback */}
        {state === 'error' && error && (
          <div className="flex items-start gap-3 bg-red-900/20 border border-red-500/30 rounded-2xl p-4 text-left">
            <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
            <p className="text-red-300 text-xs leading-relaxed">{error.message}</p>
          </div>
        )}

        <p className="text-zinc-600 text-[10px] uppercase tracking-widest font-mono">
          Coordinates are signed and stored in a secure cookie
        </p>
      </div>
    </div>
  );
}
