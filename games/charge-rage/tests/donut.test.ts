import { describe, expect, it } from 'vitest';
import { newCar, PICKUP, type Car } from '../../../arctic-engine/sim/car.ts';
import { autopilot } from '../src/sim/driver.ts';
import { newDrift, turned } from '../src/sim/donut.ts';
import { check, pack, Recorder, unpack } from '../src/sim/replay.ts';
import { COUNTDOWN, DT, IDLE, LONG, newRun, over, POINTS, step, type Keys, type Run } from '../src/sim/run.ts';
import { yard as made } from '../src/sim/yard.ts';

const yard = made();
/** A truck on rails: the turns that count when it goes along `path`, with its nose so far inside the way it goes. */
function along(path: (t: number) => [number, number], nose: number, seconds: number, hit = -1) {
  const d = newDrift(), c: Car = newCar(PICKUP, yard.floor, 0, 0, 0); let full = 0, ends = 0;
  for (let t = 0; t < seconds; t += DT) { const [x, z] = path(t), [a, b] = path(t + DT); c.x = x; c.z = z; c.vx = (a - x) / DT; c.vz = (b - z) / DT; c.yaw = Math.atan2(c.vx, c.vz) + nose; const w = turned(d, c, Math.abs(t - hit) < DT / 2, DT); if (w === 'turn') full++; if (w === 'end') ends++; } return { full, ends, d };
}
const circle = (r: number, rate: number) => (t: number): [number, number] => [-r * Math.cos(t * rate), r * Math.sin(t * rate)];
describe('a donut', () => {
  it('counts full circles with the tail out, both ways', () => {
    for (const way of [1, -1]) { const { full, d } = along(circle(5 * way, way * 1.2), way * 0.6, (Math.PI * 2 * 3.1) / 1.2); expect(full).toBe(3); expect(d.quality.every((q) => q >= 150 && q <= 200)).toBe(true); }
  });
  it('is not a tour of the yard, a turn without a slide, a spin on the spot or a circle backwards', () => {
    expect(along(circle(18, 0.5), 0.6, 30).full).toBe(0); expect(along(circle(5, 1.2), 0.05, 16).full).toBe(0); expect(along(circle(0.5, 6), 0.6, 10).full).toBe(0); expect(along(circle(5, 1.2), Math.PI - 0.3, 16).full).toBe(0);
    expect(along((t) => [Math.sin(t * 1.4) * 4, t * 5], 0.5, 20).full).toBe(0);
  });
  it('ends at a wall and begins again at nothing', () => { const r = along(circle(5, 1.2), 0.6, 10, 4); expect(r.ends).toBe(1); expect(r.full).toBe(1); });
});

const play = (run: Run, keys: (r: Run) => Keys, ticks: number, record?: Recorder) => { for (let n = 0; n < ticks; n++) { const code = pack(keys(run)); record?.add(code); step(yard, run, unpack(code)); } return run; };
/** The truck at a place, in a run that has begun. */
function at(x: number, z: number, yaw: number, speed: number) { const r = newRun(yard, 1); play(r, () => IDLE, COUNTDOWN + 1); const c = (r.car = newCar(PICKUP, yard.floor, x, z, yaw)); c.vx = Math.sin(yaw) * speed; c.vz = Math.cos(yaw) * speed; for (const w of c.wheels) w.spin = speed / PICKUP.wheel.radius; return r; }
describe('a run', () => {
  it('lets anybody hold a donut with the gas and the wheel', () => { const r = play(at(6, -6, 0, 6), () => ({ ...IDLE, gas: 1, wheel: 1 }), 900); expect(r.best).toBeGreaterThanOrEqual(3); expect(r.score).toBeGreaterThanOrEqual(3 * POINTS.turn); });
  it('gives nothing for a charger that is simply run over, and hears about it', () => {
    const [x, z] = [yard.chargers[1]!.x, yard.chargers[1]!.z], r = at(x, z - 7, 0, 9); let told = 0; for (let n = 0; n < 60; n++) { step(yard, r, { ...IDLE, gas: 1 }); told += r.news.filter((w) => w.what === 'charger' && !w.counted).length; }
    expect(r.chargers[1]!.state).toBe('down'); expect(told).toBe(1); expect(r.score).toBe(0);
  });
  it('only bends a charger that is nudged', () => { const { x, z } = yard.chargers[1]!, r = at(x, z - 3.6, 0, 2); play(r, () => IDLE, 60); expect(r.chargers[1]!.state).toBe('leaning'); });
  it('goes as a replay, and not as a made-up score', () => {
    const r = newRun(yard, 7), log = new Recorder(); play(r, (run) => autopilot(yard, run), COUNTDOWN + LONG, log); expect(over(r)).toBe(true); expect(r.score).toBeGreaterThan(1500); const given = JSON.parse(JSON.stringify(log.of(r)));
    expect(check(yard, given, 7)).toHaveProperty('run'); expect(check(yard, { ...given, score: given.score + 1 })).toHaveProperty('wrong'); expect(check(yard, given, 8)).toHaveProperty('wrong'); expect(check(yard, { ...given, keys: given.keys.slice(2) })).toHaveProperty('wrong'); expect(check(yard, { ...given, keys: [1 << 20, COUNTDOWN + LONG] })).toHaveProperty('wrong'); expect(check(yard, null)).toHaveProperty('wrong');
  });
});
