/** The stage through the mountain: its tunnel is free, its walls hold, and nobody gets ahead by going around the pillar the wrong way. */
import { describe, expect, it } from 'vitest';
import { autopilot } from '../src/sim/driver.ts';
import { IDLE, newRun, PENALTY, step, type Run } from '../src/sim/rally.ts';
import { HUNG, LANE, OFF, stage as stageOf } from '../src/sim/stage.ts';
import { ferry, FJORD } from '../src/view/ferry.ts';
import { HANG } from '../src/view/hanging.ts';
import { CAVE, KERB } from '../src/sim/vallavik.ts';
import { newCar, RALLY_CAR } from '../../../arctic-engine/sim/car.ts';

const stage = stageOf('vallavik'), { road, solid } = stage, tunnel = stage.tunnel!;
const at = (s: number, yaw: number, speed: number): Run => { const p = road.pointAt(s), r = newRun(stage), car = newCar(RALLY_CAR, stage.ground, p.x, p.z, yaw); Object.assign(car, { vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed }); return Object.assign(r, { car, s, tick: 1 }); };
describe('the tunnel of Vallavik', () => {
  it('goes three quarters around the pillar, which stays to the left', () => {
    let turned = 0, last: number | null = null; for (let s = tunnel.from; s < tunnel.to; s += 1) { const p = road.pointAt(s), dx = p.x - CAVE.x, dz = p.z - CAVE.z, r = Math.hypot(dx, dz); if (r > CAVE.r) continue; expect(r).toBeGreaterThan(CAVE.foot + 5); const a = Math.atan2(dz, dx); if (last !== null) turned += Math.atan2(Math.sin(a - last), Math.cos(a - last)); last = a; expect(road.locate(CAVE.x, CAVE.z, s, 3).side).toBeLessThan(0); }
    expect(-turned).toBeGreaterThan(Math.PI * 1.1);
  });
  it('is free and level across, without snow, trees or poles', () => {
    for (let s = tunnel.from + 1; s < tunnel.to - 1; s += 3) for (const side of [-LANE, 0, LANE]) { const p = road.pointAt(s, side); expect(tunnel.dug(p.x, p.z)).toBeLessThan(-1); expect(Math.abs(stage.ground.height(p.x, p.z) - stage.level(s))).toBeLessThan(0.15); expect(stage.ice(p.x, p.z)).toBe(0); }
    for (const b of solid.all) if (b.s > tunnel.from && b.s < tunnel.to && b.kind !== 'wall') expect(tunnel.dug(b.x, b.z)).toBeGreaterThan(9);
  });
  it('lies under the mountain', () => { for (let s = tunnel.from + 25; s < tunnel.to - 25; s += 5) { const p = road.pointAt(s); expect(stage.over(p.x, p.z) - stage.level(s)).toBeGreaterThan(9); } });
  it('holds a car at full speed, wherever it goes', () => {
    for (let s = tunnel.from + 12; s < tunnel.to - 12; s += 23) for (const turn of [-1.3, -0.5, 0.5, 1.3]) { const p = road.pointAt(s), r = at(s, Math.atan2(p.tx, p.tz) + turn, 34); for (let n = 0; n < 75; n++) { step(stage, r, { ...IDLE, gas: 1 }); if (r.resets || r.s < tunnel.from + 1 || r.s > tunnel.to - 1) break; expect(tunnel.dug(r.car.x, r.car.z), `${s} ${turn}`).toBeLessThan(0.3); } }
  });
  it('puts a car back that goes around the pillar the wrong way', () => {
    let from = tunnel.from; while (road.pointAt(from).x < -7) from++; const r = at(from, 0, 0), wrong = [[30, 62], [38, 62], [44, 50], [56, 41], [61, 28], [62, 5], [63, -30]] as const; let k = 0; const p = road.pointAt(from); r.car = newCar(RALLY_CAR, stage.ground, p.x, p.z, Math.atan2(p.tx, p.tz)); r.s = from;
    for (let n = 0; n < 60 * 25 && !r.resets; n++) { const [x, z] = wrong[k]!, { car } = r, dx = x - car.x, dz = z - car.z; if (Math.hypot(dx, dz) < 4) k = Math.min(k + 1, wrong.length - 1); const off = Math.atan2(dx, dz) - car.yaw, o = Math.atan2(Math.sin(off), Math.cos(off)), v = Math.hypot(car.vx, car.vz); step(stage, r, { ...IDLE, wheel: Math.max(-1, Math.min(1, -o * 2)), gas: v < 9 ? 0.6 : 0 }); }
    expect(k).toBeGreaterThan(3); expect(r.resets).toBe(1); expect(r.added).toBe(PENALTY); expect(r.car.z).toBeGreaterThan(CAVE.z - 12);
  });
  it('leads straight onto a bridge high over open water, under which a ferry fits', () => {
    const [a, b] = stage.bridges[0]!; expect(a - tunnel.to).toBeLessThan(25); expect(stage.sea).toBe(true); for (let s = a + 30; s < b - 30; s += 5) { const p = road.pointAt(s); expect(stage.ground.height(p.x, p.z)).toBeCloseTo(stage.level(s), 1); }
    const { paint } = ferry(); paint.computeBoundingBox(); let passes = 0;
    for (let d = 0; d < FJORD.length; d += 4) for (const side of [-34, 0, 34]) { const q = FJORD.pointAt(d, side); if (Math.abs(q.x) < 480) expect(stage.bed.height(q.x, q.z)).toBeLessThan(-4); const on = road.locate(q.x, q.z); if (on.far < 12 && on.s > a && on.s < b) { passes++; expect(stage.level(on.s) - 3.2).toBeGreaterThan(paint.boundingBox!.max.y + 2); } } expect(passes).toBeGreaterThan(0);
  });
  it('puts a car back that gets over the railing, before it goes under the bridge', () => { const [a, b] = stage.bridges[0]!, s = (a + b) / 2, r = at(s, 0, 0), p = road.pointAt(s, HUNG.off + 0.5); r.car.x = p.x; r.car.z = p.z; step(stage, r, IDLE); expect(r.resets).toBe(1); expect(r.car.y).toBeGreaterThan(stage.level(s) - 0.5); });
  it('has raised kerbs around the pillar and along the walls, on the heights that are drawn', () => {
    const out = (a: number, r: number) => { const x = CAVE.x + r * Math.cos(a), z = CAVE.z + r * Math.sin(a), l = road.locate(x, z); return stage.ground.height(x, z) - stage.level(l.s); };
    for (let a = -3; a < 3; a += 0.2) { expect(out(a, KERB.island - 0.3)).toBeCloseTo(KERB.high, 2); expect(out(a, KERB.island + 0.1)).toBeCloseTo(0, 2); }
    // West of the cavern, between the two tunnels; and beside the road just before it, where it sinks away again.
    expect(out(-2.4, KERB.ring + 0.5)).toBeCloseTo(KERB.high, 2); expect(out(-2.4, KERB.ring - 0.2)).toBeCloseTo(0, 2);
    let s = tunnel.from; const beside = () => { const p = road.pointAt(s, 4.9); return stage.ground.height(p.x, p.z) - stage.level(s); }, away = () => Math.hypot(road.pointAt(s).x - CAVE.x, road.pointAt(s).z - CAVE.z); while (away() > KERB.gone + 6) s++; expect(beside()).toBeCloseTo(0, 2); while (away() > 33) s++; expect(beside()).toBeCloseTo(KERB.high, 2);
  });
  it('lifts a car that cuts over the kerb of the island, without throwing it over', () => {
    for (const speed of [8, 14, 20]) { const a = 2.2, x = CAVE.x + 13 * Math.cos(a), z = CAVE.z + 13 * Math.sin(a), yaw = Math.atan2(-Math.cos(a) * 0.8 + Math.sin(a) * 0.6, -Math.sin(a) * 0.8 - Math.cos(a) * 0.6), r = at(tunnel.from, yaw, speed); r.car = newCar(RALLY_CAR, stage.ground, x, z, yaw); r.car.vx = Math.sin(yaw) * speed; r.car.vz = Math.cos(yaw) * speed; r.s = road.locate(x, z).s; const y = r.car.y; let high = 0, tilt = 0, on = 0; for (let n = 0; n < 90; n++) { step(stage, r, IDLE); high = Math.max(high, r.car.y - y); tilt = Math.max(tilt, Math.abs(r.car.roll)); if (Math.hypot(r.car.x - CAVE.x, r.car.z - CAVE.z) < KERB.island) on++; } expect(on).toBeGreaterThan(5); expect(high).toBeGreaterThan(0.04); expect(high).toBeLessThan(0.5); expect(tilt).toBeLessThan(0.4); expect(r.resets).toBe(0); }
  });
  it('has the section of the real bridge: a path behind the railing, between the cables, on which a car stands', () => {
    const [a, b] = stage.bridges[0]!, s = (a + b) / 2, p = road.pointAt(s, -7), q = road.pointAt(s, HUNG.deck[1] + 0.3); expect(stage.ground.height(p.x, p.z)).toBeCloseTo(stage.level(s), 1); expect(stage.ground.height(q.x, q.z)).toBeLessThan(0); expect(stage.lost(s)).toBe(HUNG.off); expect(HUNG.off).toBeGreaterThan(OFF);
    expect(HANG.side * 2).toBe(14.5); for (const side of [-HUNG.rail, HUNG.rail, ...HUNG.outer]) { const own = solid.all.filter((o) => o.kind === 'rail' && o.s > a && o.s < b && Math.abs(o.side - side) < 0.01); expect(own.reduce((sum, o) => sum + 2 * Math.hypot(o.ax, o.az), 0)).toBeGreaterThan(b - a - 8); }
  });
  it('can be driven by itself without touching a wall', () => { const r = newRun(stage); let hits = 0; while (r.finish === null && r.tick < 60 * 200) { step(stage, r, autopilot(stage, r, 0.78)); if (r.blow) hits++; } expect(r.finish).not.toBeNull(); expect(r.resets).toBe(0); expect(hits).toBe(0); });
});
