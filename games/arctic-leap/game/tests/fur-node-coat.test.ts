import { Bone, BufferAttribute, MeshStandardMaterial, Object3D, PlaneGeometry, Skeleton, SkinnedMesh, SphereGeometry, Texture, type BufferGeometry } from 'three';
import { expect, test } from 'vitest';
import { NodeBearCoat } from '../src/rendering/fur-node-coat';
import { dryCoat } from '../../../../arctic-engine/creatures/fur-weather.ts';

function fixture() {
  const model = new Object3D(), bone = new Bone();
  const bodyGeometry = new SphereGeometry(0.3, 16, 12);
  const position = bodyGeometry.getAttribute('position'), normal = bodyGeometry.getAttribute('normal');
  const a = new Float32Array(position.count * 2), b = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    a.set([normal.getX(i) * 0.02, normal.getY(i) * 0.02], i * 2);
    b.set([normal.getZ(i) * 0.02, 0.5], i * 2);
  }
  bodyGeometry.setAttribute('uv1', new BufferAttribute(a, 2));
  bodyGeometry.setAttribute('uv2', new BufferAttribute(b, 2));
  function weights(g: BufferGeometry) {
    const count = g.getAttribute('position').count, values = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) values[i * 4] = 1;
    g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(count * 4), 4));
    g.setAttribute('skinWeight', new BufferAttribute(values, 4));
  }
  weights(bodyGeometry);
  const lockGeometry = new PlaneGeometry(0.04, 0.08, 1, 2).translate(0, 0.3, 0.12);
  weights(lockGeometry);
  const source = new MeshStandardMaterial(), map = new Texture();
  const lockSource = new MeshStandardMaterial({ name: 'bear-fur', map });
  const body = new SkinnedMesh(bodyGeometry, source), lock = new SkinnedMesh(lockGeometry, lockSource);
  const skeleton = new Skeleton([bone]);
  model.add(bone, body, lock); model.updateMatrixWorld(true);
  body.bind(skeleton); lock.bind(skeleton);
  lock.castShadow = true;
  return { model, body, lock, source, lockSource, lockGeometry, skeleton, release() {
    bodyGeometry.dispose(); lockGeometry.dispose(); source.dispose(); lockSource.dispose(); map.dispose(); skeleton.dispose();
  } };
}

const quality = { layers: 5, mirror: 0, triangles: 3000 };

test('coat installation is exclusive across root traversals and allows clean reinstall', () => {
  const f = fixture(), parent = new Object3D();
  parent.add(f.model);
  const original = [...f.model.children];
  const coat = NodeBearCoat.install(f.model, quality)!;
  expect(coat.locks).toHaveLength(1);
  expect(f.model.children).toHaveLength(original.length + 1);
  expect(() => NodeBearCoat.install(f.model, quality)).toThrow('already installed');
  expect(() => NodeBearCoat.install(parent, quality)).toThrow('already installed');
  expect(f.model.children).toHaveLength(original.length + 1);
  coat.dispose(); coat.dispose();
  coat.weather({ ...dryCoat(), coatSnow: 1 });
  coat.use('main');
  expect(f.model.children).toEqual(original);
  expect(f.body.material).toBe(f.source);
  expect(f.lock.material).toBe(f.lockSource);
  expect(f.lock.geometry).toBe(f.lockGeometry);
  expect(f.lock.castShadow).toBe(true);
  const next = NodeBearCoat.install(f.model, quality)!;
  expect(next).not.toBe(coat);
  expect(next.shell.mesh).not.toBe(coat.shell.mesh);
  next.dispose();
  expect(f.model.children).toEqual(original);
  f.release();
});

test('failure on a later lock rolls back prior locks and shell without poisoning a retry', () => {
  const f = fixture(), badGeometry = f.lockGeometry.clone();
  const badSource = new MeshStandardMaterial({ name: 'bear-fur' });
  const bad = new SkinnedMesh(badGeometry, badSource);
  f.model.add(bad); f.model.updateMatrixWorld(true); bad.bind(f.skeleton);
  const original = [...f.model.children];
  expect(() => NodeBearCoat.install(f.model, quality)).toThrow('authored bear-fur');
  expect(f.model.children).toEqual(original);
  expect(f.body.material).toBe(f.source);
  expect(f.lock.material).toBe(f.lockSource);
  expect(f.lock.geometry).toBe(f.lockGeometry);
  expect(f.lock.castShadow).toBe(true);
  expect(bad.material).toBe(badSource);
  bad.removeFromParent();
  const next = NodeBearCoat.install(f.model, quality)!;
  expect(next.locks).toHaveLength(1);
  next.dispose();
  badGeometry.dispose(); badSource.dispose(); f.release();
});

test('placeholder without a groom is left unchanged', () => {
  const model = new Object3D();
  expect(NodeBearCoat.install(model, quality)).toBeNull();
  expect(model.children).toEqual([]);
});
