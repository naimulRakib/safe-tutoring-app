'use client';

import { useState } from 'react';

/** Optional "use my current location as the tuition place" for a new request. Fills two hidden fields. */
export default function PostLocationField() {
  const [wanted, setWanted] = useState(false); // the box ticks at once; the location arrives a moment later
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = wanted && !coords && !error;

  const toggle = (checked: boolean) => {
    setError(null);
    setWanted(checked);
    if (!checked) { setCoords(null); return; }
    if (!navigator.geolocation) { setWanted(false); setError('Your browser cannot share a location.'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => { setWanted(false); setError('We could not get your location. Check that location is allowed for this site.'); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  return (
    <div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" checked={wanted} onChange={(e) => toggle(e.target.checked)} className="w-4 h-4 mt-0.5 accent-emerald-500" />
        <span>
          Show the exact tutoring place on the map
          <span className="block text-xs text-zinc-500 mt-0.5">
            {busy ? 'Getting your location… please wait a moment before posting.' : coords ? 'Using your current location. Tutors will see this exact spot.' : 'Optional. Without it, tutors only see your area.'}
          </span>
        </span>
      </label>
      {coords && (<><input type="hidden" name="lat" value={coords.lat} /><input type="hidden" name="lng" value={coords.lng} /></>)}
      {error && <p role="alert" className="text-sm text-red-300 mt-2">{error}</p>}
    </div>
  );
}
