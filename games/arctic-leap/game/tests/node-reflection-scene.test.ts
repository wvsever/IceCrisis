import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { clipAboveWater, reflectionProxyGeometry } from '../src/rendering/node-reflection-scene';

describe('node planar reflection proxies', () => {
  it('clips crossing triangles without creating a submerged vertex or changing the input', () => {
    const triangle = [new Vector3(-1, -1, 0), new Vector3(1, 1, 0), new Vector3(0, 1, 1)];
    const original = triangle.map(v => v.toArray());
    const clipped = clipAboveWater(triangle);
    expect(clipped).toHaveLength(4);
    expect(clipped.every(v => v.y >= 0)).toBe(true);
    expect(clipped.filter(v => v.y === 0)).toHaveLength(2);
    expect(triangle.map(v => v.toArray())).toEqual(original);
    expect(clipAboveWater(triangle.map(v => v.clone().add(new Vector3(0, -3, 0))))).toEqual([]);
  });

  it('clips in world space with a translated, scaled and yawed root and excludes a child', () => {
    const root = new Group();
    root.position.set(3, -0.5, 2);
    root.scale.set(2, 1.5, 1);
    root.rotation.y = 0.4;
    const geometry = new BoxGeometry(2, 2, 2), material = new MeshStandardMaterial();
    const mesh = new Mesh(geometry, material), excluded = new Mesh(geometry, material);
    excluded.position.set(0, 10, 0);
    root.add(mesh, excluded);
    const proxy = reflectionProxyGeometry(root, excluded)!;
    expect(proxy).not.toBeNull();
    const position = proxy.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const world = new Vector3().fromBufferAttribute(position, i).applyMatrix4(root.matrixWorld);
      expect(world.y).toBeGreaterThanOrEqual(-1e-6);
      expect(world.y).toBeLessThanOrEqual(1.000001);
    }
    expect(position.count).toBeGreaterThan(0);
    expect(root.children).toEqual([mesh, excluded]);
    expect(mesh.geometry).toBe(geometry);
    proxy.dispose(); geometry.dispose(); material.dispose();
  });
});
