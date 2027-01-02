/** The real Trollstigen: that it is the road that was measured, with its eleven bends, its bridge over the waterfall, and walls that hold a car. */
import { describe, expect, it } from 'vitest';
import { autopilot } from '../src/sim/driver.ts';
import { IDLE, newRun, RATE, step } from '../src/sim/rally.ts';
import { LOW } from '../src/sim/solid.ts';
import { EDGE, RAIL, stage as stageOf, WALL } from '../src/sim/stage.ts';
import { straight } from '../src/sim/survey.ts';
import { ATTRIBUTION, BENDS, heightOf, HEIGHTS, LAND, MOUNTAINS, POINTS, RIVER } from '../src/sim/trollstigen.ts';
import { ASPHALT } from '../../../arctic-engine/sim/car.ts';

const stage = stageOf('trollstigen-rv63'), { road, ground, bed, bridges, level, solid } = stage, [from, to] = bridges[0]!, middle = (from + to) / 2, all = (every: number) => Array.from({ length: Math.floor(road.length / every) }, (_, n) => n * every);
/** A car at a place, heading so far to the right of the road, at a speed. */
function sent(s: number, turn: number, speed: number) { const r = newRun(stage), p = road.pointAt(s), yaw = Math.atan2(p.tx, p.tz) - turn; r.tick = 1; r.s = s; Object.assign(r.car, { x: p.x, z: p.z, y: ground.height(p.x, p.z) + 0.5, yaw, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed }); return r; }

describe('the real Trollstigen', () => {
  it('names where its numbers come from', () => { expect(ATTRIBUTION).toContain('Kartverket'); expect(stage.stone).toBe(true); expect(stage.sea).toBe(false); });
  it('climbs as far as the real road, and never steeper', () => { expect(road.length).toBeGreaterThan(5600); expect(road.length).toBeLessThan(5800); expect(HEIGHTS.at(-1)! - HEIGHTS[0]!).toBeGreaterThan(460); expect(HEIGHTS.at(-1)! - HEIGHTS[0]!).toBeLessThan(470); for (const s of all(5)) expect(Math.abs(level(s + 5) - level(s)) / 5).toBeLessThan(0.17); });
  it('keeps to the measured line and its heights', () => { POINTS.forEach(([x, z], n) => { const at = road.locate(x, z); expect(at.far).toBeLessThan(0.4); if (n % 20 === 0) expect(Math.abs(level(n * 5 * (road.length / ((POINTS.length - 1) * 5))) - HEIGHTS[n]!)).toBeLessThan(0.6); }); });
  it('turns back eleven times', () => {
    expect(BENDS).toHaveLength(11); let last = 0;
    for (const [x, z] of BENDS) { const near = all(2).reduce((a, b) => { const p = road.pointAt(a), q = road.pointAt(b); return Math.hypot(q.x - x, q.z - z) < Math.hypot(p.x - x, p.z - z) ? b : a; }), a = road.pointAt(near - 32), b = road.pointAt(near + 32); expect(near).toBeGreaterThan(last); last = near; expect(a.tx * b.tx + a.tz * b.tz, `bend at ${near} m`).toBeLessThan(-0.5); }
  });
  it('has its bridge in front of the waterfall, high over the river', () => {
    expect(to - from).toBeGreaterThan(25); expect(to - from).toBeLessThan(40); const p = road.pointAt(middle), near = RIVER.reduce((a, b) => (Math.hypot(b[0] - p.x, b[1] - p.z) < Math.hypot(a[0] - p.x, a[1] - p.z) ? b : a)); expect(Math.hypot(near[0] - p.x, near[1] - p.z)).toBeLessThan(9);
    expect(ground.height(p.x, p.z)).toBeCloseTo(level(middle), 1); let least = Infinity; for (let s = from; s < to; s++) { const q = road.pointAt(s); least = Math.min(least, bed.height(q.x, q.z)); } expect(level(middle) - least).toBeGreaterThan(12); expect(RIVER[0]![2] - RIVER.at(-1)![2]).toBeGreaterThan(250);
  });
  it('lets the river run down and never up', () => { RIVER.forEach((p, n) => { if (n) expect(p[2]).toBeLessThanOrEqual(RIVER[n - 1]![2]); }); });
  it('is bare asphalt from end to end', () => { for (const s of all(9)) for (const side of [-3.3, 0, 3.3]) { const p = road.pointAt(s, side); expect(stage.surface(p.x, p.z)).toEqual(ASPHALT); expect(stage.ice(p.x, p.z)).toBe(0); } });
  it('lies on the mountains around at its border, without a step', () => { for (let u = 0; u <= 1; u += 0.01) for (const [x, z] of [[LAND.x + u * LAND.w, LAND.z], [LAND.x + u * LAND.w, LAND.z + LAND.h], [LAND.x, LAND.z + u * LAND.h], [LAND.x + LAND.w, LAND.z + u * LAND.h]] as const) expect(heightOf(x, z)).toBeCloseTo(straight(MOUNTAINS, x, z), 3); });
  it('has stones or a wall wherever the land drops away, and nothing on the road', () => {
    for (const b of solid.all) if (b.kind === 'rail' || b.kind === 'guard') { const ends = [-1, 0, 1].map((u) => road.locate(b.x + b.ax * u, b.z + b.az * u).far); expect(Math.min(...ends)).toBeGreaterThan(RAIL - 0.7); }
    let open = 0, drops = 0; for (const s of all(7)) for (const way of [-1, 1]) { const out = road.pointAt(s, way * 11), edge = road.pointAt(s, way * (EDGE - 0.3)); if (s < 20 || s > road.length - 20 || (s > from - 2 && s < to + 2) || level(s) - heightOf(out.x, out.z) < 3.5 || road.locate(edge.x, edge.z).far < EDGE - 0.4) continue; drops++; if (!solid.all.some((b) => (b.kind === 'rail' || b.kind === 'guard') && Math.hypot(b.x - edge.x, b.z - edge.z) < LOW.long)) open++; }
    expect(drops).toBeGreaterThan(200); expect(open / drops).toBeLessThan(0.05);
  });
  it('has at its edge what the road register has there', () => {
    const at = (s: number, way: number) => { const b = solid.all.filter((o) => (o.kind === 'rail' || o.kind === 'guard') && o.side * way > 0 && Math.abs(o.s - s) < 3); return new Set(b.map((o) => o.made ?? 'stones')); }, scale = road.length / ((POINTS.length - 1) * 5);
    for (const [s, way, made] of [[900, 1, 'stones'], [1450, 1, 'stones'], [2100, -1, 'concrete'], [3150, 1, 'concrete'], [3322, 1, 'steel'], [3322, -1, 'steel'], [3420, 1, 'stones'], [3820, 1, 'concrete'], [4300, -1, 'stones'], [5100, 1, 'concrete']] as const) expect([...at(s * scale, way)], `${s} m`).toEqual([made]);
    expect(solid.all.filter((b) => b.made === 'pillar')).toHaveLength(4);
  });
  it('has a waterfall from the edge of the plateau down to the bridge', () => { const p = road.pointAt(middle), n = RIVER.reduce((a, b, k) => (Math.hypot(b[0] - p.x, b[1] - p.z) < Math.hypot(RIVER[a]![0] - p.x, RIVER[a]![1] - p.z) ? k : a), 0); expect(RIVER[0]![2] - RIVER[n]![2]).toBeGreaterThan(230); });
  it('lets no car through a row of guard stones', () => {
    const rows = solid.all.filter((b) => b.kind === 'guard' && !b.made && solid.all.filter((o) => o.kind === 'guard' && o.side * b.side > 0 && Math.abs(o.s - b.s) < 20).length > 20); expect(rows.length).toBeGreaterThan(300);
    for (const u of [0.15, 0.4, 0.6, 0.85]) { const b = rows[Math.floor(rows.length * u)]!, way = Math.sign(b.side); for (const [turn, speed] of [[0.25, 22], [0.7, 15]] as const) { const r = sent(b.s, way * turn, speed); for (let n = 0; n < RATE * 1.2; n++) { step(stage, r, IDLE); expect(r.side * way, `${b.s.toFixed()} m, ${speed} m/s`).toBeLessThan(EDGE + 0.6); } } }
  });
  it('holds a car that slides into a wall, on the road and on the bridge', () => {
    const walls = solid.all.filter((b) => b.kind === 'rail' && Math.abs(road.pointAt(b.s).tx * road.pointAt(b.s + 30).tx + road.pointAt(b.s).tz * road.pointAt(b.s + 30).tz) > 0.98 && Math.abs(road.pointAt(b.s).tx * road.pointAt(b.s - 30).tx + road.pointAt(b.s).tz * road.pointAt(b.s - 30).tz) > 0.98), places = [...[0.2, 0.4, 0.6, 0.8].map((u) => { const b = walls[Math.floor(walls.length * u)]!; return [b.s, Math.sign(b.side)] as const; }), [middle, -1], [middle, 1]] as const;
    for (const [s, way] of places) for (const [turn, speed] of [[0.25, 22], [0.7, 15]] as const) { const r = sent(s, way * turn, speed); for (let n = 0; n < RATE * 1.2; n++) { step(stage, r, IDLE); expect(r.side * way, `${s.toFixed()} m, ${speed} m/s`).toBeLessThan(EDGE + 0.4); } }
  });
  it('puts a car back before it has fallen far', () => { for (const s of all(50)) expect(stage.lost(s)).toBeLessThanOrEqual(WALL); });
  it('is driven from the valley to the top of the bends', () => { const r = newRun(stage); let on = false; while (r.finish === null && r.tick < RATE * 400) { step(stage, r, autopilot(stage, r)); on ||= r.s > from && r.s < to && r.car.y > level(r.s) - 0.2; } expect(on).toBe(true); expect(r.finish).not.toBeNull(); expect(r.resets).toBe(0); });
});
