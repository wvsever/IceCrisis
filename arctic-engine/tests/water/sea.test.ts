import { Vector3, type BufferGeometry, type Mesh, type Scene } from 'three';
import { expect, test } from 'vitest';
import type { Field } from '../../sim/floes.ts';
import { LongWaves } from '../../water/long-waves.ts';
import { ShoreMap } from '../../water/shore-map.ts';

test('long waves run and grow with the storm', () => {
  const sea = new LongWaves([[0.5, 0, Math.PI / 2, 0]]);
  expect(sea.heightAt(9, 1, 0)).toBeCloseTo(0.5); expect(sea.heightAt(9, 3, 0)).toBeCloseTo(-0.5);
  sea.much.value = 2; expect(sea.heightAt(0, 1, 5)).toBeCloseTo(1);
});

test('the map of the shore lies the right distance around each floe', () => {
  const map = new ShoreMap({ far: 8, wide: 144, points: 1024 }), inner = map as unknown as { scene: Scene; count: number };
  // A square of 4 metres on a side that stays where it is, and one too far away to matter.
  const floe = (id: number, x: number) => ({ id, x, z: 0, shape: [-2, -2, 2, -2, 2, 2, -2, 2], r: 2.9, area: 16, firm: true, scale: 1, crack: 0, due: 0 });
  map.update({ floes: [floe(1, 0), floe(2, 500)], rev: 0, nextId: 3, sway: 0, spread: 0 } as Field, 0, new Vector3());
  const at = ((inner.scene.children[0] as Mesh).geometry as BufferGeometry).getAttribute('at'); expect(inner.count).toBeGreaterThan(36);
  for (let n = 0; n < inner.count; n++) {
    const x = Math.abs(at.getX(n)) - 2, z = Math.abs(at.getY(n)) - 2, d = x > 0 || z > 0 ? Math.hypot(Math.max(x, 0), Math.max(z, 0)) : Math.max(x, z);
    expect(at.getZ(n)).toBeCloseTo(d, 4);
  }
  map.dispose(); map.dispose();
});
