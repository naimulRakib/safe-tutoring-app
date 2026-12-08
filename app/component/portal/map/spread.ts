/**
 * Pins that sit on exactly the same spot (several tutors in one area, shown at the
 * area centre) would hide each other. This spreads them in a small spiral around
 * that spot so every one can be tapped. Ported from the original app's
 * calculateDistributedPoints, now a pure function so it can be tested.
 */
export type Placed = { id: string; lat: number; lng: number };

const spiral = (lat: number, lng: number, count: number, index: number) => {
  const radius = 0.0003 + 0.0002 * index; // degrees: ~30 m, growing ~20 m per pin
  const angle = (index * (2 * Math.PI)) / count + index * 0.5;
  return { lat: lat + radius * Math.cos(angle), lng: lng + radius * Math.sin(angle) };
};

export function spreadOverlapping<T extends Placed>(pins: T[]): Array<T & { displayLat: number; displayLng: number }> {
  const groups = new Map<string, T[]>();
  for (const p of pins) {
    const key = `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const out: Array<T & { displayLat: number; displayLng: number }> = [];
  for (const group of groups.values()) {
    group.forEach((p, i) => {
      const at = group.length === 1 ? { lat: p.lat, lng: p.lng } : spiral(p.lat, p.lng, group.length, i);
      out.push({ ...p, displayLat: at.lat, displayLng: at.lng });
    });
  }
  return out;
}
