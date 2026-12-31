import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Prints, type Print } from '../../ice/prints.ts';

const print = (floe: number, more: Partial<Print> = {}): Print => ({ floe, x: 1, y: 0.5, z: 0, yaw: 0, wide: 0.1, long: 0.12, born: 0, deep: 1, nx: 1, nz: 0, d: 2, ...more });
const EYE = new Vector3(), spots = new Map([[1, { x: 10, z: 5, scale: 0.5, lift: 0.1 }]]);

it('keeps prints on their floe, fills them in, and drops those whose ice has gone', () => {
  const p = new Prints(new Vector3(0.5, 0.4, -0.7)); p.add(print(1)); p.add(print(2)); p.update(spots, 1, EYE, 0); expect(p.count).toBe(1);
  const g = p.mesh.geometry, place = g.getAttribute('place'), look = g.getAttribute('look'); expect(g.instanceCount).toBe(1); expect([place.getX(0), place.getZ(0)]).toEqual([10.5, 5]); const fresh = look.getZ(0);
  p.update(spots, 40, EYE, 0); expect(look.getZ(0)).toBeLessThan(fresh); p.update(spots, 40, EYE, 1); expect(p.count).toBe(0); expect(p.mesh.visible).toBe(false);
});
it('draws a shade once, never holds more prints than it has room for, and skips those far from the eye', () => {
  const p = new Prints(new Vector3(0, 1, 1)); for (let n = 0; n < 1000; n++) p.add(print(1)); expect(p.count).toBe(900);
  p.shade(0, 0, 0, 0, 1, 1, 0.5, 0, 1, 9); p.update(spots, 1, EYE, 0); expect(p.mesh.geometry.instanceCount).toBe(901); p.update(spots, 1, new Vector3(99, 0, 0), 0); expect(p.mesh.geometry.instanceCount).toBe(0);
});
