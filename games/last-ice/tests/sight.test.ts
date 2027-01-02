import { BoxGeometry, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ship } from '../src/sim/ship';
import { raycast, type V3 } from '../src/sim/solid';
import { Sight } from '../src/view/light-sight';
import { SHIP_PLAN } from '../src/view/ship-inside';

/** Chance that is the same every time. */
const chance = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const thing = ([x, y, z]: V3) => { const m = new Mesh(new BoxGeometry(0.02, 0.02, 0.02)); m.position.set(x, y, z); m.updateMatrixWorld(); return m; };
const eyeAt = (from: V3, to: V3) => { const c = new PerspectiveCamera(56, 16 / 9, 0.1, 900); c.position.set(...from); c.lookAt(...to); c.updateMatrixWorld(); return c; };

describe('what walls hide on the ship', () => {
  const sight = new Sight(SHIP_PLAN), hull = ship().boxes.filter((b) => b.kind === 'hull');
  it('never leaves out a place with a free line of sight', () => {
    const random = chance(5), inside = (p: V3) => hull.some((b) => p.every((v, a) => v > b.min[a]! - 0.02 && v < b.max[a]! + 0.02)), any = (): V3 => { for (;;) { const p: V3 = [random() * 26 - 13, random() * 28 - 1, random() * 100 - 14]; if (!inside(p)) return p; } };
    let free = 0, left = 0, saved = 0;
    for (let n = 0; n < 30000; n++) {
      const from = any(), to = any(), d = new Vector3(...to).sub(new Vector3(...from)), far = d.length(); if (far < 0.5) continue;
      const seen = sight.from(eyeAt(from, to))(thing(to)), clear = raycast(hull, from, d.divideScalar(far).toArray(), far, 0) >= far; if (clear) { free++; if (!seen) left++; } else if (!seen) saved++;
    }
    expect(left).toBe(0); expect(free).toBeGreaterThan(5000); expect(saved).toBeGreaterThan(3000);
  });
  it('hides the walls of the shaft from outside although their box reaches out of it, and shows them from within and from the bridge', () => {
    const walls = new Mesh(new BoxGeometry(13, 12.4, 7.5)); walls.position.set(0, 14.2, 64.25); walls.updateMatrixWorld(); const ridge: V3 = [12, 4, -3];
    expect(sight.from(eyeAt(ridge, [0, 14, 64]))(walls)).toBe(true);
    const same = walls.clone(); same.userData.rooms = ['shaft', 'top']; same.updateMatrixWorld();
    expect(sight.from(eyeAt(ridge, [0, 14, 64]))(same)).toBe(false); expect(sight.from(eyeAt([0, 10, 62], [0, 12, 68]))(same)).toBe(true); expect(sight.from(eyeAt([3, 19, 55], [3, 19, 66]))(same)).toBe(true);
  });
  it('leaves out the ice from the engine room, and shows it from the bridge', () => {
    const ice = new Mesh(new BoxGeometry(10, 4, 10)); ice.position.set(0, 0, -40); ice.updateMatrixWorld();
    expect(sight.from(eyeAt([0, 3, 60], [0, 3, 0]))(ice)).toBe(false); expect(sight.from(eyeAt([0, 19, 52], [0, 15, 0]))(ice)).toBe(true);
    expect(sight.gloom(eyeAt([0, 3, 60], [0, 3, 70]))).toBe(true); expect(sight.gloom(eyeAt([0, 3, 25], [0, 9, 27]))).toBe(false);
  });
});
