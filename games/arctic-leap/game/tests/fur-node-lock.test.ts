import { BufferAttribute, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, Texture } from 'three';
import { expect, test } from 'vitest';
import { NodeCoatSkin } from '../src/rendering/fur-node-skin';
import { NodeCoatLock } from '../src/rendering/fur-node-lock';
import { dryCoat } from '../src/rendering/fur-weather';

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
  const lod = geometry.clone(); geometry.userData.levels = [{ geometry: lod }];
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
