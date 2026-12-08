'use client';

import { useEffect } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, Marker, Polyline, TileLayer, useMap } from 'react-leaflet';
import type { SosAlert } from '@/lib/portal/queries';

const TILE_URL = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

const icon = (active: boolean, selected: boolean) => L.divIcon({
  className: '',
  iconSize: [selected ? 40 : 32, selected ? 40 : 32],
  iconAnchor: [selected ? 20 : 16, selected ? 20 : 16],
  html: `<div style="width:100%;height:100%;border-radius:50%;background:${active ? '#dc2626' : '#71717a'};color:#fff;display:flex;
    align-items:center;justify-content:center;font:800 11px system-ui;border:3px solid #fff;box-shadow:0 0 0 ${active ? 6 : 0}px rgba(220,38,38,.35)">SOS</div>`,
});

function Fit({ points }: { points: Array<[number, number]> }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 15);
    else if (points.length > 1) map.fitBounds(points, { padding: [40, 40], maxZoom: 15 });
  }, [points, map]);
  return null;
}

/** Where each person who pressed SOS was last seen, and (for the selected one) the path they have taken. */
export default function SosMap({
  alerts, selectedId, trail, onSelect,
}: { alerts: SosAlert[]; selectedId: string | null; trail: Array<[number, number]>; onSelect: (id: string) => void }) {
  const placed = alerts.filter((a) => a.lastLat != null && a.lastLng != null);
  const points = placed.map((a) => [a.lastLat as number, a.lastLng as number] as [number, number]);
  return (
    <div className="rounded-2xl overflow-hidden border border-zinc-800 h-[50vh] min-h-[320px]" data-testid="sos-map">
      <MapContainer center={points[0] ?? [23.7806, 90.407]} zoom={12} className="w-full h-full">
        <TileLayer url={TILE_URL} attribution="&copy; OpenStreetMap &copy; CARTO" />
        <Fit points={selectedId && trail.length ? trail : points} />
        {trail.length > 1 && <Polyline positions={trail} pathOptions={{ color: '#dc2626', weight: 4, opacity: 0.8 }} />}
        {placed.map((a) => (
          <Marker key={a.alertId} position={[a.lastLat as number, a.lastLng as number]} icon={icon(a.status === 'active', a.alertId === selectedId)}
                  eventHandlers={{ click: () => onSelect(a.alertId) }} />
        ))}
      </MapContainer>
    </div>
  );
}
