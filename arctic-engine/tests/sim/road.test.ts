import { describe, expect, it } from 'vitest';
import { roadOf } from '../../sim/road.ts';
import { notesOf, upcoming } from '../../sim/pace-notes.ts';

/** Straight on along +z, then a quarter turn of 60 metres' radius to the right (towards -x), then straight on. */
const corner = (way: 1 | -1, r = 60) => roadOf([...Array.from({ length: 11 }, (_, n) => [0, n * 20] as const), ...Array.from({ length: 8 }, (_, n) => { const a = ((n + 1) / 8) * (Math.PI / 2); return [-way * r * (1 - Math.cos(a)), 200 + r * Math.sin(a)] as const; }), ...Array.from({ length: 10 }, (_, n) => [-way * (r + (n + 1) * 20), 200 + r] as const)]);
describe('road', () => {
  const road = corner(1);
  it('is as long as the way along it', () => { expect(road.length).toBeGreaterThan(200 + 94 + 200 - 4); expect(road.length).toBeLessThan(200 + 94 + 200 + 4); });
  it('finds back every place on it', () => { for (let s = 5; s < road.length - 5; s += 7) for (const side of [-12, -3, 0, 4, 15]) { const p = road.pointAt(s, side), at = road.locate(p.x, p.z); expect(at.s).toBeCloseTo(s, 0); expect(Math.abs(at.side - side)).toBeLessThan(0.15); expect(at.far).toBeCloseTo(Math.abs(at.side), 1); } });
  it('has its right side above zero and bends to the right above zero', () => { expect(road.pointAt(50, 5).x).toBeCloseTo(-5, 1); expect(road.bend(247)).toBeCloseTo(1 / 60, 2); expect(corner(-1).bend(247)).toBeCloseTo(-1 / 60, 2); expect(Math.abs(road.bend(60))).toBeLessThan(0.002); });
  it('finds the nearest place wherever one asks, and in whatever order', () => {
    // A road with hairpins, long enough to leave the squares around a place empty.
    const road = roadOf(Array.from({ length: 60 }, (_, n) => [(n % 2 ? 1 : -1) * 90 + 25 * Math.sin(n), n * 45] as const)), { line } = road; let seed = 5; const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const nearest = (x: number, z: number) => Math.sqrt(line.reduce((least, p) => Math.min(least, (p.x - x) ** 2 + (p.z - z) ** 2), Infinity));
    for (let n = 0; n < 3000; n++) { const p = line[Math.floor(random() * line.length)]!, away = [3, 40, 300, 4000][n % 4]!, x = p.x + (random() - 0.5) * away, z = p.z + (random() - 0.5) * away, { s, far } = road.locate(x, z), at = road.pointAt(s), least = nearest(x, z); expect(far).toBeLessThanOrEqual(least + 1e-9); expect(far).toBeGreaterThan(least - road.step); expect(Math.hypot(at.x - x, at.z - z)).toBeCloseTo(far, 6); }
    // A place that is no place spoils nothing for the next one.
    road.locate(NaN, 0); expect(road.locate(line[9]!.x, line[9]!.z).far).toBeLessThan(1e-9);
  });
  it('stays near where you were when it is told', () => { const p = road.pointAt(120, 2); expect(road.locate(p.x, p.z, 118, 30).s).toBeCloseTo(120, 0); });
});
describe('pace notes', () => {
  it('calls one bend, to the right side', () => { for (const way of [1, -1] as const) { const bends = notesOf(corner(way)).filter((n) => n.kind === 'bend'); expect(bends).toHaveLength(1); expect(bends[0]).toMatchObject({ way: way > 0 ? 'right' : 'left' }); expect(bends[0]!.from).toBeGreaterThan(170); expect(bends[0]!.to).toBeLessThan(330); } });
  it('gives a tighter bend a lower number', () => { const grade = (r: number) => { const [b] = notesOf(corner(1, r)).filter((n) => n.kind === 'bend'); return b!.kind === 'bend' ? b!.grade : -1; }; expect(grade(30)).toBeLessThan(grade(60)); expect(grade(60)).toBeLessThan(grade(120)); });
  it('hears a crest, and nothing on a level road', () => { const road = corner(1), crest = (s: number) => 4 * Math.exp(-(((s - 90) / 14) ** 2)); expect(notesOf(road, { height: crest }).some((n) => n.kind === 'crest' && n.from < 90 && n.to > 85)).toBe(true); expect(notesOf(road, { height: () => 3 }).some((n) => n.kind === 'crest')).toBe(false); });
  it('calls a jump where the car flies, also when the crest begins softly', () => { const hill = (high: number) => notesOf(corner(1), { speed: 27, height: (s) => high * Math.exp(-(((s - 90) / 9) ** 2)) }).find((n) => n.kind === 'crest'); expect(hill(1.6)).toMatchObject({ jump: true }); expect(hill(0.8)).toMatchObject({ jump: false }); });
  it('lists what comes', () => { const notes = notesOf(corner(1)); expect(upcoming(notes, 0, 100)).toHaveLength(0); expect(upcoming(notes, 120, 120)).toHaveLength(1); expect(upcoming(notes, 400, 200)).toHaveLength(0); });
});
