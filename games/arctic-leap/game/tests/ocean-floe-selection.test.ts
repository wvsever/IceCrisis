import { expect, test } from 'vitest';
import { Object3D } from 'three';
import { selectOceanFloes, type VisualOceanFloe } from '../src/rendering/ocean-floe-selection';

function floe(model: VisualOceanFloe['model'], x: number, z: number, yaw = 0): VisualOceanFloe {
  const root = new Object3D();
  root.position.set(x, 0, z); root.rotation.y = yaw;
  return { root, model };
}
const anchor = { x: 0, y: 0, z: 0 };
test('quality budgets and deterministic ties use current visual pose', () => {
  const floes = [floe('ice-floe-a', 8, 0), floe('ice-floe-a', 1, 0, 0.7),
    floe('ice-floe-a', -1, 0, -0.5), floe('ice-floe-b', 20, 0)];
  expect(selectOceanFloes(floes, anchor, 'low').indices).toEqual([1]);
  expect(selectOceanFloes(floes, anchor, 'medium').indices).toEqual([1, 2]);
  expect(selectOceanFloes(floes, anchor, 'high').indices).toEqual([1, 2, 0]);
  const medium = selectOceanFloes(floes, anchor, 'medium');
  expect(medium.edges[0]).toEqual({ model: 'ice-floe-a', x: 1, z: 0, yaw: 0.7, strength: 1 });
  expect(medium.section).toMatchObject({ x: 1, z: 0, yaw: 0.7, depth: 0.35 });
  expect(selectOceanFloes(floes, anchor, 'low').section).toBeNull();
  floes[1]!.root.position.x = 100;
  expect(selectOceanFloes(floes, anchor, 'low').indices).toEqual([2]);
});
test('invisible and invalid floes are ignored, and distant strength fades to zero', () => {
  const hidden = floe('ice-floe-a', 0, 0); hidden.root.visible = false;
  const invalid = floe('ice-floe-b', NaN, 0);
  const far = floe('ice-floe-b', 48, 0);
  const floes = [hidden, invalid, far];
  const result = selectOceanFloes(floes, anchor, 'high');
  expect(result.indices).toEqual([2]);
  expect(result.edges[0]!.strength).toBeGreaterThan(0);
  expect(result.edges[0]!.strength).toBeLessThan(1);
  far.root.position.x = 60;
  expect(selectOceanFloes(floes, anchor, 'high')).toEqual({ edges: [], indices: [], section: null });
});
