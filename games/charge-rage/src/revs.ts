/**
 * The engine that is heard. In a donut the wheels spin and the real one would stand at its limiter for ninety seconds: one shrill note. So what is heard has its own
 * turns: a foot that plays with the gas, an engine that labours when the tyres bite and runs free when the tail comes out. Pure, and nothing in the rules knows of it.
 */
import { aheadOf, PICKUP, slideOf, speedOf, type Car } from '../../../arctic-engine/sim/car.ts';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const REVS = { idle: 720, most: 4700 } as const;
export class Revs {
  rpm: number = REVS.idle; load = 0; private time = 0;
  step(car: Car, gas: number, seconds: number) {
    this.time += seconds; const { time } = this, speed = speedOf(car), slide = Math.min(1, Math.abs(slideOf(car)) / 0.8), flies = car.wheels.every((w) => !w.load);
    // Three slow waves that never meet again in the same way.
    const plays = Math.sin(time * 2.9) * 0.5 + Math.sin(time * 5.3 + 1) * 0.3 + Math.sin(time * 1.13 + 2) * 0.4, gone = car.shift > 0 ? 0 : gas, turns = (Math.abs(aheadOf(car)) / PICKUP.wheel.radius) * (30 / Math.PI) * PICKUP.final * (PICKUP.gears[Math.max(0, car.gear - 1)] ?? 3);
    const want = gone > 0.05 ? 1500 + gone * 900 + Math.min(1300, speed * 105) + slide * 650 + plays * (220 + 480 * slide) + (flies ? 900 : 0) : Math.max(REVS.idle, Math.min(3000, turns * 0.6)) + plays * 12;
    this.rpm += (clamp(want, REVS.idle * 0.95, REVS.most) - this.rpm) * (1 - Math.exp(-seconds * (want > this.rpm ? 5.5 : 3))); this.load += (gone * clamp(0.82 + plays * 0.34, 0.35, 1) - this.load) * (1 - Math.exp(-seconds * 12));
  }
}
