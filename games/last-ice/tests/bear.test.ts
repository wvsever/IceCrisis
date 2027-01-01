import { AnimationClip, Bone, BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { expect, it } from 'vitest';
import { enliven } from '../src/view/bear';
import { copyOf } from '../src/view/bear-locks';

/** A body of two bones with its middle 0.5 above the ground. */
function body() {
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute([-0.3, 0, -0.6, 0.3, 0, -0.6, 0, 1, 0.6], 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], 4)); g.setAttribute('skinWeight', new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const hip = new Bone(), head = new Bone(); hip.name = 'hip'; head.name = 'head'; head.position.set(0, 0.8, 0.5); hip.add(head);
  const mesh = new SkinnedMesh(g, new MeshStandardMaterial()), model = new Group(); model.add(mesh, hip); model.updateMatrixWorld(true); mesh.bind(new Skeleton([hip, head])); return model;
}

it('a copy of the bear is drawn where it stands, also when the bear has been elsewhere', () => {
  const bear = body(), place = new Group(); place.add(bear); place.position.set(40, 12, -70); place.rotation.y = 2; place.scale.setScalar(1.7); place.updateMatrixWorld(true);
  const cub = clone(bear); cub.scale.setScalar(0.95); cub.position.set(0, 3, 45); enliven(cub, [new AnimationClip('idle', 1, [])], 0.95); cub.updateMatrixWorld(true);
  const mesh = cub.children.find((o) => o instanceof SkinnedMesh) as SkinnedMesh, ball = mesh.boundingSphere!.clone().applyMatrix4(mesh.matrixWorld), p = new Vector3();
  for (let n = 0; n < 3; n++) expect(ball.distanceToPoint(mesh.getVertexPosition(n, p).applyMatrix4(mesh.matrixWorld))).toBeLessThanOrEqual(0);
  expect(ball.radius).toBeLessThan(4); // Still small enough to leave the cub out behind the camera.
});

it('a copy taken while the bear wears its locks has its own skin again, and nothing of the locks', () => {
  const bear = body(), skin = bear.children[0]!, below = skin.clone(); below.name = 'bare'; bear.add(below); skin.visible = false;
  const meshes = copyOf(bear).children.filter((o) => o instanceof SkinnedMesh);
  expect(meshes.length).toBe(1); expect(meshes[0]!.visible).toBe(true); expect(skin.visible).toBe(false);
});
