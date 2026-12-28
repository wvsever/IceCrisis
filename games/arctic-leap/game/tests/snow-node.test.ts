import { DataTexture, Group, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry } from 'three';
import { describe, expect, test } from 'vitest';
import { Contact } from '../src/rendering/contact';
import { SnowNodeMaterials } from '../src/rendering/snow-node';
import { reliefTexture, snowPatterns } from '../src/rendering/snow-pattern';

describe('GPU-05 material foundation', () => {
  test('shares deterministic per-floe patterns without repeating them', () => {
    const fixture = (seed: number) => snowPatterns(seed, 10).map(p => [...p.place.toArray(), ...p.seam.toArray()]);
    expect(fixture(1)).toEqual(fixture(1));
    expect(fixture(1)).not.toEqual(fixture(2));
    expect(new Set(fixture(1).map(p => JSON.stringify(p))).size).toBe(10);
  });

  test('shared relief is deterministic RGBA data, with mipmaps', () => {
    const a = reliefTexture(32), b = reliefTexture(32);
    expect(a.image.data).toEqual(b.image.data);
    expect(a.image.data).not.toBeNull();
    expect(a.image.data?.length).toBe(32 * 32 * 4);
    expect(a.generateMipmaps).toBe(true);
    a.dispose(); b.dispose();
  });

  test.each(['low', 'medium', 'high'] as const)('owns %s node materials but not geometry or maps', detail => {
    const map = new DataTexture(), source = new MeshStandardMaterial({ map, roughness: 0.64 });
    const geometry = new PlaneGeometry(), mesh = new Mesh(geometry, source), other = new Mesh(geometry, source);
    const placeholder = new Mesh(geometry, new MeshStandardMaterial());
    const root = new Group().add(mesh, other, placeholder);
    const before = Array.from(geometry.attributes.position!.array);
    let disposed = 0;
    map.addEventListener('dispose', () => disposed++);
    const materials = new SnowNodeMaterials([root], 3, new Contact(new Object3D()), detail);
    const first = mesh.material;
    expect(first.type).toBe('MeshStandardNodeMaterial');
    expect(first).not.toBe(source);
    expect(first).not.toBe(other.material);
    expect(first.map).toBe(map);
    expect(first.roughness).toBe(0.64);
    expect(placeholder.material.type).toBe('MeshStandardMaterial');
    expect(Array.from(geometry.attributes.position!.array)).toEqual(before);
    expect(mesh.geometry).toBe(geometry);
    materials.updateContact();
    materials.dispose();
    expect(mesh.material).toBe(source);
    expect(other.material).toBe(source);
    expect(disposed).toBe(0);
    geometry.dispose(); source.dispose(); placeholder.material.dispose(); map.dispose();
  });
});
