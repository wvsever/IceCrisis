import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { expect, test } from 'vitest';
import { packLevels, unpackLevels } from '../src/assets/levels';

const make = () => {
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(12), 3)).setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(16), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(16), 4));
  geometry.morphAttributes.position = [new BufferAttribute(new Float32Array(12), 3)];
  geometry.morphTargetsRelative = true;
  return new Mesh(geometry);
};
const fixture = () => {
  const group = new Group(), a = make(), b = make();
  group.add(a, b);
  return { group, a, b };
};
const derivative = () => {
  const { group, a, b } = fixture();
  for (const mesh of [a, b]) {
    const simple = new BufferGeometry().setIndex([0, 1, 2]);
    mesh.geometry.userData.levels = [{ geometry: mesh.geometry, error: 0 }, { geometry: simple, error: 0.1 }];
  }
  return packLevels(group);
};

test('derivatives preserve deformation attributes and use narrow indices without mutating source', () => {
  const { group, a } = fixture();
  unpackLevels(group, derivative().buffer);
  const source = a.geometry, simple = source.userData.levels[1].geometry as BufferGeometry;
  expect(simple.index!.array).toBeInstanceOf(Uint16Array);
  expect(Array.from(simple.index!.array)).toEqual([0, 1, 2]);
  expect(simple.getAttribute('skinIndex')).toBe(source.getAttribute('skinIndex'));
  expect(simple.getAttribute('skinWeight')).toBe(source.getAttribute('skinWeight'));
  expect(simple.morphAttributes.position![0]).toBe(source.morphAttributes.position![0]);
  expect(simple.morphTargetsRelative).toBe(true);
  expect(source.index!.count).toBe(6);
});

test('out-of-range index in the last surface rejects the entire file without partial attachment', () => {
  const file = derivative(), { group, a, b } = fixture();
  const length = new DataView(file.buffer).getUint32(0, true);
  new Uint32Array(file.buffer, 4 + length)[5] = 65536;
  expect(() => unpackLevels(group, file.buffer)).toThrow('Invalid geometry derivative');
  expect(a.geometry.userData.levels).toBeUndefined();
  expect(b.geometry.userData.levels).toBeUndefined();
});

test.each(['truncated', 'trailing', 'misaligned', 'bad header'])('rejects %s payloads', kind => {
  const file = derivative();
  let bytes = file;
  if (kind === 'truncated') bytes = file.slice(0, -4);
  if (kind === 'misaligned') bytes = file.slice(0, -1);
  if (kind === 'trailing') { bytes = new Uint8Array(file.length + 4); bytes.set(file); }
  if (kind === 'bad header') new DataView(bytes.buffer).setUint32(0, 0xffffffff, true);
  const { group, a } = fixture();
  expect(() => unpackLevels(group, bytes.buffer)).toThrow('Invalid geometry derivative');
  expect(a.geometry.userData.levels).toBeUndefined();
});

test('empty fur surfaces are valid when no authored vertices carry hair', () => {
  const { group, a } = fixture();
  a.geometry.userData.fur = [new BufferGeometry().setIndex([])];
  const file = packLevels(group), fresh = fixture();
  unpackLevels(fresh.group, file.buffer);
  expect(fresh.a.geometry.userData.fur[0].index.count).toBe(0);
});
