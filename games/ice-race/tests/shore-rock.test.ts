import type { BufferGeometry } from 'three';
import { expect, it } from 'vitest';
import { HARBOUR } from '../src/sim/harbour.ts';
import { PACK_ICE } from '../src/sim/pack-ice.ts';
import type { Course } from '../src/sim/track.ts';
import { cliffs } from '../src/view/cliffs.ts';
import { rockyShore } from '../src/view/shore-rock.ts';

/** Metres from the edge of the channel of the nearest point above the water; below zero over the channel. */
const nearest = (g: BufferGeometry, { nearest, bank }: Course) => { const p = g.attributes.position!; let least = 99; for (let n = 0; n < p.count; n++) if (p.getY(n) > 0) { const at = nearest(p.getX(n), p.getZ(n)); least = Math.min(least, at.far - bank(at.s, at.side).edge); } return least; };
const sound = (g: BufferGeometry) => ['position', 'normal'].every((name) => g.attributes[name]!.array.every(Number.isFinite));
const triangles = (g: BufferGeometry) => g.index!.count / 3;

it('keeps the cliffs on land, with rock on all sides', () => {
  const g = cliffs([0.492, 0.628]), p = g.attributes.position!, normal = g.attributes.normal!; expect(sound(g)).toBe(true); expect(nearest(g, PACK_ICE)).toBeGreaterThan(3); expect(triangles(g)).toBeLessThan(52_000);
  // Upright rock looks to the channel, away from it and to both ends.
  const ways = new Set<number>(); for (let n = 0; n < p.count; n++) if (p.getY(n) > 6 && Math.abs(normal.getY(n)) < 0.3) ways.add(Math.floor((Math.atan2(normal.getZ(n), normal.getX(n)) / Math.PI + 1) * 3.999)); expect(ways.size).toBe(8);
});

it('lays rock on the bank and not in the channel', () => {
  for (const course of [HARBOUR, PACK_ICE]) {
    const height = (x: number, z: number) => { const p = course.nearest(x, z), t = Math.max(0, Math.min(1, (p.far - course.bank(p.s, p.side).edge + 0.6) / 1.7)); return -1.6 + t * t * (3 - 2 * t) * 3; };
    const g = rockyShore(course, () => 1, height); expect(sound(g)).toBe(true); expect(nearest(g, course)).toBeGreaterThan(-0.85);
    expect(triangles(rockyShore(course, () => 0, height))).toBe(0);
  }
});
