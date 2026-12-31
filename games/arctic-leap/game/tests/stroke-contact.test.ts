import { Mesh } from 'three';
import { describe, expect, test } from 'vitest';
import { EFFECTS } from '../src/rendering/effects';
import { outwardStrokeVelocity, strokeWaterContact } from '../src/rendering/effects/stroke-contact';
import { directionToWorld, floePose, toLocal, toWorld } from '../src/simulation/course';
import { edgeInfo, FLOE_SHAPES } from '../src/simulation/shapes';
import { effectsOf } from './drawn';
import { makeCourse, makeFloe } from './helpers';

describe('GPU-07 swimming stroke contact', () => {
  const floe = makeFloe(0, 3, 4, {
    heading: 0.7, driftX: { amplitude: 0.4, rate: 0.5, phase: 0.2 },
    turn: { amplitude: 0.2, rate: 0.4, phase: 1 },
  });
  const course = makeCourse([floe]), time = 3, pose = floePose(floe, time);
  const outline = FLOE_SHAPES[floe.model].outline;
  const edgeZ = Math.max(...outline.map(p => p.z));
  const inside = toWorld(pose, 0, edgeZ - 0.2);
  const normal = directionToWorld(pose, 0, 1);
  const inset = (x: number, z: number) => {
    const local = toLocal(pose, x, z);
    return edgeInfo(outline, local.x, local.z).inset;
  };

  test('projects a shallow contact outside the rotating and drifting floe', () => {
    const contact = strokeWaterContact(course, time, inside.x, inside.z)!;
    expect(contact).not.toBeNull();
    expect(inset(contact.x, contact.z)).toBeCloseTo(-0.1, 6);
    expect(contact.nx).toBeCloseTo(normal.x, 6);
    expect(contact.nz).toBeCloseTo(normal.z, 6);
    const reflected = outwardStrokeVelocity(contact, -normal.x, -normal.z);
    expect(reflected.x).toBeCloseTo(normal.x, 6);
    expect(reflected.z).toBeCloseTo(normal.z, 6);
    expect(Math.hypot(reflected.x, reflected.z)).toBeCloseTo(1, 6);
  });

  test('rejects deep or obstructed contacts and leaves open water unchanged', () => {
    expect(strokeWaterContact(course, time, pose.x, pose.z)).toBeNull();
    const open = strokeWaterContact(course, time, 100, -100)!;
    expect(open).toEqual({ x: 100, z: -100, nx: 0, nz: 0 });
    expect(outwardStrokeVelocity(open, 0.3, -0.4)).toEqual({ x: 0.3, z: -0.4 });
    const still = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 4.65)]);
    // The projected point on either side of the narrow gap is covered
    // by the adjacent authoritative outline.
    expect(strokeWaterContact(still, 0, 0, 2.25)).toBeNull();
  });

  test.each(['low', 'medium', 'high'] as const)('%s places both spray and foam on water and preserves restart', quality => {
    const effects = effectsOf(course, quality);
    // Choose a bear position such that its left forepaw reaches the shallow
    // inside point, with the bear facing towards the ice.
    const yaw = pose.yaw + Math.PI, sin = Math.sin(yaw), cos = Math.cos(yaw);
    const position = { x: inside.x - sin * 0.5 - cos * 0.16, y: 0, z: inside.z - cos * 0.5 + sin * 0.16 };
    const play = () => {
      effects.handle({ type: 'stroke', position, yaw, paw: 'FL' }, time);
      const drops = Math.ceil(EFFECTS[quality].fish / 4), foam = EFFECTS[quality].fishFoam > 2 ? 2 : 1;
      expect(effects.air.alive(time + 0.15)).toBe(drops);
      expect(effects.foam.alive(time + 0.15)).toBe(foam);
      for (const [pool, count] of [[effects.air, drops], [effects.foam, foam]] as const) {
        for (let i = 0; i < count; i++) {
          const [x, , z] = pool.read(i, 0), [vx, , vz] = pool.read(i, 1);
          expect(inset(x, z)).toBeLessThan(0);
          expect(vx * normal.x + vz * normal.z).toBeGreaterThanOrEqual(-1e-6);
        }
      }
      return [effects.air, effects.foam].map(pool => Array.from({ length: pool.capacity }, (_, i) =>
        [0, 1, 2].map(row => pool.read(i, row))));
    };
    try {
      const first = play();
      effects.reset();
      expect(play()).toEqual(first);
      effects.reset();
      effects.handle({ type: 'stroke', position: { x: pose.x, y: 0, z: pose.z }, yaw: 0, paw: 'FL' }, time);
      expect(effects.air.alive(time + 0.15)).toBe(0);
      expect(effects.foam.alive(time + 0.15)).toBe(0);
    } finally {
      effects.group.traverse(o => {
        if (o instanceof Mesh) {
          o.geometry.dispose();
          for (const material of Array.isArray(o.material) ? o.material : [o.material]) material.dispose();
        }
      });
      effects.dispose();
    }
  });
});
