import { PropertyBinding, type AnimationClip, type Bone, type KeyframeTrack, type Matrix4,
  type Mesh, type Object3D, type Skeleton, type SkinnedMesh } from 'three';

interface RegisteredSkeleton { skeleton: Skeleton; bones: { bone: Bone; name: string; parent: Object3D | null; inverse: Matrix4 }[] }
interface RegisteredBinding { mesh: SkinnedMesh; index: number; skeleton: number; bindMatrix: Matrix4 }
interface RegisteredTrack { track: KeyframeTrack; name: string; target: Object3D; times: KeyframeTrack['times'];
  values: KeyframeTrack['values']; interpolation: ReturnType<KeyframeTrack['getInterpolation']>; valueSize: number }
interface RegisteredClip { clip: AnimationClip; name: string; duration: number; tracks: RegisteredTrack[] }

const contained = (root: Object3D, node: Object3D) => {
  for (let at: Object3D | null = node; at; at = at.parent) if (at === root) return true;
  return false;
};
const targetOf = (root: Object3D, track: KeyframeTrack) =>
  PropertyBinding.findNode(root, PropertyBinding.parseTrackName(track.name).nodeName ?? '') as Object3D | null;

/** Capture source rig identities once, after SkeletonUtils.clone/shareSkeletons
 * and before AnimationMixer or procedural posing. Not a pose or GPU readback. */
export function registerBearRig(root: Object3D, meshes: readonly Mesh[]) {
  const skeletons: RegisteredSkeleton[] = [], bindings: RegisteredBinding[] = [];
  meshes.forEach((mesh, index) => {
    const skinned = mesh as SkinnedMesh;
    if (!skinned.isSkinnedMesh) return;
    const skeleton = skinned.skeleton;
    let at = skeletons.findIndex(row => row.skeleton === skeleton);
    if (at < 0) {
      if (!skeleton.bones.length || skeleton.bones.length !== skeleton.boneInverses.length ||
          new Set(skeleton.bones).size !== skeleton.bones.length ||
          skeleton.bones.some(bone => !bone || !contained(root, bone)) ||
          skeleton.boneInverses.some(matrix => !matrix.elements.every(Number.isFinite)))
        throw Error('Invalid decoded bear skeleton');
      at = skeletons.length;
      skeletons.push({ skeleton, bones: skeleton.bones.map((bone, i) => ({
        bone, name: bone.name, parent: bone.parent, inverse: skeleton.boneInverses[i]!.clone(),
      })) });
    }
    if (!skinned.bindMatrix.elements.every(Number.isFinite))
      throw Error('Invalid decoded bear bind matrix');
    bindings.push({ mesh: skinned, index, skeleton: at, bindMatrix: skinned.bindMatrix.clone() });
  });
  const clips: RegisteredClip[] = root.animations.map(clip => {
    if (!clip.name || !Number.isFinite(clip.duration) || clip.duration <= 0)
      throw Error('Invalid decoded bear animation clip');
    return { clip, name: clip.name, duration: clip.duration, tracks: clip.tracks.map(track => {
      const target = targetOf(root, track), valueSize = track.getValueSize();
      if (!target || !contained(root, target) || !track.times.length ||
          !Number.isSafeInteger(valueSize) || valueSize < 1 ||
          track.values.length !== track.times.length * valueSize)
        throw Error('Unbound decoded bear animation track: ' + track.name);
      return { track, name: track.name, target, times: track.times, values: track.values,
        interpolation: track.getInterpolation(), valueSize };
    }) };
  });
  if (new Set(clips.map(clip => clip.name)).size !== clips.length)
    throw Error('Duplicate decoded bear animation clips');

  return { observe(shell?: Mesh) {
    for (const { skeleton, bones } of skeletons) {
      if (skeleton.bones.length !== bones.length || skeleton.boneInverses.length !== bones.length ||
          bones.some(({ bone, name, parent, inverse }, i) => skeleton.bones[i] !== bone ||
            bone.name !== name || bone.parent !== parent || !contained(root, bone) ||
            !skeleton.boneInverses[i]?.equals(inverse)))
        throw Error('Substituted bear bone hierarchy or inverse bind matrix');
    }
    for (const binding of bindings) {
      if (binding.mesh.skeleton !== skeletons[binding.skeleton]!.skeleton ||
          !binding.mesh.bindMatrix.equals(binding.bindMatrix) ||
          !binding.mesh.geometry.getAttribute('skinIndex') || !binding.mesh.geometry.getAttribute('skinWeight'))
        throw Error('Substituted bear skin binding');
    }
    if (root.animations.length !== clips.length || clips.some(({ clip, name, duration, tracks }, i) =>
      root.animations[i] !== clip || clip.name !== name || clip.duration !== duration ||
      clip.tracks.length !== tracks.length || tracks.some((entry, j) =>
        clip.tracks[j] !== entry.track || entry.track.name !== entry.name ||
        targetOf(root, entry.track) !== entry.target || entry.track.times !== entry.times ||
        entry.track.values !== entry.values || entry.track.getInterpolation() !== entry.interpolation ||
        entry.track.getValueSize() !== entry.valueSize)))
      throw Error('Substituted bear animation clip or track binding');
    let shellSkeleton: number | null = null;
    if (shell && (shell as SkinnedMesh).isSkinnedMesh) {
      const skinned = shell as SkinnedMesh;
      shellSkeleton = skeletons.findIndex(row => row.skeleton === skinned.skeleton);
      if (shellSkeleton < 0 || !bindings.some(binding => binding.skeleton === shellSkeleton &&
          skinned.bindMatrix.equals(binding.bindMatrix)) ||
          !skinned.geometry.getAttribute('skinIndex') || !skinned.geometry.getAttribute('skinWeight'))
        throw Error('Substituted bear coat skeleton binding');
    }
    return { schemaVersion: 1 as const,
      skeletons: skeletons.map(({ bones }, index) => ({ index, bones: bones.map(({ bone, name, parent }) => ({
        name, parent: bones.findIndex(row => row.bone === parent && row.bone !== bone),
      })) })),
      meshBindings: bindings.map(({ index, skeleton }) => ({ index, skeleton })),
      shellSkeleton, clips: clips.map(({ name, duration, tracks }) => ({ name, duration,
        tracks: tracks.length, targets: new Set(tracks.map(track => track.target)).size,
        keys: tracks.reduce((sum, track) => sum + track.times.length, 0) })),
    };
  } };
}
