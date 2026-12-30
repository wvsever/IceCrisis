import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import { expect, test } from 'vitest';
import { ownAssetLibrary } from '../src/assets/asset-library';
import { SceneResourceCleanup } from '../src/rendering/resource-cleanup';

function fixture() {
  const geometry = new BoxGeometry(), texture = new Texture();
  const material = new MeshStandardMaterial({ map: texture });
  const root = new Group();
  root.add(new Mesh(geometry, material));
  const counts = { geometry: 0, material: 0, texture: 0 };
  geometry.addEventListener('dispose', () => counts.geometry++);
  material.addEventListener('dispose', () => counts.material++);
  texture.addEventListener('dispose', () => counts.texture++);
  const library = ownAssetLibrary([root], () => new Mesh(geometry, material));
  return { library, geometry, material, texture, counts };
}

test('overlapping scene borrowers cannot terminate the shared asset owner', () => {
  const { library, counts, geometry } = fixture();
  const old = library.acquire(), replacement = library.acquire();
  expect(library.activeBorrowers).toBe(2);
  expect((old.create('arctic-fish') as Mesh).geometry).toBe(geometry);
  expect((replacement.create('arctic-fish') as Mesh).geometry).toBe(geometry);
  expect(() => library.dispose()).toThrow('active borrowers');
  old.release();
  old.release();
  expect(library.activeBorrowers).toBe(1);
  expect(() => old.create('arctic-fish')).toThrow('borrower is released');
  expect(() => library.dispose()).toThrow('active borrowers');
  expect(counts).toEqual({ geometry: 0, material: 0, texture: 0 });
  replacement.release();
  library.dispose();
  library.dispose();
  expect(library.activeBorrowers).toBe(0);
  expect(counts).toEqual({ geometry: 1, material: 1, texture: 1 });
  expect(() => library.acquire()).toThrow('library is disposed');
});

test('scene cleanup excludes borrowed sources but releases private resources', () => {
  const { library, counts, texture } = fixture();
  const old = library.acquire(), next = library.acquire();
  const root = new Group(), privateGeometry = new BoxGeometry();
  const privateMaterial = new MeshStandardMaterial({ map: texture });
  let geometries = 0, materials = 0;
  privateGeometry.addEventListener('dispose', () => geometries++);
  privateMaterial.addEventListener('dispose', () => materials++);
  root.add(old.create('arctic-fish'), new Mesh(privateGeometry, privateMaterial));
  const cleanup = new SceneResourceCleanup(old.ownsResource);
  cleanup.disposeGraph(root);
  cleanup.disposeGraph(root);
  cleanup.throwIfFailed();
  expect([geometries, materials]).toEqual([1, 1]);
  expect(counts).toEqual({ geometry: 0, material: 0, texture: 0 });
  old.release();
  expect(next.ownsResource(texture)).toBe(true);
  next.release();
  library.dispose();
  expect(counts).toEqual({ geometry: 1, material: 1, texture: 1 });
});

test('failed construction releases only its borrower without invalidating the active scene', () => {
  const { library, counts } = fixture();
  const active = library.acquire(), failed = library.acquire();
  try {
    expect(() => { throw new Error('construction failed'); }).toThrow('construction failed');
  } finally { failed.release(); }
  expect(library.activeBorrowers).toBe(1);
  expect(active.create('arctic-fish')).toBeInstanceOf(Mesh);
  expect(counts).toEqual({ geometry: 0, material: 0, texture: 0 });
  active.release();
  library.dispose();
  expect(counts).toEqual({ geometry: 1, material: 1, texture: 1 });
});
