import { spreadOverlapping } from '../../../app/component/portal/map/spread';

describe('spreadOverlapping', () => {
  it('leaves a lone pin exactly where it is', () => {
    const [p] = spreadOverlapping([{ id: 'a', lat: 23.8, lng: 90.37 }]);
    expect(p.displayLat).toBe(23.8);
    expect(p.displayLng).toBe(90.37);
  });

  it('gives pins on the same spot different positions, all close by', () => {
    const pins = ['a', 'b', 'c', 'd'].map((id) => ({ id, lat: 23.8081, lng: 90.3699 }));
    const out = spreadOverlapping(pins);
    const spots = new Set(out.map((p) => `${p.displayLat.toFixed(6)},${p.displayLng.toFixed(6)}`));
    expect(spots.size).toBe(4);
    for (const p of out) {
      expect(Math.abs(p.displayLat - 23.8081)).toBeLessThan(0.002); // well under ~250 m
      expect(Math.abs(p.displayLng - 90.3699)).toBeLessThan(0.002);
    }
  });

  it('keeps pins in different places separate and keeps every pin', () => {
    const out = spreadOverlapping([
      { id: 'a', lat: 23.8, lng: 90.37 },
      { id: 'b', lat: 23.9, lng: 90.4 },
      { id: 'c', lat: 23.9, lng: 90.4 },
    ]);
    expect(out.map((p) => p.id).sort()).toEqual(['a', 'b', 'c']);
    expect(out.find((p) => p.id === 'a')!.displayLat).toBe(23.8);
  });
});
