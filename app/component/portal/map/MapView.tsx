'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, TileLayer, Marker, CircleMarker, useMap } from 'react-leaflet';
import { BadgeCheck, Loader2, LocateFixed, MapPin, X } from 'lucide-react';
import { fetchMapPins } from '@/lib/portal/actions';
import type { MapPin as Pin, Option } from '@/lib/portal/queries';
import { budget } from '@/lib/portal/labels';
import { Card, Pill, Stars, btnGhost, btnPrimary, inputCls } from '../ui';
import InviteForm from '../InviteForm';
import { spreadOverlapping } from './spread';

// Central Dhaka, used when we know nothing about where the person is.
const DHAKA: [number, number] = [23.7806, 90.407];
const TILE_URL = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

/** A round marker showing the match score; colour tells the kind apart. */
function pinIcon(pin: Pin, selected: boolean) {
  const colour = pin.kind === 'request' ? '#f59e0b' : pin.isVerified ? '#10b981' : '#8b5cf6';
  const size = selected ? 44 : 36;
  const ring = pin.exact ? 'solid' : 'dashed'; // dashed = approximate (area centre)
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${colour};color:#fff;
      display:flex;align-items:center;justify-content:center;font:700 ${selected ? 13 : 11}px system-ui;
      border:3px ${ring} #fff;box-shadow:0 2px 8px rgba(0,0,0,.5)">${pin.score}</div>`,
  });
}

function Flyer({ to }: { to: [number, number] | null }) {
  const map = useMap();
  useEffect(() => { if (to) map.flyTo(to, Math.max(map.getZoom(), 14), { duration: 0.8 }); }, [to, map]);
  return null;
}

type Props = {
  role: 'student' | 'tutor';
  initialPins: Pin[];
  subjects: Option[];
  myPosts: Array<{ id: string; title: string }>;
  start: [number, number] | null;
};

export default function MapView({ role, initialPins, subjects, myPosts, start }: Props) {
  const [pins, setPins] = useState(initialPins);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focus, setFocus] = useState<[number, number] | null>(null);
  const [me, setMe] = useState<[number, number] | null>(null);
  const [radius, setRadius] = useState('');
  const [subject, setSubject] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [loading, startLoad] = useTransition();

  const refresh = (centre: [number, number] | null, r = radius, s = subject) => {
    startLoad(async () => {
      const res = await fetchMapPins({
        lat: centre?.[0] ?? null, lng: centre?.[1] ?? null,
        radiusKm: r ? Number(r) : null, subjectId: s ? Number(s) : null,
      });
      if ('error' in res) { setError(res.error); return; }
      setError(null);
      setPins(res.pins);
      setSelectedId(null);
    });
  };

  const locateMe = () => {
    setError(null);
    if (!navigator.geolocation) { setError('Your browser cannot share a location.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const here: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setLocating(false);
        setMe(here);
        setFocus(here);
        refresh(here);
      },
      () => { setLocating(false); setError('We could not get your location. Check that location is allowed for this site.'); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const placed = useMemo(() => spreadOverlapping(pins), [pins]);
  const selected = pins.find((p) => p.id === selectedId) ?? null;
  const listed = [...pins].sort((a, b) => b.score - a.score || (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));

  const select = (pin: Pin) => {
    setSelectedId(pin.id);
    setInviting(false);
    const at = placed.find((p) => p.id === pin.id);
    if (at) setFocus([at.displayLat, at.displayLng]);
  };

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-4">
      <div className="space-y-3 min-w-0">
        <div className="flex flex-wrap gap-2 items-center">
          <button type="button" onClick={locateMe} disabled={locating} className={btnPrimary} data-testid="locate-me">
            {locating ? <Loader2 size={16} className="animate-spin" /> : <LocateFixed size={16} />} Locate me
          </button>
          <select aria-label="Subject" value={subject} onChange={(e) => { setSubject(e.target.value); refresh(me, radius, e.target.value); }} className={`${inputCls} w-auto`}>
            <option value="">All subjects</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select aria-label="Distance" value={radius} onChange={(e) => { setRadius(e.target.value); refresh(me, e.target.value, subject); }} className={`${inputCls} w-auto`}>
            <option value="">Any distance</option>
            {[2, 5, 10, 20].map((k) => <option key={k} value={k}>Within {k} km</option>)}
          </select>
          {loading && <Loader2 size={16} className="animate-spin text-zinc-400" aria-label="Loading" />}
        </div>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}

        <div className="relative rounded-2xl overflow-hidden border border-zinc-800 h-[58vh] min-h-[340px]" data-testid="map">
          <MapContainer center={start ?? DHAKA} zoom={start ? 13 : 12} className="w-full h-full" zoomControl>
            <TileLayer url={TILE_URL} attribution="&copy; OpenStreetMap &copy; CARTO" />
            <Flyer to={focus} />
            {me && <CircleMarker center={me} radius={9} pathOptions={{ color: '#fff', weight: 3, fillColor: '#3b82f6', fillOpacity: 1 }} />}
            {placed.map((p) => (
              <Marker key={p.id} position={[p.displayLat, p.displayLng]} icon={pinIcon(p, p.id === selectedId)} eventHandlers={{ click: () => select(p) }} />
            ))}
          </MapContainer>
          {pins.length === 0 && !loading && (
            <div className="absolute inset-x-4 bottom-4 z-[500] bg-black/80 text-zinc-200 text-sm rounded-xl px-4 py-3 text-center">
              {role === 'student' ? 'No tutors to show here yet. Try a wider distance or another subject.' : 'No matching requests to show. Try a wider distance or another subject.'}
            </div>
          )}
        </div>
        <p className="text-xs text-zinc-500">
          The number on each pin is the match score out of 100. A dashed ring means the pin is placed at the centre of the person&apos;s <em>area</em>, not at their exact spot.
        </p>

        {selected && (
          <Card className="border-emerald-500/40" data-testid="selected-pin">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-lg flex items-center gap-1.5">
                  {selected.title}
                  {selected.isVerified && <BadgeCheck size={16} className="text-emerald-400 shrink-0" aria-label="Verified" />}
                </p>
                <p className="text-sm text-zinc-400">{selected.kind === 'tutor' ? selected.subtitle : selected.areaName}</p>
              </div>
              <div className="flex items-start gap-2">
                <span className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 rounded-full px-3 py-1 text-sm font-bold whitespace-nowrap">{selected.score}% match</span>
                <button type="button" aria-label="Close" onClick={() => setSelectedId(null)} className="text-zinc-500 hover:text-white"><X size={18} /></button>
              </div>
            </div>
            {selected.reasons.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-1.5">{selected.reasons.map((r) => <li key={r}><Pill>{r}</Pill></li>)}</ul>
            )}
            <div className="flex flex-wrap gap-1.5 mt-3">{selected.subjectNames.map((s) => <Pill key={s}>{s}</Pill>)}</div>
            <p className="text-sm text-zinc-400 mt-3">
              {selected.kind === 'tutor' ? 'Fee' : 'Budget'}: <span className="text-white font-semibold">{budget(selected.rangeMin, selected.rangeMax)}</span> / month
              {selected.kind === 'tutor' && <> · <Stars rating={selected.avgRating} count={selected.reviewCount} /></>}
            </p>
            {!selected.exact && (
              <p className="text-xs text-zinc-500 mt-2 flex items-center gap-1"><MapPin size={12} /> Approximate: shown at the centre of {selected.areaName ?? 'their area'}.</p>
            )}

            <div className="mt-4">
              {selected.kind === 'request' ? (
                <Link href={`/tutor/posts/${selected.id}`} className={btnPrimary}>View &amp; apply</Link>
              ) : inviting ? (
                <InviteForm tutorId={selected.id} tutorName={selected.title} posts={myPosts} />
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btnPrimary} onClick={() => setInviting(true)}>Message</button>
                  <Link href={`/tutors/${selected.id}`} className={btnGhost}>Profile</Link>
                </div>
              )}
            </div>
          </Card>
        )}
      </div>

      <aside className="min-w-0">
        <h2 className="font-bold mb-2">{role === 'student' ? 'Best matching tutors' : 'Best matching requests'} <span className="text-zinc-500 font-normal">({listed.length})</span></h2>
        <ul className="space-y-2 max-h-[70vh] overflow-y-auto pr-1">
          {listed.map((p) => (
            <li key={p.id}>
              <button
                type="button" onClick={() => select(p)} data-testid="pin-row"
                className={`w-full text-left rounded-xl border px-3 py-2.5 transition ${p.id === selectedId ? 'border-emerald-500 bg-emerald-500/10' : 'border-zinc-800 hover:border-zinc-600 bg-zinc-900/40'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">{p.title}</span>
                  <span className="text-emerald-300 font-bold text-sm shrink-0">{p.score}%</span>
                </div>
                <p className="text-xs text-zinc-400 truncate">
                  {p.kind === 'tutor' ? p.subtitle : p.areaName}
                  {p.distanceKm != null && <> · {p.distanceKm.toFixed(1)} km{p.exact ? '' : ' (area)'}</>}
                </p>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
