import { BoxGeometry } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { expect, test } from 'vitest';
import { createFarBergNodeMesh } from '../src/rendering/far-berg-node';
import { farBergGeometry } from '../src/rendering/scenery';
import type { FarBerg } from '../src/world/decoration';

const berg: FarBerg = { kind: 'table', x: 5, z: -180, yaw: 0.2, width: 40, depth: 20, height: 12, seed: 145 };
test.each(['low', 'medium', 'high'] as const)('node iceberg %s borrows canonical geometry without changing its attributes', quality => {
  const geometry = farBergGeometry([berg]);
  const position = Array.from(geometry.getAttribute('position').array);
  const local = Array.from(geometry.getAttribute('aLocal').array);
  const index = Array.from(geometry.index!.array);
  const owner = createFarBergNodeMesh(geometry, quality);
  expect(owner.mesh.geometry).toBe(geometry);
  expect(owner.mesh.material).toBeInstanceOf(MeshBasicNodeMaterial);
  expect(owner.mesh.material.fog).toBe(false);
  expect(owner.mesh.material.colorNode).toBeTruthy();
  expect(Array.from(geometry.getAttribute('position').array)).toEqual(position);
  expect(Array.from(geometry.getAttribute('aLocal').array)).toEqual(local);
  expect(Array.from(geometry.index!.array)).toEqual(index);
  let disposed = 0, materialDisposed = 0;
  geometry.addEventListener('dispose', () => disposed++);
  owner.mesh.material.addEventListener('dispose', () => materialDisposed++);
  owner.dispose();
  expect(disposed).toBe(0);
  expect(materialDisposed).toBe(1);
  geometry.dispose();
  expect(disposed).toBe(1);
});

test('rejects geometry without matching aLocal attributes before material construction', () => {
  const geometry = new BoxGeometry();
  expect(() => createFarBergNodeMesh(geometry)).toThrow('Invalid distant iceberg geometry contract');
  geometry.dispose();
});
