import { describe, expect, it } from 'vitest';
import { Bone, Group, PerspectiveCamera, Skeleton, SkinnedMesh } from 'three';
import { BearPoseDiagnostics, poseMeasurements } from '../src/rendering/diagnostic-bear-pose';
import type { PawContactDiagnostic } from '../src/rendering/contact';

function fixture() {
  const model = new Group(), root = new Bone(); root.name = 'root'; model.add(root);
  const bones = [root];
  for (const side of ['L', 'R']) for (const names of [['upperarm','forearm','paw','fingers'],['thigh','shin','foot','toes']]) {
    let parent = root;
    names.forEach((name, i) => {
      const bone = new Bone(); bone.name = name + '.' + side;
      bone.position.set(i ? 0 : side === 'L' ? 0.2 : -0.2, i ? -0.15 : 0.6, i === 3 ? 0.1 : 0);
      parent.add(bone); bones.push(bone); parent = bone;
    });
  }
  const mesh = new SkinnedMesh(); model.add(mesh);
  model.updateMatrixWorld(true); mesh.bind(new Skeleton(bones));
  const camera = new PerspectiveCamera(40, 16 / 9, 0.04, 100);
  camera.position.set(2, 1, 3); camera.lookAt(0,0.3,0);
  const blend = { clips: [{ name: 'idle', duration: 1, time: 0, weight: 1 }] };
  const paws: PawContactDiagnostic[] = ['fingers.L','fingers.R','toes.L','toes.R'].map(joint => ({
    joint, supported: false, x: null, z: null, soleY: null, supportY: null, clearanceMetres: null, shade: 0,
  }));
  return {model, root, bones, camera, blend, paws};
}

describe('actual skin-bound diagnostic pose', () => {
  it('reports deterministic joint and limb measurements without modifying the rig', () => {
    const f = fixture(), diag = new BearPoseDiagnostics(f.model, 'metrics');
    const before = f.bones.map(bone => bone.quaternion.toArray());
    const report = diag.sample(f.camera, f.blend, f.paws);
    expect(report).toEqual(diag.sample(f.camera, f.blend, f.paws));
    expect(report.joints).toHaveLength(17);
    expect(report.limbs).toHaveLength(4);
    expect(report.limbs[0]!.flexionDegrees).toBeCloseTo(0, 8);
    expect(report.overlaySegments).toBe(0);
    expect(f.bones.map(bone => bone.quaternion.toArray())).toEqual(before);
  });
  it('keeps actual measurements and overlay geometry constant across camera projections', () => {
    const f = fixture(), diag = new BearPoseDiagnostics(f.model, 'skeleton');
    const first = diag.sample(f.camera, f.blend, f.paws);
    const overlay = Array.from(diag.overlay!.geometry.getAttribute('position').array);
    f.camera.position.set(-2, 1, 3); f.camera.lookAt(0,0.3,0);
    const second = diag.sample(f.camera, f.blend, f.paws);
    expect(second.joints.map(j=>j.projection)).not.toEqual(first.joints.map(j=>j.projection));
    expect(poseMeasurements(second)).toEqual(poseMeasurements(first));
    expect(Array.from(diag.overlay!.geometry.getAttribute('position').array)).toEqual(overlay);
    f.root.position.x = 0.1;
    expect(poseMeasurements(diag.sample(f.camera, f.blend, f.paws))).not.toEqual(poseMeasurements(first));
    diag.overlay!.geometry.dispose();
    (diag.overlay!.material as import('three').Material).dispose();
  });
  it('updates only the owned overlay from the current bone positions', () => {
    const f = fixture(), diag = new BearPoseDiagnostics(f.model, 'skeleton');
    const a = diag.sample(f.camera, f.blend, f.paws);
    expect(a.overlaySegments).toBe(16);
    const positions = diag.overlay!.geometry.getAttribute('position');
    expect(positions.count).toBe(32);
    f.root.position.x = 2;
    const b = diag.sample(f.camera, f.blend, f.paws);
    expect(b.joints[0]!.world[0]).toBe(2);
    expect(positions.getX(0)).toBeCloseTo(2);
    expect(b.limbs[0]!.upperMetres).toBeCloseTo(a.limbs[0]!.upperMetres);
    diag.overlay!.geometry.dispose();
    (diag.overlay!.material as import('three').Material).dispose();
  });
  it('rejects missing skin, ambiguous names and missing limb bones', () => {
    expect(() => new BearPoseDiagnostics(new Group(), 'metrics')).toThrow('skin-bound');
    const f = fixture(); f.bones[1]!.name = 'root';
    expect(() => new BearPoseDiagnostics(f.model, 'metrics')).toThrow('Ambiguous');
    f.bones[1]!.name = 'unknown';
    expect(() => new BearPoseDiagnostics(f.model, 'metrics')).toThrow('Missing diagnostic limb');
  });
});
