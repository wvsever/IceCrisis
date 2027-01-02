/**
 * What a good driver does with hands and feet, and keys cannot: it turns the nose in at once, and as soon as the wheel is let go or turned the other way it brings the
 * tail back in line, so that the truck shoots off the way it was going. Without it a tap on a key on the gas ends in a spin. And it makes donuts brisk: a full turn in
 * under four seconds. Pure; comes after each step of the truck.
 */
import { aheadOf, slideOf, speedOf, uprightOf, type Car, type Controls } from '../../../../arctic-engine/sim/car.ts';

export const HAND = {
  /** Radians a second for each radian that the tail is out, and the most. */ back: 4.2, most: 2.6, /** How firmly, per second. */ firm: 9,
  /** Radians a second that the whole wheel turns the nose at once, and how firmly. */ into: 1.35, quick: 7, /** The slide in radians by which it has let go of that. */ out: 0.35,
  /** In a donut on the gas the whole truck goes round faster than its tyres alone could take it, in radians a second. Who comes in fast is taken round harder, by so much for each metre a second over `pace`, and slowed down to that by `bleed`, in metres a second squared: the yard is small. */ round: 0.5, more: 0.1, pace: 7.4, bleed: 7,
  /** The slide in radians at which it lets the nose go no farther, so that nobody spins out. */ far: 1,
} as const;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export function hand(c: Car, keys: Controls, dt: number) {
  const speed = speedOf(c); if (speed < 2 || aheadOf(c) < -0.5 || keys.hand || uprightOf(c) < 0.8 || c.wheels.filter((w) => w.load).length < 3) return;
  // Above zero: the tail is out as it is in a turn to the side of the wheel.
  const { wheel } = keys, slide = slideOf(c), firm = clamp((speed - 2) / 3, 0, 1), round = -Math.sign(wheel) * slide, free = wheel === 0 ? 1 : round < -0.08 ? 1 : clamp(1 - Math.abs(wheel) / 0.3, 0, 1);
  if (free) c.wy += (clamp(-slide * HAND.back, -HAND.most, HAND.most) - c.wy) * free * firm * (1 - Math.exp(-HAND.firm * dt));
  if (free < 1) { const way = -Math.sign(wheel), lacks = Math.abs(wheel) * HAND.into * firm - way * c.wy, room = clamp(1 - round / HAND.out, 0, 1); if (lacks > 0) c.wy += way * lacks * room * (1 - free) * (1 - Math.exp(-HAND.quick * dt)); }
  const over = free < 1 ? clamp((round - HAND.far) / 0.3, 0, 1) : 0; if (over) { const way = -Math.sign(wheel), most = clamp(speed / 5, 0.3, 1.6); if (way * c.wy > most) c.wy += (way * most - c.wy) * over * (1 - Math.exp(-HAND.firm * dt)); }
  const way = -Math.sign(wheel), held = (1 - free) * Math.abs(wheel), fast = Math.max(0, speed - HAND.pace), donut = held * clamp((round - 0.12) / 0.25, 0, 1) * clamp((speed - 4) / 2, 0, 1) * clamp(Math.max(keys.gas, fast / 2), 0, 1) * way * (HAND.round + HAND.more * fast) * dt; if (!donut) return;
  const s = Math.sin(donut), k = Math.cos(donut), slower = 1 - (Math.min(fast, HAND.bleed * held * dt) / speed), { vx, vz } = c; c.yaw += donut; c.vx = (vx * k + vz * s) * slower; c.vz = (vz * k - vx * s) * slower;
}
