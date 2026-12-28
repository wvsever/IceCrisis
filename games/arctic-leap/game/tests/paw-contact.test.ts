import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { PawContacts, solveLeg, type LegPose, type ContactLimits } from '../src/rendering/paw-contact';
import { floePose, floeTop, toWorld, type Floe } from '../src/simulation/course';

const still = { amplitude: 0, rate: 1, phase: 0 };
const floe: Floe = { id: 0, model: 'ice-floe-a', anchor: { x: 0, z: 0 }, heading: 0,
  driftX: { amplitude: 0.3, rate: 1, phase: 0 }, driftZ: still, turn: { amplitude: 0.4, rate: 1, phase: 0 } };
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const bounds: ContactLimits = { reach: 0.12, minFlex: 0.1, maxFlex: 2.8, maxCorrection: 0.8 };
const all = { FL: true, FR: true, HL: true, HR: true };
const none = { FL: false, FR: false, HL: false, HR: false };
function leg(x = 0, z = 0, lift = 0): LegPose {
  const y = floeTop(floe);
  return { root: v(x, y + 0.34 + lift, z), joint: v(x, y + 0.20 + lift, z + 0.08),
    end: v(x, y + 0.035 + lift, z), sole: v(x, y + lift, z) };
}
const limits = { FL: bounds, FR: bounds, HL: bounds, HR: bounds };
const poses = (lift = 0) => ({ FL: leg(0.12, 0.23, lift), FR: leg(-0.12, 0.23, lift), HL: leg(0.12, -0.18, lift), HR: leg(-0.12, -0.18, lift) });

describe('bounded paw IK', () => {
  it('preserves both segment lengths, reaches the target and leaves input intact', () => {
    const pose = leg(), before = pose.joint.clone(), target = pose.end.clone().add(v(0.02, 0.01, 0));
    const solved = solveLeg(pose, target, bounds)!;
    expect(solved.end.distanceTo(target)).toBeLessThan(1e-10);
    expect(solved.joint.distanceTo(pose.root)).toBeCloseTo(pose.joint.distanceTo(pose.root), 10);
    expect(solved.end.distanceTo(solved.joint)).toBeCloseTo(pose.end.distanceTo(pose.joint), 10);
    expect(pose.joint.equals(before)).toBe(true);
  });
  it('rejects unreachable, singular, nonfinite and over-limit targets', () => {
    const pose = leg();
    expect(solveLeg(pose, pose.end.clone().add(v(1, 0, 0)), bounds)).toBeNull();
    expect(solveLeg(pose, pose.root, { ...bounds, reach: 1 })).toBeNull();
    expect(solveLeg(pose, v(NaN, 0, 0), bounds)).toBeNull();
    expect(solveLeg(pose, pose.end.clone().add(v(0.02, 0.01, 0)), { ...bounds, maxCorrection: 0 })).toBeNull();
    expect(solveLeg(pose, pose.end, { ...bounds, minFlex: 2.8, maxFlex: 3 })).toBeNull();
  });
});

describe('authoritative four-paw contact targets', () => {
  it('corrects independent idle and crouch penetration without touching input', () => {
    const contact = new PawContacts(), input = poses(-0.01), before = input.FL.sole.clone();
    const result = contact.update('ice', floe, 0, all, input, limits);
    expect(Object.keys(result)).toHaveLength(4);
    for (const correction of Object.values(result)) {
      expect(correction.penetrationBefore).toBeCloseTo(0.01);
      expect(correction.penetrationAfter).toBeLessThan(1e-9);
      expect(correction.errorAfter).toBeLessThan(1e-9);
      expect(correction.normal.toArray()).toEqual([0, 1, 0]);
    }
    expect(input.FL.sole.equals(before)).toBe(true);
  });
  it('holds a local anchor through both translation and rotation with zero target slip', () => {
    const contact = new PawContacts(), input = poses();
    expect(contact.update('ice', floe, 0, all, input, limits).FL).toBeDefined();
    for (let i = 1; i <= 5; i++) {
      const t = i / 60, expected = toWorld(floePose(floe, t), input.FL.sole.x, input.FL.sole.z);
      const correction = contact.update('ice', floe, t, all, input, limits).FL!;
      expect(correction.end.x).toBeCloseTo(expected.x, 9);
      expect(correction.end.z).toBeCloseTo(expected.z, 9);
      expect(correction.sliding).toBeLessThan(1e-9);
    }
  });
  it('releases individual swing paws and clears all anchors during flight and swimming', () => {
    const contact = new PawContacts(), input = poses();
    contact.update('ice', floe, 0, all, input, limits);
    expect(Object.keys(contact.update('ice', floe, 0.01, { ...all, FL: false, HR: false }, input, limits))).toEqual(['FR', 'HL']);
    expect(contact.update('air', floe, 0.02, all, input, limits)).toEqual({});
    expect(contact.update('swim', floe, 0.03, all, input, limits)).toEqual({});
    expect(contact.update('ice', floe, 0.04, all, input, limits).FL?.sliding).toBeNull();
  });
  it('permits only explicitly planted forepaws during climbing', () => {
    const contact = new PawContacts();
    expect(Object.keys(contact.update('climb', floe, 0, all, poses(), limits))).toEqual(['FL', 'FR']);
    expect(contact.update('climb', floe, 0.01, none, poses(), limits)).toEqual({});
  });
  it('does not plant over water or recapture an unreachable lock until swing', () => {
    const contact = new PawContacts(), input = poses();
    expect(contact.update('ice', floe, 0, all, { ...input, FL: leg(10, 0) }, limits).FL).toBeUndefined();
    expect(contact.update('ice', floe, 0.01, all, input, limits).FL).toBeUndefined();
    contact.update('ice', floe, 0.02, none, input, limits);
    expect(contact.update('ice', floe, 0.03, all, input, limits).FL).toBeDefined();
    expect(contact.update('ice', floe, 0.04, all, { ...input, FL: leg(1, 0) }, limits).FL).toBeUndefined();
    expect(contact.update('ice', floe, 0.05, all, input, limits).FL).toBeUndefined();
    contact.reset();
    expect(contact.update('ice', floe, 0, all, input, limits).FL?.sliding).toBeNull();
  });
});
