import { describe, expect, it } from 'vitest';
import { AnimationClip, Bone, BoxGeometry, Float32BufferAttribute, Group, MeshStandardMaterial,
  QuaternionKeyframeTrack, Skeleton, SkinnedMesh, Uint16BufferAttribute } from 'three';
import { registerBearRig } from '../src/assets/bear-rig-provenance';

function fixture() {
  const root = new Group(), parent = new Bone(), child = new Bone();
  parent.name = 'root'; child.name = 'jaw'; parent.add(child); root.add(parent);
  const geometry = new BoxGeometry(), count = geometry.attributes.position!.count;
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  const weights = new Float32Array(count * 4); for (let i=0; i<count; i++) weights[i*4] = 1;
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  root.add(mesh); root.updateMatrixWorld(true);
  mesh.bind(new Skeleton([parent, child]));
  const track = new QuaternionKeyframeTrack('jaw.quaternion', [0,1], [0,0,0,1,0,0,0,1]);
  root.animations = [new AnimationClip('idle', 1, [track])];
  return { root, parent, child, mesh, track, rig: registerBearRig(root, [mesh]) };
}
describe('decoded bear rig bindings', () => {
  it('observes original skeleton and clip bindings despite ordinary pose changes', () => {
    const f = fixture();
    f.child.rotation.x = 0.4;
    expect(f.rig.observe()).toMatchObject({ schemaVersion: 1,
      skeletons: [{ index: 0, bones: [{ name: 'root', parent: -1 }, { name: 'jaw', parent: 0 }] }],
      meshBindings: [{ index: 0, skeleton: 0 }], shellSkeleton: null,
      clips: [{ name: 'idle', duration: 1, tracks: 1, targets: 1, keys: 2 }] });
    const shell = new SkinnedMesh(f.mesh.geometry, f.mesh.material);
    shell.bind(f.mesh.skeleton, f.mesh.bindMatrix);
    expect(f.rig.observe(shell).shellSkeleton).toBe(0);
    shell.skeleton = new Skeleton([f.parent, f.child]);
    expect(() => f.rig.observe(shell)).toThrow('coat skeleton');
  });
  it('rejects same-name replacement, hierarchy changes and altered inverse binds', () => {
    let f = fixture(); f.mesh.skeleton = new Skeleton([f.parent, f.child]);
    expect(() => f.rig.observe()).toThrow('skin binding');
    f = fixture(); f.root.add(f.child);
    expect(() => f.rig.observe()).toThrow('bone hierarchy');
    f = fixture(); f.mesh.skeleton.boneInverses[0]!.elements[0] = 2;
    expect(() => f.rig.observe()).toThrow('inverse bind');
  });
  it('rejects renamed or substituted tracks and clips', () => {
    let f = fixture(); f.root.animations[0] = f.root.animations[0]!.clone();
    expect(() => f.rig.observe()).toThrow('animation clip');
    f = fixture(); f.track.name = 'root.quaternion';
    expect(() => f.rig.observe()).toThrow('track binding');
    f = fixture(); f.track.values = f.track.values.slice();
    expect(() => f.rig.observe()).toThrow('track binding');
  });
});
