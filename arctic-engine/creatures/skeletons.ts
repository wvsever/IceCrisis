import type { Object3D, Skeleton, SkinnedMesh } from 'three';

const same = (a: Skeleton, b: Skeleton) => a.bones.length === b.bones.length && a.bones.every((bone, i) => bone === b.bones[i])
  && a.boneInverses.every((m, i) => m.equals(b.boneInverses[i]!));

/** Lets all surfaces of one animal use the same skeleton. Loading and cloning give each its own copy, and every copy is worked out and sent to the graphics card for every picture. Returns how many are left. */
export function shareSkeletons(model: Object3D): number {
  const kept: Skeleton[] = [];
  model.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const known = kept.find((s) => same(s, mesh.skeleton));
    // Not `bind`: the surface keeps the place it was bound at.
    if (known) mesh.skeleton = known; else kept.push(mesh.skeleton);
  });
  return kept.length;
}
