import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, Texture } from 'three';
import { expect, test } from 'vitest';
import { NodeCoatSkin } from '../src/rendering/fur-node-skin';
import { NodeCoatLock } from '../src/rendering/fur-node-lock';
import { dryCoat } from '../../../../arctic-engine/creatures/fur-weather.ts';

function groom() {
  const skin = new SphereGeometry(0.3, 32, 16);
  const normal = skin.getAttribute('normal'), a = new Float32Array(normal.count * 2), b = new Float32Array(normal.count * 2);
  for (let i = 0; i < normal.count; i++) {
    a.set([normal.getX(i) * 0.02, normal.getY(i) * 0.02], i * 2);
    b.set([normal.getZ(i) * 0.02, 0.5], i * 2);
  }
  skin.setAttribute('uv1', new BufferAttribute(a, 2));
  skin.setAttribute('uv2', new BufferAttribute(b, 2));
  return skin;
}

test('lock owner isolates derived geometry and restores source without disposing borrowed resources', () => {
  const skin = groom(), geometry = new PlaneGeometry(0.02, 0.04, 1, 2).translate(0, 0.32, 0);
  const lod = geometry.clone(); geometry.userData.levels = [{ geometry, error: 0 }, { geometry: lod, error: 0.01 }];
  const map = new Texture(), source = new MeshStandardMaterial({ name: 'bear-fur', map, transparent: true });
  const mesh = new Mesh(geometry, source); mesh.castShadow = true;
  const lock = new NodeCoatLock(mesh, skin);
  expect(mesh.geometry).not.toBe(geometry);
  expect(mesh.geometry.getAttribute('furLock').count).toBe(geometry.getAttribute('position').count);
  expect(geometry.getAttribute('furLock')).toBeUndefined();
  expect(lod.getAttribute('furLock')).toBeUndefined();
  expect(mesh.material).toBe(lock.material);
  expect(lock.material.map).toBe(map);
  expect(lock.material.transparent).toBe(false);
  expect(lock.material.alphaTest).toBeGreaterThan(0);
  expect(mesh.castShadow).toBe(false);
  const graph = lock.material.positionNode;
  lock.weather({ ...dryCoat(), wet: 1, line: 1 });
  expect(lock.material.positionNode).toBe(graph);
  const disposed: string[] = [];
  for (const [object, label] of [[geometry, 'original'], [source, 'source'], [map, 'map'], [lock.geometry, 'copy'], [lock.material, 'node']] as const) {
    object.addEventListener('dispose', () => disposed.push(label));
  }
  lock.dispose(); lock.dispose();
  expect(disposed).toEqual(['copy', 'node']);
  expect(mesh.geometry).toBe(geometry);
  expect(mesh.material).toBe(source);
  expect(mesh.castShadow).toBe(true);
  geometry.dispose(); lod.dispose(); source.dispose(); map.dispose(); skin.dispose();
});

test('rejects non-lock anatomy rather than changing its material', () => {
  const skin = groom(), geometry = new PlaneGeometry(), source = new MeshStandardMaterial({ name: 'bear-eyes' });
  const mesh = new Mesh(geometry, source);
  expect(() => new NodeCoatLock(mesh, skin)).toThrow('authored bear-fur');
  expect(mesh.material).toBe(source);
  expect(mesh.geometry).toBe(geometry);
  skin.dispose(); geometry.dispose(); source.dispose();
});

test('the base coat has a separate shadow envelope, not visible displacement', () => {
  const skin = groom(), source = new MeshStandardMaterial(), coat = new NodeCoatSkin(source, skin);
  expect(coat.material.castShadowPositionNode).not.toBeNull();
  expect(coat.material.positionNode).toBeNull();
  const graph = coat.material.castShadowPositionNode;
  coat.weather({ ...dryCoat(), wet: 1, line: 1 });
  expect(coat.material.castShadowPositionNode).toBe(graph);
  coat.dispose(); source.dispose(); skin.dispose();
});

test('maps canonical shared-vertex LODs after external detail selection and restores on teardown', () => {
  const skin = groom(), geometry = new PlaneGeometry(0.02, 0.04, 1, 2).translate(0, 0.32, 0);
  const lod = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) lod.setAttribute(name, attribute);
  lod.setIndex([0, 1, 2]);
  geometry.userData.levels = [{ geometry, error: 0 }, { geometry: lod, error: 0.01 }];
  const map = new Texture(), source = new MeshStandardMaterial({ name: 'bear-fur', map });
  const mesh = new Mesh<BufferGeometry, MeshStandardMaterial>(geometry, source), lock = new NodeCoatLock(mesh, skin);
  const full = mesh.geometry;
  expect(lock.levelCount).toBe(2);
  mesh.geometry = lod;
  lock.syncGeometry();
  const reduced = mesh.geometry;
  expect(reduced).not.toBe(lod);
  expect(reduced.index?.count).toBe(3);
  expect(reduced.index).not.toBe(lod.index);
  expect(reduced.getAttribute('furLock')).toBe(full.getAttribute('furLock'));
  expect(reduced.getAttribute('position')).toBe(full.getAttribute('position'));
  expect(full.getAttribute('position')).not.toBe(geometry.getAttribute('position'));
  expect(lod.getAttribute('furLock')).toBeUndefined();
  lock.syncGeometry();
  expect(mesh.geometry).toBe(reduced);
  mesh.geometry = geometry;
  lock.syncGeometry();
  expect(mesh.geometry).toBe(full);
  mesh.geometry = lod;
  lock.syncGeometry();
  expect(mesh.geometry).toBe(reduced);
  const unknown = new PlaneGeometry();
  mesh.geometry = unknown;
  expect(() => lock.syncGeometry()).toThrow('Unknown authored lock geometry');
  mesh.geometry = reduced;
  let privateDisposals = 0, borrowedDisposals = 0;
  for (const g of [full, reduced]) g.addEventListener('dispose', () => privateDisposals++);
  for (const g of [geometry, lod]) g.addEventListener('dispose', () => borrowedDisposals++);
  lock.dispose(); lock.dispose();
  expect(privateDisposals).toBe(2);
  expect(borrowedDisposals).toBe(0);
  expect(mesh.geometry).toBe(geometry);
  expect(mesh.material).toBe(source);
  unknown.dispose(); geometry.dispose(); lod.dispose(); source.dispose(); map.dispose(); skin.dispose();
});
