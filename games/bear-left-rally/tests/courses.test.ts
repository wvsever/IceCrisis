/** What every stage has to keep to. A new entry in courses.ts is checked here by itself. */
import { describe, expect, it } from 'vitest';
import { courseId, COURSES } from '../src/sim/courses.ts';
import { LOST } from '../src/sim/rally.ts';
import { SHIP, stage as stageOf } from '../src/sim/stage.ts';

it('finds a stage by its name in the address, and the first one for anything else', () => { expect(new Set(COURSES.map((c) => c.id)).size).toBe(COURSES.length); for (const { id } of COURSES) { expect(courseId(id)).toBe(id); expect(stageOf(id).id).toBe(id); } for (const v of [null, '', 'x']) expect(courseId(v)).toBe('frozen-fjord'); });
describe.each(COURSES.map((c) => c.id))('%s', (id) => {
  const stage = stageOf(id), { road, land, hills } = stage;
  it('lies on its land, and the first away from the ship', () => { for (const p of road.line) { expect(p.x).toBeGreaterThan(land.x + 20); expect(p.x).toBeLessThan(land.x + land.w - 20); expect(p.z).toBeGreaterThan(land.z + 20); expect(p.z).toBeLessThan(land.z + land.h - 20); } if (!hills) expect(road.locate(SHIP.x, SHIP.z).far).toBeGreaterThan(LOST + 52 + 2); });
  // The land beside one part has to end before that of the next begins, or there would be a step in the snow.
  // Around the pillar of a roundabout it has to, and there lies no land.
  // The real hairpins of Trollstigen lie one just above the other, with a wall of rock between them.
  it.skipIf(stage.stone)('never comes close to itself', () => { const { tunnel } = stage, under = (n: number) => !!tunnel && n * road.step > tunnel.from && n * road.step < tunnel.to; let least = Infinity; for (let a = 0; a < road.line.length; a++) for (let b = a + 1; b < road.line.length; b++) if ((b - a) * road.step > 90 && !(under(a) && under(b))) least = Math.min(least, Math.hypot(road.line[a]!.x - road.line[b]!.x, road.line[a]!.z - road.line[b]!.z)); expect(least).toBeGreaterThan(54); });
  it('leaves the whole road free', () => { expect(stage.solid.all.filter((b) => b.kind === 'rock' || b.kind === 'ice').length).toBeGreaterThan(40); for (const b of stage.solid.all) if (b.kind !== 'rail' && b.kind !== 'wall' && b.kind !== 'guard') for (const t of [-1, 0, 1]) expect(road.locate(b.x + b.ax * t, b.z + b.az * t).far - b.r).toBeGreaterThan(b.kind === 'snow' ? stage.edge : stage.edge + 0.5); }); // a plough cuts its wall at the edge of the asphalt, but never on it
});
describe('the character of the stages', () => {
  const count = (id: (typeof COURSES)[number]['id'], of: (n: ReturnType<typeof stageOf>['notes'][number]) => boolean) => stageOf(id).notes.filter(of).length;
  it('is fast with jumps on Hardangervidda, and tight on Trollstigen', () => { expect(count('hardangervidda', (n) => n.kind === 'crest' && n.jump)).toBeGreaterThan(3); expect(count('hardangervidda', (n) => n.kind === 'bend' && n.grade < 4)).toBe(0); expect(count('trollstigen', (n) => n.kind === 'bend' && n.grade <= 2)).toBeGreaterThan(8); });
    it('climbs the wall of Trollstigen', () => { const { road, ground } = stageOf('trollstigen'), high = (s: number) => { const p = road.pointAt(s); return ground.height(p.x, p.z); }; expect(high(road.length - 70) - high(20)).toBeGreaterThan(60); for (let s = 20; s < road.length - 90; s += 10) expect(Math.abs(high(s + 20) - high(s)) / 20).toBeLessThan(0.28); });
  it('has woods in Finnskogen and none on the plateau', () => { const trees = (id: 'finnskogen' | 'hardangervidda') => stageOf(id).solid.all.filter((b) => b.kind === 'tree').length; expect(trees('finnskogen')).toBeGreaterThan(3000); expect(trees('hardangervidda')).toBe(0); });
  it('has the cabins and comes down to the sea at its border', () => { for (const { id } of COURSES.slice(1)) { const { hills, land, solid } = stageOf(id); if (hills!.around) continue; expect(solid.all.filter((b) => b.kind === 'cabin').length).toBe(hills!.cabins); for (let d = 0; d <= 1; d += 0.1) { expect(hills!.height(land.x + d * land.w, land.z)).toBe(0); expect(hills!.height(land.x, land.z + d * land.h)).toBe(0); } } });
  it('has racks of cod on Lofoten, and no house out on the ice of Mjøsa or of the Atlantic road', () => { expect(stageOf('lofoten').solid.all.filter((b) => b.kind === 'rack').length).toBeGreaterThan(8); const { hills, solid } = stageOf('mjosa'); for (const b of solid.all) if (b.kind === 'cabin' || b.kind === 'tree') expect(hills!.height(b.x, b.z)).toBeGreaterThan(1.4); const sea = stageOf('atlantic-road'); for (const b of sea.solid.all) if (b.kind === 'cabin') expect(sea.hills!.height(b.x, b.z)).toBeGreaterThan(1.4); });
  it('is mostly ice in Finnskogen', () => { const s = stageOf('finnskogen'); let ice = 0, all = 0; for (let d = 0; d < s.road.length; d += 2, all++) { const p = s.road.pointAt(d); if (s.ice(p.x, p.z) > 0.5) ice++; } expect(ice / all).toBeGreaterThan(0.4); });
  it('is ice nearly everywhere on Mjøsa', () => { const s = stageOf('mjosa'); let ice = 0, all = 0; for (let d = 0; d < s.road.length; d += 2, all++) { const p = s.road.pointAt(d); if (s.ice(p.x, p.z) > 0.3) ice++; } expect(ice / all).toBeGreaterThan(0.75); });
});
