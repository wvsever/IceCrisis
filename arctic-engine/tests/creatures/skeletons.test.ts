import { Bone, BufferGeometry, Group, Matrix4, MeshBasicMaterial, Skeleton, SkinnedMesh } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { expect, test } from 'vitest';
import { shareSkeletons } from '../../creatures/skeletons.ts';

function animal() {
  const root = new Bone(), tail = new Bone();
  root.name = 'root'; tail.name = 'tail'; root.add(tail);
  const model = new Group().add(root);
  for (let i = 0; i < 3; i++) {
    const mesh = new SkinnedMesh(new BufferGeometry(), new MeshBasicMaterial());
    model.add(mesh);
    mesh.bind(new Skeleton([root, tail], [new Matrix4(), new Matrix4()]), new Matrix4().makeTranslation(i, 0, 0));
  }
  return model;
}
const skins = (model: Group) => model.children.filter((o): o is SkinnedMesh => (o as SkinnedMesh).isSkinnedMesh);

test('the surfaces of one animal share a skeleton, two animals do not', () => {
  const original = animal(), a = clone(original) as Group, b = clone(original) as Group;
  expect(new Set(skins(a).map((m) => m.skeleton)).size).toBe(3);
  expect([shareSkeletons(a), shareSkeletons(b)]).toEqual([1, 1]);
  expect(new Set([...skins(a), ...skins(b)].map((m) => m.skeleton)).size).toBe(2);
  expect(skins(a).map((m) => m.bindMatrix.elements[12])).toEqual([0, 1, 2]);
  expect(skins(a)[2]!.skeleton.bones[0]!.parent).toBe(a);
});

test('a surface that was bound in another pose keeps its own', () => {
  const model = animal();
  skins(model)[1]!.skeleton.boneInverses[1]!.makeTranslation(0, 1, 0);
  expect(shareSkeletons(model)).toBe(2);
  expect(skins(model)[2]!.skeleton).toBe(skins(model)[0]!.skeleton);
});
