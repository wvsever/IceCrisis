/** Versioned, additive rig extension to the existing schema 7 receipt.
 * No artistic, biomechanical or GPU skinning acceptance is implied. */
const require = (condition, message) => { if (!condition) throw Error('VPT rig provenance: ' + message); };
const clipsRequired = ['idle', 'walk', 'run', 'crouch', 'launch', 'airborne', 'land', 'catch', 'swim', 'climb'];
export function verifyRigProvenance(instance, animation, tick, surface) {
  const rig = instance.rig;
  require(rig?.schemaVersion === 1 && Array.isArray(rig.skeletons) && rig.skeletons.length > 0 &&
    rig.skeletons.every((s, index) => s.index === index && Array.isArray(s.bones) && s.bones.length > 0 &&
      s.bones.every((b, i) => typeof b.name === 'string' && b.name.length > 0 &&
        Number.isSafeInteger(b.parent) && b.parent >= -1 && b.parent < s.bones.length && b.parent !== i)),
    'missing or malformed decoded skeleton');
  require(Array.isArray(rig.meshBindings) && rig.meshBindings.length > 0 &&
    new Set(rig.meshBindings.map(b => b.index)).size === rig.meshBindings.length &&
    rig.meshBindings.every(b => Number.isSafeInteger(b.index) && b.index >= 0 &&
      b.index < instance.meshes.length && Number.isSafeInteger(b.skeleton) && b.skeleton >= 0 &&
      b.skeleton < rig.skeletons.length) &&
    (surface === 'coat' ? Number.isSafeInteger(rig.shellSkeleton) && rig.shellSkeleton >= 0 &&
      rig.shellSkeleton < rig.skeletons.length && rig.meshBindings.some(b => b.skeleton === rig.shellSkeleton) :
      rig.shellSkeleton === null), 'wrong actual skin or coat skeleton binding');
  require(Array.isArray(rig.clips) && rig.clips.length === instance.animationClips.length &&
    new Set(rig.clips.map(c => c.name)).size === rig.clips.length &&
    clipsRequired.every(name => instance.animationClips.includes(name)) &&
    rig.clips.every((c, i) => c.name === instance.animationClips[i] && Number.isFinite(c.duration) && c.duration > 0 &&
      Number.isSafeInteger(c.tracks) && c.tracks > 0 && Number.isSafeInteger(c.targets) &&
      c.targets > 0 && c.targets <= c.tracks && Number.isSafeInteger(c.keys) && c.keys >= c.tracks),
    'missing or incompatible decoded animation clips');
  require(animation?.schema === 1 && animation.tick === tick && Array.isArray(animation.clips) &&
    animation.clips.length === rig.clips.length &&
    animation.clips.every((c, i) => c.name === rig.clips[i].name && c.duration === rig.clips[i].duration &&
      Number.isFinite(c.time) && c.time >= 0 && c.time <= c.duration &&
      Number.isFinite(c.weight) && c.weight >= 0 && c.weight <= 1) &&
    Math.abs(animation.clips.reduce((sum,c) => sum+c.weight, 0) - 1) <= 1e-6,
    'missing or incompatible presented animation mixer state');
  return { schemaVersion: 1, status: 'decoded-rig-and-presented-clips-matched',
    skeletonCount: rig.skeletons.length, skinnedMeshCount: rig.meshBindings.length,
    clipCount: rig.clips.length };
}
