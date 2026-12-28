import { describe, expect, it } from 'vitest';
import { Bone, Object3D, Quaternion, Vector3 } from 'three';
import { SkeletalPawContacts } from '../src/rendering/skeletal-paw-contact';
import type { ContactLimits } from '../src/rendering/paw-contact';
import { floeTop, type Floe } from '../src/simulation/course';

const still = { amplitude: 0, rate: 1, phase: 0 };
const floe: Floe = { id: 0, model: 'ice-floe-a', anchor: { x: 0, z: 0 }, heading: 0,
  driftX: { amplitude: 0.1, rate: 1, phase: 0 }, driftZ: still, turn: { amplitude: 0.2, rate: 1, phase: 0 } };
const limit: ContactLimits = { reach: 0.12, minFlex: 0.05, maxFlex: 2.8, maxCorrection: 0.8 };
const limits = { FL: limit, FR: limit, HL: limit, HR: limit };
const all = { FL: true, FR: true, HL: true, HR: true };
const bone = (name: string, parent: Object3D, x: number, y: number, z: number) => {
  const b = new Bone(); b.name = name; b.position.set(x, y, z); parent.add(b); return b;
};
function rig() {
  const model = new Object3D(), body = bone('body', model, 0, 0, 0);
  const limbs: Bone[][] = [];
  for (const front of [true, false]) for (const side of ['L', 'R']) {
    const suffix = side === 'L' ? '.L' : 'R';
    const names = front ? ['upperarm', 'forearm', 'paw', 'fingers'] : ['thigh', 'shin', 'foot', 'toes'];
    const upper = bone(names[0]! + suffix, body, side === 'L' ? 0.12 : -0.12, 0.42, front ? 0.22 : -0.18);
    const lower = bone(names[1]! + suffix, upper, 0, -0.17, front ? -0.08 : 0.08);
    const foot = bone(names[2]! + suffix, lower, 0, -0.162, front ? 0.08 : -0.08);
    const tip = bone(names[3]! + suffix, foot, 0, -0.062, 0.055);
    limbs.push([upper, lower, foot, tip]);
  }
  model.updateMatrixWorld(true);
  return { model, body, limbs };
}
const worldSole = (tip: Bone) => tip.localToWorld(new Vector3(0, -0.026, 0));

describe('canonical skeletal paw correction', () => {
  it('updates all four independent chains in world space, preserving lengths and foot orientation', () => {
    const { model, body, limbs } = rig(), ik = new SkeletalPawContacts(model);
    expect(ik.supportedPaws).toEqual(['FL', 'FR', 'HL', 'HR']);
    model.position.set(0.1, floeTop(floe), -0.2); model.rotation.y = 0.37;
    body.position.y = -0.01;
    model.updateMatrixWorld(true);
    const transforms = limbs.flat().map(b => b.position.clone());
    const before = limbs.map(l => l[2]!.getWorldQuaternion(new Quaternion()));
    const corrections = ik.apply('ice', floe, 0, all, limits);
    expect(Object.keys(corrections)).toHaveLength(4);
    for (const c of Object.values(corrections)) {
      expect(c.rejected).toBe(false); expect(c.penetrationBefore).toBeCloseTo(0.01);
      expect(c.errorAfter).toBeLessThan(1e-5); expect(c.penetrationAfter).toBeLessThan(1e-5);
    }
    limbs.forEach((l, i) => {
      expect(worldSole(l[3]!).y).toBeCloseTo(floeTop(floe), 5);
      expect(l[2]!.getWorldQuaternion(new Quaternion()).angleTo(before[i]!)).toBeLessThan(1e-6);
    });
    limbs.flat().forEach((b, i) => expect(b.position.equals(transforms[i]!)).toBe(true));
    expect(body.position.y).toBe(-0.01);
  });
  it('restores the evaluated quaternions before the next pose and rejects double application', () => {
    const { model, body, limbs } = rig(), ik = new SkeletalPawContacts(model);
    model.position.y = floeTop(floe); body.position.y = -0.01;
    const before = limbs.flat().map(b => b.quaternion.clone());
    expect(ik.apply('ice', floe, 0, all, limits).FL?.rejected).toBe(false);
    expect(ik.apply('ice', floe, 0, all, limits)).toEqual({});
    ik.release();
    limbs.flat().forEach((b, i) => expect(b.quaternion.equals(before[i]!)).toBe(true));
    expect(ik.apply('ice', floe, 1 / 60, all, limits).FL?.sliding).toBeLessThan(1e-5);
    ik.reset();
    expect(ik.apply('air', floe, 2 / 60, all, limits)).toEqual({});
    expect(ik.apply('ice', floe, 3 / 60, all, limits).FL?.sliding).toBeNull();
  });
  it('fails closed on missing, duplicate, incompatible or scaled limbs', () => {
    const { model, limbs } = rig();
    limbs[0]![3]!.removeFromParent();
    bone('upperarmR', model, 0, 0, 0);
    limbs[2]![3]!.position.y -= 0.01;
    expect(new SkeletalPawContacts(model).supportedPaws).toEqual(['HR']);
    model.scale.set(1, 2, 1);
    expect(new SkeletalPawContacts(model).supportedPaws).toEqual([]);
  });
  it('clears slip continuity on a swing or unsupported frame', () => {
    const { model } = rig(), ik = new SkeletalPawContacts(model);
    model.position.y = floeTop(floe);
    expect(ik.apply('ice', floe, 0, all, limits).FL?.sliding).toBeNull();
    ik.release();
    expect(ik.apply('ice', floe, 1 / 60, { ...all, FL: false }, limits).FL).toBeUndefined();
    ik.release();
    expect(ik.apply('ice', floe, 2 / 60, all, limits).FL?.sliding).toBeNull();
  });
});
