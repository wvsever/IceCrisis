/** The real road over Sognefjellet: that it is the road that was measured, that its walls of snow stand where they are seen and hold a car, and that no snow lies on the asphalt. */
import { describe, expect, it } from 'vitest';
import { ASPHALT, LOOSE } from '../../../arctic-engine/sim/car.ts';
import { autopilot } from '../src/sim/driver.ts';
import { IDLE, newRun, RATE, step } from '../src/sim/rally.ts';
import { MOST } from '../src/sim/snow-walls.ts';
import { ATTRIBUTION, heathAt, heightOf, HEIGHTS, LAND, LODGE, MOUNTAINS, PEAKS, POINTS } from '../src/sim/sognefjellet.ts';
import { EDGE, stage as stageOf, TAR, WET } from '../src/sim/stage.ts';
import { onMesh, straight } from '../src/sim/survey.ts';

const stage = stageOf('sognefjellet'), { road, ground, level, solid } = stage, walls = stage.walls!, all = (every: number) => Array.from({ length: Math.floor(road.length / every) }, (_, n) => n * every), snow = solid.all.filter((b) => b.kind === 'snow');
/** A car at a place, heading so far to the right of the road, at a speed. */
function sent(s: number, turn: number, speed: number) { const r = newRun(stage), p = road.pointAt(s), yaw = Math.atan2(p.tx, p.tz) - turn; r.tick = 1; r.s = s; Object.assign(r.car, { x: p.x, z: p.z, y: ground.height(p.x, p.z) + 0.5, yaw, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed }); return r; }

describe('the real Sognefjellet', () => {
  it('names where its numbers come from', () => { expect(ATTRIBUTION).toContain('Kartverket'); expect(stage.credit).toBe(ATTRIBUTION); });
  it('keeps to the measured line and its heights, and is never steeper than the real road', () => { expect(road.length).toBeGreaterThan(6600); expect(road.length).toBeLessThan(6700); expect(Math.max(...HEIGHTS)).toBeLessThan(121); POINTS.forEach(([x, z]) => expect(road.locate(x, z).far).toBeLessThan(0.4)); for (const s of all(5)) expect(Math.abs(level(s + 5) - level(s)) / 5).toBeLessThan(0.13); });
  it('has no snow or ice on its asphalt, only melt water, which holds a little less', () => {
    let wet = 0, many = 0; for (const s of all(9)) for (const side of [-3.6, -1.5, 0, 1.5, 3.6]) { const p = road.pointAt(s, side), on = stage.surface(p.x, p.z); many++; if (on.grip < (ASPHALT.grip + WET.grip) / 2) wet++; expect(on.grip).toBeGreaterThanOrEqual(WET.grip); expect(on.drag).toBeLessThan(0.02); expect(stage.ice(p.x, p.z)).toBe(0); expect(Math.abs(ground.height(p.x, p.z) - level(s))).toBeLessThan(0.45); }
    expect(wet / many).toBeGreaterThan(0.1); expect(wet / many).toBeLessThan(0.45);
  });
  it('has walls on much of its length, nearly four metres high where they are highest', () => { for (const way of [-1, 1]) { const high = all(4).map((s) => walls.high(s, way)), many = high.filter((h) => h > 0).length / high.length; expect(many).toBeGreaterThan(0.35); expect(many).toBeLessThan(0.9); expect(Math.max(...high)).toBeGreaterThan(3.4); expect(Math.max(...high)).toBeLessThanOrEqual(MOST); } });
  it('keeps them off the asphalt, and clear of the gates and the lodge', () => {
    for (const s of all(3)) for (const way of [-1, 1]) expect(walls.face(s, way)).toBeGreaterThan(TAR + 0.7);
    for (const s of [stage.start, ...stage.splits, stage.finish]) for (const way of [-1, 1]) expect(walls.high(s, way)).toBe(0);
    for (const h of LODGE) { const { s, side } = road.locate(h.x, h.z); expect(walls.high(s, side)).toBe(0); }
  });
  it('is hit where it is seen: every wall has its body at its foot, and no body stands without a wall', () => {
    for (const s of all(5)) for (const way of [-1, 1]) { const h = walls.high(s, way); if (h < 0.9) continue; const p = road.pointAt(s, way * walls.face(s, way)), off = Math.min(...solid.near(p.x, p.z).filter((b) => b.kind === 'snow').map((b) => { const l = b.ax ** 2 + b.az ** 2, t = Math.max(-1, Math.min(1, ((p.x - b.x) * b.ax + (p.z - b.z) * b.az) / l)); return Math.abs(Math.hypot(p.x - b.x - b.ax * t, p.z - b.z - b.az * t) - b.r); })); expect(off, `${s} m`).toBeLessThan(0.12); }
    for (const b of snow) { expect(Math.max(walls.high(b.s - 1.5, b.side), walls.high(b.s + 1.5, b.side))).toBeGreaterThan(0); expect(b.top - level(b.s)).toBeLessThanOrEqual(MOST + 0.01); }
  });
  it('holds a car that slides into a wall, and lets one out where there is none', () => {
    const high = all(40).flatMap((s) => [-1, 1].filter((way) => [0, 15, 30, 45].every((d) => walls.high(s + d, way) > 1.2) && Math.abs(road.bend(s + 20)) < 0.004).map((way) => [s, way] as const)); expect(high.length).toBeGreaterThan(20);
    for (const [s, way] of high.filter((_, n) => n % 6 === 0)) for (const [turn, speed] of [[0.25, 24], [0.9, 14]] as const) { const r = sent(s, way * turn, speed); let hit = false; for (let n = 0; n < RATE * 1.2; n++) { step(stage, r, IDLE); hit ||= r.blow?.body.kind === 'snow'; expect(r.side * way, `${s} m, ${speed} m/s`).toBeLessThan(EDGE + 0.5); } expect(hit).toBe(true); }
    const s = all(20).find((v) => v > 300 && [0, 10, 20, 30].every((d) => walls.high(v + d, 1) === 0))!, r = sent(s, 0.7, 14); let far = 0; for (let n = 0; n < RATE; n++) { step(stage, r, IDLE); far = Math.max(far, r.side); } expect(far).toBeGreaterThan(EDGE + 1);
  });
  it('has land behind a wall that is as high as its edge', () => { for (const s of all(11)) for (const way of [-1, 1]) if (Math.min(walls.high(s - 3, way), walls.high(s, way), walls.high(s + 3, way)) > 1) { const p = road.pointAt(s, way * (walls.face(s, way) + 4.4)); if (road.locate(p.x, p.z).far > walls.face(s, way) + 4) expect(Math.abs(ground.height(p.x, p.z) - level(s) - walls.high(s, way)), `${s} m`).toBeLessThan(0.9); } });
  it('has heath where the snow is gone, which brakes less than deep snow', () => { let open = 0, many = 0; for (let x = LAND.x + 60; x < LAND.x + LAND.w - 60; x += 23) for (let z = LAND.z + 60; z < LAND.z + LAND.h - 60; z += 29) { many++; if (heathAt(x, z) > 0.5) { open++; if (stage.heath!(x, z) > 0.5 && road.locate(x, z).far > EDGE + 2) expect(stage.surface(x, z).drag).toBeLessThan((LOOSE.drag + 0.3) / 2 + 0.01); } } expect(open / many).toBeGreaterThan(0.08); expect(open / many).toBeLessThan(0.35); });
  it('lies on the mountains around at its border, and the finer peaks do too', () => {
    for (let u = 0; u <= 1; u += 0.01) for (const [x, z] of [[LAND.x + u * LAND.w, LAND.z], [LAND.x + u * LAND.w, LAND.z + LAND.h], [LAND.x, LAND.z + u * LAND.h], [LAND.x + LAND.w, LAND.z + u * LAND.h]] as const) expect(heightOf(x, z)).toBeCloseTo(straight(MOUNTAINS, x, z), 3);
    const w = (PEAKS.width - 1) * PEAKS.step; for (let x = 0; x <= w; x += PEAKS.step) expect(onMesh(PEAKS, PEAKS.x + x, PEAKS.z)).toBeCloseTo(onMesh(MOUNTAINS, PEAKS.x + x, PEAKS.z), 0); expect(Math.max(...PEAKS.at)).toBeGreaterThan(880);
  });
  it('lets a car slide along a wall, without catching on its pieces', () => {
    const r = newRun(stage), p = stage.road.pointAt(800), yaw = Math.atan2(p.tx, p.tz) + 0.25; Object.assign(r.car, { x: p.x, z: p.z, y: stage.level(800) + 0.5, yaw, vx: Math.sin(yaw) * 22, vz: Math.cos(yaw) * 22 }); r.s = 800; r.tick = 1; let hit = false;
    for (let n = 0; n < 150; n++) { step(stage, r, { ...autopilot(stage, r), wheel: 0.2, brake: 0, gas: 0.6 }); hit ||= r.blow?.body.kind === 'snow'; } expect(hit).toBe(true); expect(Math.hypot(r.car.vx, r.car.vz)).toBeGreaterThan(15); expect(r.car.harm.body).toBeLessThan(0.4);
  });
});
