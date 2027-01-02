/** The real Fv862 at Bergsbotn: that it is the road that was measured, down past the viewpoint and along the shore, with the land, the mountains, the houses, the woods and the lamps in their places. */
import { describe, expect, it } from 'vitest';
import { ASPHALT } from '../../../arctic-engine/sim/car.ts';
import { ATTRIBUTION, BENDS, BEYOND, DECK, depthOf, grown, heightOf, HEIGHTS, HOUSES, LAND, MOUNTAINS, openSea, POINTS, RIVER } from '../src/sim/bergsbotn.ts';
import { autopilot } from '../src/sim/driver.ts';
import { CLEAR } from '../src/sim/found.ts';
import { IDLE, newRun, RATE, step } from '../src/sim/rally.ts';
import { VIEW } from '../src/sim/scenery.ts';
import { LOW } from '../src/sim/solid.ts';
import { EDGE, stage as stageOf, WALL } from '../src/sim/stage.ts';
import { straight, unpacked } from '../src/sim/survey.ts';

const stage = stageOf('bergsbotn'), { road, ground, level, solid } = stage, all = (every: number) => Array.from({ length: Math.floor(road.length / every) }, (_, n) => n * every), of = (kind: string) => solid.all.filter((b) => b.kind === kind);
/** A car at a place, heading so far to the right of the road, at a speed. */
function sent(s: number, turn: number, speed: number) { const r = newRun(stage), p = road.pointAt(s), yaw = Math.atan2(p.tx, p.tz) - turn; r.tick = 1; r.s = s; Object.assign(r.car, { x: p.x, z: p.z, y: ground.height(p.x, p.z) + 0.5, yaw, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed }); return r; }

describe('a row of numbers written as text', () => {
  it('is read as the survey writes it', () => { expect(unpacked('N')).toEqual([0]); expect(unpacked('#O{')).toEqual([-43, 1, 14]); expect(unpacked('},O')).toEqual([...new Array<number>(9).fill(0), 1]); expect(unpacked('~My')).toEqual([-44]); });
});
describe('the real Fv862 at Bergsbotn', () => {
  it('names where its numbers come from', () => { expect(ATTRIBUTION).toContain('Kartverket'); expect(stage.credit).toBe(ATTRIBUTION); expect(stage.guard).toBe(true); expect(stage.stone).toBe(false); });
  it('comes down from the lake to the fjord as the real road does, and never steeper', () => { expect(road.length).toBeGreaterThan(6650); expect(road.length).toBeLessThan(6800); expect(HEIGHTS[0]!).toBeGreaterThan(165); expect(level(stage.finish)).toBeLessThan(12); for (const s of all(5)) expect(Math.abs(level(s + 5) - level(s)) / 5).toBeLessThan(0.1); });
  it('keeps to the measured line and its heights', () => { POINTS.forEach(([x, z], n) => { expect(road.locate(x, z).far).toBeLessThan(0.4); if (n % 20 === 0) expect(Math.abs(level(n * 5 * (road.length / ((POINTS.length - 1) * 5))) - HEIGHTS[n]!)).toBeLessThan(0.6); }); });
  it('passes what was marked on the map in its order, and turns back only twice', () => {
    let last = 0, back = 0; expect(BENDS).toHaveLength(7); for (const [x, z] of BENDS) { const { s, far } = road.locate(x, z), a = road.pointAt(s - 60), b = road.pointAt(s + 60); expect(s).toBeGreaterThan(last); expect(far).toBeLessThan(8); last = s; if (a.tx * b.tx + a.tz * b.tz < -0.4) back++; } expect(back).toBe(2);
    // It flows: no more than twenty calls in almost seven kilometres.
    expect(stage.notes.length).toBeLessThan(20);
  });
  it('is bare asphalt from end to end, above the water', () => { for (const s of all(9)) for (const side of [-3.3, 0, 3.3]) { const p = road.pointAt(s, side); expect(stage.surface(p.x, p.z)).toEqual(ASPHALT); expect(stage.ice(p.x, p.z)).toBe(0); } for (const s of all(3)) for (const side of [-4.2, 0, 4.2]) { const p = road.pointAt(s, side); expect(ground.height(p.x, p.z), `${s} m`).toBeGreaterThan(1.5); } });
  it('runs along the shore of the fjord for kilometres', () => { const near = all(50).filter((s) => { for (let d = 10; d <= 150; d += 5) { const p = road.pointAt(s, -d); if (depthOf(p.x, p.z) > 0) return true; } return false; }); expect(near.length * 50).toBeGreaterThan(2500); });
  it('has mountains on mountains, without a step at any border and without an edge of water inland', () => {
    for (let u = 0; u <= 1; u += 0.01) for (const [x, z] of [[LAND.x + u * LAND.w, LAND.z], [LAND.x + u * LAND.w, LAND.z + LAND.h], [LAND.x, LAND.z + u * LAND.h], [LAND.x + LAND.w, LAND.z + u * LAND.h]] as const) expect(heightOf(x, z)).toBeCloseTo(Math.max(0, straight(MOUNTAINS, x, z)), 3);
    const { x, z, step, width, height, at } = MOUNTAINS; for (let n = 0; n < at.length; n++) { const i = n % width, j = (n - i) / width; if (i && j && i < width - 1 && j < height - 1) continue; expect(at[n]!).toBeCloseTo(straight(BEYOND, x + i * step, z + j * step), 2); }
    // They reach as far as the air lets one see.
    for (const [px, pz] of POINTS) { expect(px - BEYOND.x).toBeGreaterThan(12_000); expect(BEYOND.x + (BEYOND.width - 1) * BEYOND.step - px).toBeGreaterThan(12_000); expect(pz - BEYOND.z).toBeGreaterThan(12_000); expect(BEYOND.z + (BEYOND.height - 1) * BEYOND.step - pz).toBeGreaterThan(11_000); }
  });
  it('leaves out only water that is deep everywhere', () => { let plain = 0; for (let x = LAND.x + 7; x < LAND.x + LAND.w; x += 23) for (let z = LAND.z + 7; z < LAND.z + LAND.h; z += 23) if (openSea(x, z)) { plain++; expect(depthOf(x, z)).toBeCloseTo(openSea(x, z), 1); expect(road.locate(x, z).far).toBeGreaterThan(EDGE + 20); } expect(plain).toBeGreaterThan(500); });
  it('has a rail wherever the land drops away, and it holds a car', () => {
    let open = 0, drops = 0; for (const s of all(7)) for (const way of [-1, 1]) { const out = road.pointAt(s, way * 11), edge = road.pointAt(s, way * (EDGE - 0.3)); if (s < 20 || s > road.length - 20 || level(s) - heightOf(out.x, out.z) < 3.5) continue; drops++; if (!of('rail').some((b) => Math.hypot(b.x - edge.x, b.z - edge.z) < LOW.long)) open++; } expect(drops).toBeGreaterThan(100); expect(open / drops).toBeLessThan(0.05);
    const along = (s: number, d: number) => { const p = road.pointAt(s), q = road.pointAt(s + d); return Math.abs(p.tx * q.tx + p.tz * q.tz) > 0.98; }, rails = of('rail').filter((b) => along(b.s, 30) && along(b.s, -30));
    for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) { const b = rails[Math.floor(rails.length * u)]!, way = Math.sign(b.side); for (const [turn, speed] of [[0.25, 22], [0.7, 15]] as const) { const r = sent(b.s, way * turn, speed); for (let n = 0; n < RATE * 1.2; n++) { step(stage, r, IDLE); expect(r.side * way, `${b.s.toFixed()} m, ${speed} m/s`).toBeLessThan(EDGE + 0.4); } } }
  });
  it('has the viewpoint where it hangs: outside of the bend, out over the slope, and solid', () => {
    const [free, , , begin] = DECK; expect(Math.hypot(free![0] - begin![0], free![1] - begin![1])).toBeGreaterThan(33); expect(free![2] - heightOf(free![0], free![1])).toBeGreaterThan(4); expect(begin![2] - heightOf(begin![0], begin![1])).toBeLessThan(2.5); expect(Math.abs(begin![2] - level(road.locate(begin![0], begin![1]).s))).toBeLessThan(1.5);
    for (let k = 0; k + 1 < DECK.length; k++) { const x = (DECK[k]![0] + DECK[k + 1]![0]) / 2, z = (DECK[k]![1] + DECK[k + 1]![1]) / 2; expect(of('house').some((b) => Math.hypot(b.x - x, b.z - z) < 0.01 && b.r === VIEW.half)).toBe(true); } for (const s of all(50)) expect(stage.lost(s)).toBeLessThanOrEqual(WALL);
    for (const b of of('tree')) for (const [x, z] of DECK) expect(Math.hypot(b.x - x, b.z - z)).toBeGreaterThan(3);
  });
  it('has the houses of the settlement on dry land, clear of the road', () => { expect(HOUSES.length).toBeGreaterThan(20); for (const h of HOUSES) { expect(h.deck, `${h.x}, ${h.z}`).toBe(0); expect(h.far).toBeGreaterThanOrEqual(CLEAR); expect(h.ridge - heightOf(h.x, h.z)).toBeGreaterThan(1.5); } });
  it('has birch woods where they were measured, and none where the land is open', () => { const trees = of('tree'); expect(trees.length).toBeGreaterThan(8000); let most = 0, out = 0; for (const b of trees) { const { share } = grown(b.x, b.z); if (share <= 0) out++; most += share / trees.length; expect(b.top - ground.height(b.x, b.z)).toBeLessThan(12); } expect(most).toBeGreaterThan(0.45); expect(out / trees.length).toBeLessThan(0.002); });
  it('has lamps along the road by the fjord, and no tree or stone at them', () => { const lamps = of('lamp'), others = solid.all.filter((b) => ['tree', 'rock', 'house', 'gate', 'arrow'].includes(b.kind)); let near = Infinity; expect(lamps.length).toBeGreaterThan(50); for (const l of lamps) { expect(road.locate(l.x, l.z).far).toBeGreaterThan(EDGE + 1); for (const b of others) near = Math.min(near, Math.hypot(b.x - l.x, b.z - l.z)); } expect(near).toBeGreaterThan(0.6); });
  it('lets the river run down to the fjord and never up', () => { RIVER.forEach((p, n) => { if (n) expect(p[2]).toBeLessThanOrEqual(RIVER[n - 1]![2]); }); expect(RIVER.at(-1)![2]).toBeLessThan(2); });
  it('is driven from the lake to the shore', () => { const r = newRun(stage); while (r.finish === null && r.tick < RATE * 420) step(stage, r, autopilot(stage, r)); expect(r.finish).not.toBeNull(); expect(r.resets).toBe(0); });
});
