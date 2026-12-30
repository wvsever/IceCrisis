import { describe, expect, it } from 'vitest';
import { Group, Vector3 } from 'three';
import { diagnosticCamera } from '../src/camera/diagnostic-camera';
import { DIAGNOSTIC_VIEWS, diagnosticCameraRequest } from '../src/camera/diagnostic-view';

function rig() {
  const model = new Group();
  for (const [name, x, y, z] of [
    ['head', 0, 0.65, 0.6], ['paw.L', 0.16, 0.08, 0.36], ['fingers.L', 0.16, 0.04, 0.46],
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
