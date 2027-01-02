/** The real Ørnevegen: that it is the road that was measured, down its eleven bends to the shore, with the fjord and what stands around it in their places. */
import { describe, expect, it } from 'vitest';
import { autopilot } from '../src/sim/driver.ts';
import { ATTRIBUTION, BENDS, BEYOND, CLIFF, depthOf, FALLS, GRANDE, heightOf, HEIGHTS, HOUSES, LAND, MOUNTAINS, POINTS, RIVER, VIEWPOINT } from '../src/sim/ornevegen.ts';
import { IDLE, newRun, RATE, step } from '../src/sim/rally.ts';
import { LOW } from '../src/sim/solid.ts';
import { EDGE, stage as stageOf, WALL } from '../src/sim/stage.ts';
import { onMesh, straight } from '../src/sim/survey.ts';
import { GEIRANGER } from '../src/view/ferry.ts';
import { ASPHALT } from '../../../arctic-engine/sim/car.ts';

const stage = stageOf('ornevegen'), { road, ground, level, solid } = stage, all = (every: number) => Array.from({ length: Math.floor(road.length / every) }, (_, n) => n * every);
/** A car at a place, heading so far to the right of the road, at a speed. */
function sent(s: number, turn: number, speed: number) { const r = newRun(stage), p = road.pointAt(s), yaw = Math.atan2(p.tx, p.tz) - turn; r.tick = 1; r.s = s; Object.assign(r.car, { x: p.x, z: p.z, y: ground.height(p.x, p.z) + 0.5, yaw, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed }); return r; }

describe('the real Ørnevegen', () => {
  it('names where its numbers come from', () => { expect(ATTRIBUTION).toContain('Kartverket'); expect(stage.stone).toBe(true); expect(stage.bridges).toHaveLength(0); });
  it('comes down as far as the real road, and never steeper', () => { expect(road.length).toBeGreaterThan(6450); expect(road.length).toBeLessThan(6600); expect(HEIGHTS[0]! - HEIGHTS.at(-1)!).toBeGreaterThan(580); expect(HEIGHTS[0]! - HEIGHTS.at(-1)!).toBeLessThan(595); for (const s of all(5)) expect(Math.abs(level(s + 5) - level(s)) / 5).toBeLessThan(0.14); });
  it('keeps to the measured line and its heights', () => { POINTS.forEach(([x, z], n) => { expect(road.locate(x, z).far).toBeLessThan(0.4); if (n % 20 === 0) expect(Math.abs(level(n * 5 * (road.length / ((POINTS.length - 1) * 5))) - HEIGHTS[n]!)).toBeLessThan(0.6); }); });
  it('turns back eleven times, each bend lower than the one before', () => {
    expect(BENDS).toHaveLength(11); let last = 0, high = Infinity;
    for (const [x, z] of BENDS) { const near = all(2).reduce((a, b) => { const p = road.pointAt(a), q = road.pointAt(b); return Math.hypot(q.x - x, q.z - z) < Math.hypot(p.x - x, p.z - z) ? b : a; }), a = road.pointAt(near - 45), b = road.pointAt(near + 45); expect(near).toBeGreaterThan(last); expect(level(near)).toBeLessThan(high); last = near; high = level(near); expect(a.tx * b.tx + a.tz * b.tz, `bend at ${near} m`).toBeLessThan(-0.4); }
  });
  it('is bare asphalt from end to end', () => { for (const s of all(9)) for (const side of [-3.3, 0, 3.3]) { const p = road.pointAt(s, side); expect(stage.surface(p.x, p.z)).toEqual(ASPHALT); expect(stage.ice(p.x, p.z)).toBe(0); } });
  it('ends on the road by the shore, above the water', () => { const p = road.pointAt(stage.finish); expect(level(stage.finish)).toBeGreaterThan(3); expect(level(stage.finish)).toBeLessThan(10); let wet = Infinity; for (let u = -60; u <= 60; u += 3) for (let v = -60; v <= 60; v += 3) if (depthOf(p.x + u, p.z + v) > 0) wet = Math.min(wet, Math.hypot(u, v)); expect(wet).toBeGreaterThan(EDGE); expect(wet).toBeLessThan(45); });
  it('has no water on the road anywhere', () => { for (const s of all(3)) for (const side of [-EDGE, 0, EDGE]) { const p = road.pointAt(s, side); expect(depthOf(p.x, p.z), `${s} m`).toBe(0); } });
  it('lies on the mountains around at its border, without a step', () => { for (let u = 0; u <= 1; u += 0.01) for (const [x, z] of [[LAND.x + u * LAND.w, LAND.z], [LAND.x + u * LAND.w, LAND.z + LAND.h], [LAND.x, LAND.z + u * LAND.h], [LAND.x + LAND.w, LAND.z + u * LAND.h]] as const) expect(heightOf(x, z)).toBeCloseTo(Math.max(0, straight(MOUNTAINS, x, z)), 3); });
  it('has a low wall wherever the land drops away', () => {
    let open = 0, drops = 0; for (const s of all(7)) for (const way of [-1, 1]) { const out = road.pointAt(s, way * 11), edge = road.pointAt(s, way * (EDGE - 0.3)); if (s < 20 || s > road.length - 20 || level(s) - heightOf(out.x, out.z) < 3.5 || road.locate(edge.x, edge.z).far < EDGE - 0.4) continue; drops++; if (!solid.all.some((b) => b.kind === 'rail' && Math.hypot(b.x - edge.x, b.z - edge.z) < LOW.long)) open++; }
    expect(drops).toBeGreaterThan(200); expect(open / drops).toBeLessThan(0.05);
  });
  it('holds a car that slides into a wall', () => {
    const along = (s: number, d: number) => { const p = road.pointAt(s), q = road.pointAt(s + d); return Math.abs(p.tx * q.tx + p.tz * q.tz) > 0.98; }, walls = solid.all.filter((b) => b.kind === 'rail' && along(b.s, 30) && along(b.s, -30));
    for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) { const b = walls[Math.floor(walls.length * u)]!, way = Math.sign(b.side); for (const [turn, speed] of [[0.25, 22], [0.7, 15]] as const) { const r = sent(b.s, way * turn, speed); for (let n = 0; n < RATE * 1.2; n++) { step(stage, r, IDLE); expect(r.side * way, `${b.s.toFixed()} m, ${speed} m/s`).toBeLessThan(EDGE + 0.4); } } }
  });
  it('puts a car back before it has fallen far, and before it gets to the viewpoint', () => { for (const s of all(50)) expect(stage.lost(s)).toBeLessThanOrEqual(WALL); const { x, z, long, deep } = VIEWPOINT; for (let u = -1; u <= 1; u += 0.1) for (let v = -1; v <= 1; v += 0.1) expect(road.locate(x + u * long, z + v * deep).far).toBeGreaterThan(WALL); });
  it('lets the river and the waterfalls run down and never up, and the falls into the fjord', () => { for (const way of [RIVER, ...FALLS.map((f) => f.way)]) way.forEach((p, n) => { if (n) expect(p[2]).toBeLessThanOrEqual(way[n - 1]![2]); }); for (const { way } of FALLS) { expect(way.at(-1)![2]).toBeLessThan(10); expect(way[0]![2]).toBeGreaterThan(390); } });
  it('has the Seven Sisters across the water and the village at the head of the fjord', () => { const sisters = FALLS.slice(-7); expect(FALLS).toHaveLength(11); for (const { way } of sisters) expect(Math.hypot(way[0]![0] + 4600, way[0]![1] - 1350)).toBeLessThan(250); expect(HOUSES.length).toBeGreaterThan(80); for (const h of HOUSES) { expect(h.z).toBeGreaterThan(1800); expect(h.high).toBeLessThan(25); } });
  it('closes the end of the fjord with mountains', () => {
    // From Ørnesvingen, all the way across where the map of the nearer mountains ends, land rises over the horizon.
    const eye = road.pointAt(873), up = level(873) + 3; for (let a = -0.5; a <= 0.5; a += 0.05) { let most = -Infinity; for (let d = 1000; d < 12_000; d += 50) { const x = eye.x - Math.cos(a) * d, z = eye.z + Math.sin(a) * d, near = x > MOUNTAINS.x && z > MOUNTAINS.z && z < MOUNTAINS.z + (MOUNTAINS.height - 1) * MOUNTAINS.step; most = Math.max(most, (straight(near ? MOUNTAINS : BEYOND, x, z) - up) / d); } expect(most, `${a.toFixed(2)}`).toBeGreaterThan(0.01); }
  });
  it('has the same mountains near and far', () => { let off = 0, many = 0; for (let x = -5500; x < 5000; x += 450) for (let z = -2000; z < 8000; z += 450) { off += Math.abs(straight(MOUNTAINS, x, z) - straight(BEYOND, x, z)); many++; } expect(off / many).toBeLessThan(40); for (let u = 0; u < CLIFF.width; u += 6) for (const [x, z] of [[CLIFF.x + u * CLIFF.step, CLIFF.z], [CLIFF.x, CLIFF.z + u * CLIFF.step]] as const) expect(straight(CLIFF, x, z)).toBeCloseTo(onMesh(MOUNTAINS, x, z), 1); });
  it('lets the Seven Sisters fall over a cliff, in sight of Ørnesvingen', () => { for (const { way } of FALLS.slice(-7)) expect(Math.max(...way.map((p, n) => (n > 3 ? way[n - 4]![2] - p[2] : 0)))).toBeGreaterThan(110); });
  it('has houses at Grande that stand on land, out of reach and clear of trees', () => { expect(GRANDE.length).toBeGreaterThan(20); for (const h of GRANDE) { const y = heightOf(h.x, h.z); expect(y).toBeGreaterThan(0.5); expect(h.ridge - y).toBeGreaterThan(1.5); expect(h.ridge - y).toBeLessThan(14); expect(road.locate(h.x, h.z).far - Math.hypot(h.w, h.d) / 2).toBeGreaterThan(WALL); for (const b of solid.all) if (b.kind === 'tree' || b.kind === 'rock') expect(Math.hypot(b.x - h.x, b.z - h.z)).toBeGreaterThan(Math.min(h.w, h.d) / 2); } });
  it('leaves the ferry enough water on its way', () => { for (let s = 0; s < GEIRANGER.length; s += 20) for (const side of [-40, 0, 40]) { const p = GEIRANGER.pointAt(s, side); expect(straight(MOUNTAINS, p.x, p.z), `${s} m, ${side} m to the side`).toBeLessThan(-1); } });
  it('is driven from the top to the shore', () => { const r = newRun(stage); while (r.finish === null && r.tick < RATE * 420) step(stage, r, autopilot(stage, r)); expect(r.finish).not.toBeNull(); expect(r.resets).toBe(0); });
});
