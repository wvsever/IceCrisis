/** The real E10 at Hamnøy and Reine: that it is the one that was measured, that one drives over its bridges, and that its houses stand where they are seen. */
import { describe, expect, it } from 'vitest';
import { autopilot } from '../src/sim/driver.ts';
import { APRON, CLEAR } from '../src/sim/found.ts';
import { ATTRIBUTION, BRIDGES, depthOf, FLOATS, FOOTBRIDGES, FRONTS, heightOf, HOUSES, joint, LAND, measured, openSea, PEAKS, planks, quayAt, QUAYS, RACKS, TREES } from '../src/sim/hamnoy.ts';
import { IDLE, newRun, RATE, step } from '../src/sim/rally.ts';
import { stage as stageOf } from '../src/sim/stage.ts';
import { onMesh } from '../src/sim/survey.ts';

const stage = stageOf('hamnoy'), { road, ground, bed, bridges, level, solid } = stage, walls = solid.all.filter((b) => b.kind === 'house');
/** How far a place lies outside of a house or its deck, below zero inside. */
const outside = (h: (typeof HOUSES)[number], x: number, z: number, more = 0) => { const c = Math.cos(h.turn), s = Math.sin(h.turn), dx = x - h.x, dz = z - h.z, out = (h.deck ? APRON : 0) + more; return Math.max(Math.abs(dx * c + dz * s) - h.w / 2, Math.abs(dz * c - dx * s) - h.d / 2) - out; };

describe('Hamnøy', () => {
  it('names where its numbers come from', () => { expect(ATTRIBUTION).toContain('Kartverket'); expect(stage.credit).toBe(ATTRIBUTION); });
  it('is as long as the real road, and never steep', () => { expect(road.length).toBeGreaterThan(5290); expect(road.length).toBeLessThan(5330); for (let s = 0; s < road.length; s += 5) { expect(level(s)).toBeGreaterThan(2.3); expect(level(s)).toBeLessThan(23.5); expect(Math.abs(level(s + 5) - level(s)) / 5).toBeLessThan(0.11); } });
  it('goes over four bridges, two of them long and high, with the sea below', () => {
    expect(bridges).toHaveLength(BRIDGES.length); expect(BRIDGES).toHaveLength(4); const [hamnoy, , sakrisoy] = bridges; for (const [a, b] of [hamnoy!, sakrisoy!]) { expect(b - a).toBeGreaterThan(235); expect(b - a).toBeLessThan(255); const s = (a + b) / 2, p = road.pointAt(s); expect(level(s)).toBeGreaterThan(13); expect(bed.height(p.x, p.z)).toBeLessThan(0); expect(ground.height(p.x, p.z)).toBeCloseTo(level(s), 1); }
    for (const s0 of bridges.flat()) for (const side of [-2.4, 0, 2.4]) for (let s = s0 - 6; s < s0 + 6; s += 0.25) { const a = road.pointAt(s, side), b = road.pointAt(s + 0.25, side); expect(Math.abs(ground.height(a.x, a.z) - ground.height(b.x, b.z))).toBeLessThan(0.09); }
  });
  it('is bare asphalt from end to end', () => { expect(stage.paved).toBe(true); for (let s = 0; s <= road.length; s += 9) for (const side of [-3.3, 0, 3.3]) { const p = road.pointAt(s, side); expect(stage.ice(p.x, p.z)).toBe(0); expect(stage.surface(p.x, p.z).grip).toBeGreaterThan(0.9); } });
  it('has the land as it was measured, islands in the sea, and joins the peaks at its border', () => {
    let sea = 0, land = 0, off = 0, n = 0; for (let z = LAND.z + 60; z < LAND.z + LAND.h - 60; z += 31) for (let x = LAND.x + 60; x < LAND.x + LAND.w - 60; x += 31) { const h = heightOf(x, z), d = depthOf(x, z); expect(Math.min(h, d)).toBe(0); if (h > 0) land++; else sea++; if (h > 1) { off += Math.abs(h - measured(x, z)); n++; } if (openSea(x, z)) { expect(h).toBe(0); expect(d).toBeGreaterThan(8.9); expect(road.locate(x, z).far).toBeGreaterThan(60); } }
    expect(sea).toBeGreaterThan(land); expect(land / (land + sea)).toBeGreaterThan(0.2); expect(off / n).toBeLessThan(0.6);
    for (let d = 0; d <= 1; d += 0.02) for (const [x, z] of [[LAND.x + d * LAND.w, LAND.z], [LAND.x, LAND.z + d * LAND.h], [LAND.x + LAND.w, LAND.z + d * LAND.h]] as const) { const gap = onMesh(PEAKS, x, z) - (heightOf(x, z) - depthOf(x, z)); if (joint(x, z) >= 0) expect(gap).toBeCloseTo(0, 3); else { expect(gap).toBeGreaterThan(0); expect(gap).toBeLessThanOrEqual(2.5); } }
  });
  it('has peaks as high as the real ones straight behind the road', () => { let top = 0; for (const y of PEAKS.at) top = Math.max(top, y); expect(top).toBeGreaterThan(700); expect(top).toBeLessThan(1050); expect((LAND.x - PEAKS.x) % PEAKS.step).toBe(0); expect((LAND.z - PEAKS.z) % PEAKS.step).toBe(0); });
  it('keeps its own land wherever a car can get', () => { for (let s = 0; s < road.length; s += 5) for (const side of [-35, 0, 35]) { const p = road.pointAt(s, side); expect(joint(p.x, p.z), `${s} ${side}`).toBeGreaterThan(0); } });
  it('has the quays of the survey over the water', () => {
    expect(QUAYS.length).toBeGreaterThan(20); for (const { y, ring } of QUAYS) { expect(ring.length).toBeGreaterThan(2); expect(y).toBeGreaterThan(1.9); expect(y).toBeLessThan(5); }
    for (const { y, ring } of [...QUAYS, ...FRONTS]) { const x = ring.reduce((t, p) => t + p[0], 0) / ring.length, z = ring.reduce((t, p) => t + p[1], 0) / ring.length; if (planks(x, z)) expect(ground.height(x, z)).toBeGreaterThanOrEqual(y - 0.01); }
  });
  // Keep the original survey grid intact, but divide it into four independent
  // tests to avoid timing out a single CPU-heavy assertion group on hosted CI.
  const quayColumns: number[] = [];
  for (let x = LAND.x + 50; x < LAND.x + LAND.w - 50; x += 43) quayColumns.push(x);
  for (let band = 0; band < 4; band++) {
    it(`keeps the original sea depth beside the quays (band ${band + 1})`, () => {
      for (const x of quayColumns.slice(Math.floor(band * quayColumns.length / 4), Math.floor((band + 1) * quayColumns.length / 4))) for (let z = LAND.z + 50; z < LAND.z + LAND.h - 50; z += 43) if (!planks(x, z) && road.locate(x, z).far > 8) expect(ground.height(x, z)).toBe(bed.height(x, z));
    });
  }
  it('a car stands on the surveyed quay planks without sinking', () => {
    // One that is left standing over the water on the nearest such quay does not sink.
    let spot: readonly [number, number] | null = null, near = 30; for (const { ring } of QUAYS) { const ax = ring.reduce((t, p) => t + p[0], 0) / ring.length, az = ring.reduce((t, p) => t + p[1], 0) / ring.length; for (const [x, z] of ring) for (const u of [0.3, 0.5, 0.7]) { const px = x + (ax - x) * u, pz = z + (az - z) * u, { far } = road.locate(px, pz); if (far < near && [[2.6, 2.6], [-2.6, 2.6], [2.6, -2.6], [-2.6, -2.6]].every(([a, b]) => planks(px + a!, pz + b!)) && planks(px, pz) > bed.height(px, pz) + 0.4) { near = far; spot = [px, pz]; } } }
    expect(spot).not.toBeNull(); const r = newRun(stage), [x, z] = spot!; r.tick = 1; r.s = road.locate(x, z).s; Object.assign(r.car, { x, z, y: ground.height(x, z) + 0.6, vx: 0, vz: 0 }); for (let n = 0; n < RATE * 3; n++) step(stage, r, { ...IDLE, brake: 1, hand: true }); expect(r.resets).toBe(0); expect(r.wet).toBe(0); expect(r.car.y).toBeGreaterThan(planks(x, z));
    for (const { from, to } of [...FOOTBRIDGES, ...FLOATS]) { let wet = 0; for (let k = 0; k <= 10; k++) { const x = from[0] + ((to[0] - from[0]) * k) / 10, z = from[1] + ((to[1] - from[1]) * k) / 10; expect(road.locate(x, z).far).toBeGreaterThan(26); if (depthOf(x, z) > 0) wet++; } expect(wet).toBeGreaterThan(3); }
  });
  it('has the hall beside the road near 3.84 km on the ground, and no house on posts with dry land under it', () => { const hall = HOUSES.find((h) => h.w > 17 && Math.abs(road.locate(h.x, h.z).s - 3885) < 30 && h.far < 60); expect(hall?.deck).toBe(0); for (const h of HOUSES) if (h.deck) { const c = Math.cos(h.turn), s = Math.sin(h.turn); expect([[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].some(([a, b]) => heightOf(h.x + (c * a! * h.w - s * b! * h.d) / 2, h.z + (s * a! * h.w + c * b! * h.d) / 2) < 0.9)).toBe(true); expect(quayAt(h.x, h.z)).toBe(0); } });
  it('has hundreds of houses, many on posts over the water, and none on the road', () => { expect(HOUSES.length).toBeGreaterThan(250); expect(HOUSES.filter((h) => h.deck).length).toBeGreaterThan(40); for (const h of HOUSES) { expect(h.ridge).toBeGreaterThanOrEqual(h.eaves); for (let s = Math.max(0, road.locate(h.x, h.z).s - 40); s < road.locate(h.x, h.z).s + 40; s += 2) { const p = road.pointAt(s); expect(outside(h, p.x, p.z)).toBeGreaterThan(CLEAR * 0.7 - 0.6); } } });
  it('stops a car at every wall that it can reach, where the wall is seen', () => {
    for (const h of HOUSES) if (h.far < 30) expect(walls.some((b) => Math.hypot(b.x - h.x, b.z - h.z) < Math.max(h.w, h.d))).toBe(true);
    for (const b of walls) for (const t of [-1, 0, 1]) { const x = b.x + b.ax * t, z = b.z + b.az * t; expect(Math.min(...HOUSES.map((h) => Math.abs(outside(h, x, z) + b.r)))).toBeLessThan(0.1); }
    // A car at speed against the nearest house on land: it does not get in.
    const h = HOUSES.filter((o) => !o.deck).reduce((a, b) => (b.far < a.far ? b : a)), { s } = road.locate(h.x, h.z), p = road.pointAt(s), yaw = Math.atan2(h.x - p.x, h.z - p.z), r = newRun(stage); r.tick = 1; r.s = s; Object.assign(r.car, { x: p.x, z: p.z, y: ground.height(p.x, p.z) + 0.5, yaw, vx: Math.sin(yaw) * 28, vz: Math.cos(yaw) * 28 });
    let hard = 0; for (let n = 0; n < RATE * 2; n++) { step(stage, r, { ...IDLE, gas: 1 }); hard = Math.max(hard, r.blow?.body.kind === 'house' ? r.blow.hard : 0); expect(outside(h, r.car.x, r.car.z)).toBeGreaterThan(0.3); } expect(hard).toBeGreaterThan(5);
  });
  it('has the racks and the trees of the survey on land and beside the road', () => { const racks = solid.all.filter((b) => b.kind === 'rack'), trees = solid.all.filter((b) => b.kind === 'tree'); expect(racks.length).toBeGreaterThan(80); expect(racks.length).toBeLessThanOrEqual(RACKS.length); expect(trees.length).toBeGreaterThan(1000); expect(trees.length).toBeLessThanOrEqual(TREES.length); for (const b of [...racks, ...trees]) expect(heightOf(b.x, b.z), `${b.kind} at ${b.s.toFixed()}`).toBeGreaterThan(0); });
  it('is driven to its end over every bridge without being put back', () => { const r = newRun(stage), on = new Set<number>(); while (r.finish === null && r.tick < RATE * 400) { step(stage, r, autopilot(stage, r)); bridges.forEach(([a, b], n) => { if (r.s > a && r.s < b && r.car.y > level(r.s) - 0.2) on.add(n); }); } expect(r.finish).not.toBeNull(); expect(on.size).toBe(4); expect(r.resets).toBe(0); });
});
