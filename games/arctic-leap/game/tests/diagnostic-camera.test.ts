import { describe, expect, it } from 'vitest';
import { Group, Vector3 } from 'three';
import { diagnosticCamera } from '../src/camera/diagnostic-camera';
import { DIAGNOSTIC_VIEWS, diagnosticCameraRequest } from '../src/camera/diagnostic-view';

function rig() {
  const model = new Group();
  for (const [name, x, y, z] of [
    ['head', 0, 0.65, 0.6], ['lid.L', 0.05, 0.69, 0.66], ['lid.R', -0.05, 0.69, 0.66],
    ['lidlow.L', 0.05, 0.69, 0.66], ['lidlow.R', -0.05, 0.69, 0.66],
    ['ear.L', 0.08, 0.74, 0.55], ['ear.R', -0.08, 0.74, 0.55], ['neck1', 0, 0.68, 0.35], ['chest', 0, 0.52, 0.15], ['pelvis', 0, 0.5, -0.3],
    ['upperarm.L', 0.15, 0.48, 0.25], ['upperarm.R', -0.15, 0.48, 0.25],
    ['thigh.L', 0.17, 0.44, -0.3], ['thigh.R', -0.17, 0.44, -0.3], ['paw.L', 0.16, 0.08, 0.36], ['fingers.L', 0.16, 0.04, 0.46],
    ['paw.R', -0.16, 0.08, 0.36], ['fingers.R', -0.16, 0.04, 0.46],
    ['foot.L', 0.16, 0.08, -0.4], ['toes.L', 0.16, 0.04, -0.3],
    ['foot.R', -0.16, 0.08, -0.4], ['toes.R', -0.16, 0.04, -0.3],
  ] as const) {
    const part = new Group(); part.name = name; part.position.set(x, y, z); model.add(part);
  }
  return model;
}
describe('non-release anatomical camera', () => {
  it('requires explicit build, loopback and debug; unknown views fail closed', () => {
    expect(diagnosticCameraRequest(null, false, false, 'example.org')).toBeUndefined();
    expect(diagnosticCameraRequest('face', true, true, 'localhost')).toBe('face');
    expect(() => diagnosticCameraRequest('face', false, true, 'localhost')).toThrow();
    expect(() => diagnosticCameraRequest('face', true, false, 'localhost')).toThrow();
    expect(() => diagnosticCameraRequest('face', true, true, 'example.org')).toThrow();
    expect(() => diagnosticCameraRequest('arbitrary', true, true, 'localhost')).toThrow();
  });
  it('centres every fixed view at its actual posed landmark with no transform mutation', () => {
    const model = rig(); model.position.set(1, 0.5, 2); model.rotation.y = Math.PI / 2;
    const before = model.children.map(part => part.position.toArray());
    for (const view of DIAGNOSTIC_VIEWS) {
      const a = diagnosticCamera(view, model, Math.PI / 2, 16 / 9);
      const b = diagnosticCamera(view, model, Math.PI / 2, 16 / 9);
      expect(a.evidence).toEqual(b.evidence);
      expect(a.camera.position.toArray()).toEqual(b.camera.position.toArray());
      expect(a.evidence.targetProjection.inFrustum).toBe(true);
      for (const value of a.evidence.targetProjection.ndc!.slice(0, 2)) expect(value).toBeCloseTo(0, 9);
    }
    expect(model.position.toArray()).toEqual([1, 0.5, 2]);
    expect(model.children.map(part => part.position.toArray())).toEqual(before);
  });
  it('preserves fixed mirrored quarter views and joint-relative regional framing', () => {
    const model = rig(), aspect = 16 / 9;
    const rearL = diagnosticCamera('rear-left-quarter', model, 0, aspect);
    const rearR = diagnosticCamera('rear-right-quarter', model, 0, aspect);
    expect(rearL.camera.position.x).toBeGreaterThan(0);
    expect(rearL.camera.position.z).toBeLessThan(0);
    expect(rearL.camera.position.x).toBeCloseTo(-rearR.camera.position.x, 9);
    expect(rearL.camera.position.z).toBeCloseTo(rearR.camera.position.z, 9);
    const frontL = diagnosticCamera('three-quarter', model, 0, aspect);
    const frontR = diagnosticCamera('front-right-quarter', model, 0, aspect);
    expect(frontL.camera.position.x).toBeCloseTo(-frontR.camera.position.x, 9);
    const regional = diagnosticCamera('forelimb-left', model, 0, aspect);
    const arm = model.getObjectByName('upperarm.L')!;
    expect(regional.evidence.landmark).toBe('upperarm.L+paw.L');
    expect(regional.evidence.target).toEqual(arm.getWorldPosition(new Vector3()).lerp(
      model.getObjectByName('paw.L')!.getWorldPosition(new Vector3()), 0.5).toArray());
    expect(regional.camera.position.distanceTo(new Vector3(...regional.evidence.target))).toBeCloseTo(1.2, 9);
    model.remove(arm);
    expect(() => diagnosticCamera('forelimb-left', model, 0, aspect)).toThrow('landmark unavailable');
  });
  it('anchors closeups at actual rig landmarks and rejects missing ones', () => {
    const model = rig(), aspect = 16 / 9;
    const left = diagnosticCamera('eye-left', model, 0, aspect);
    const right = diagnosticCamera('eye-right', model, 0, aspect);
    expect(left.evidence.landmark).toBe('lid.L');
    expect(left.evidence.target).toEqual(model.getObjectByName('lid.L')!.getWorldPosition(new Vector3()).toArray());
    expect(left.camera.position.x).toBeCloseTo(-right.camera.position.x, 9);
    expect(left.camera.position.distanceTo(new Vector3(...left.evidence.target))).toBeCloseTo(0.36, 9);
    const toe = diagnosticCamera('hind-toes-claws-right', model, 0, aspect);
    expect(toe.evidence.landmark).toBe('toes.R');
    expect(toe.evidence.target).toEqual(model.getObjectByName('toes.R')!.getWorldPosition(new Vector3()).toArray());
    const lid = model.getObjectByName('lidlow.L')!;
    model.remove(lid);
    expect(() => diagnosticCamera('eyelids-left', model, 0, aspect)).toThrow('landmark unavailable');
  });
  it('uses fixed opposite side angles and actual named joint targets, not bounds-fitting or fallback', () => {
    const model = rig();
    const left = diagnosticCamera('left', model, 0, 16 / 9), right = diagnosticCamera('right', model, 0, 16 / 9);
    expect(left.camera.position.x).toBeCloseTo(-right.camera.position.x, 9);
    expect(left.camera.position.x).toBeGreaterThan(0);
    const face = diagnosticCamera('face', model, 0, 16 / 9);
    const head = model.getObjectByName('head')!;
    expect(face.evidence.target).toEqual(head.localToWorld(new Vector3(0, 0.11, 0)).toArray());
    const paw = diagnosticCamera('front-left-paw', model, 0, 16 / 9);
    expect(paw.evidence.target).toEqual(model.getObjectByName('paw.L')!.getWorldPosition(new Vector3()).lerp(
      model.getObjectByName('fingers.L')!.getWorldPosition(new Vector3()), 0.5).toArray());
    model.remove(head);
    expect(() => diagnosticCamera('face', model, 0, 16 / 9)).toThrow('landmark unavailable');
  });
});
