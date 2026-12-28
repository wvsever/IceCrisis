import { describe, expect, it } from 'vitest';
import { authoredStance, CONTACT_SCHEDULE_SOURCE, continuousContactSamples, type ClipContribution } from '../src/rendering/authored-paw-stance';

const source = CONTACT_SCHEDULE_SOURCE;
const clip = (name: string, frame: number, length: number, weight = 1): ClipContribution =>
  ({ name, time: frame / 24, duration: length / 24, weight });
const none = { FL: false, FR: false, HL: false, HR: false };
const all = { FL: true, FR: true, HL: true, HR: true };
const stance = (c: ClipContribution) => authoredStance('ice', source, [c]);

describe('authored paw contact windows', () => {
  it('distinguishes all four walking stance phases and excludes heel strike and peel', () => {
    expect(stance(clip('walk', 5.2, 26))).toEqual({ FL: false, FR: true, HL: true, HR: false });
    expect(stance(clip('walk', 11.7, 26))).toEqual({ FL: true, FR: false, HL: true, HR: false });
    expect(stance(clip('walk', 0, 26)).HL).toBe(false);
    expect(stance(clip('walk', 26 * 0.6, 26)).HL).toBe(false);
    expect(stance(clip('walk', 26 * 0.8, 26)).HL).toBe(false);
  });
  it('does not pin a running paw through aerial phases or the loop seam', () => {
    expect(stance(clip('run', 13 * 0.2, 13))).toEqual({ FL: false, FR: false, HL: true, HR: true });
    expect(stance(clip('run', 13 * 0.85, 13))).toEqual(none);
    expect(stance(clip('run', 13, 13))).toEqual(stance(clip('run', 0, 13)));
  });
  it('allows the authored idle paw shifts and crouch repositioning', () => {
    expect(stance(clip('idle', 50, 288))).toEqual(all);
    expect(stance(clip('idle', 84, 288))).toEqual({ ...all, FR: false });
    expect(stance(clip('idle', 246, 288))).toEqual({ ...all, FR: false });
    expect(stance(clip('crouch', 5, 14))).toEqual({ FL: true, FR: true, HL: false, HR: false });
    expect(stance(clip('crouch', 14, 14))).toEqual(all);
  });
  it('waits for authoritative landing and follows staged contact and recovery', () => {
    const land = clip('land', 6, 20);
    expect(authoredStance('air', source, [land])).toEqual(none);
    expect(stance(land)).toEqual({ FL: true, FR: true, HL: false, HR: false });
    expect(stance(clip('land', 9, 20))).toEqual(all);
    expect(stance(clip('land', 14, 20))).toEqual({ ...all, FL: false });
    expect(stance(clip('land', 20, 20))).toEqual(all);
  });
  it('only authorizes the top forepaw climbing grips, not wall pushes or water', () => {
    const climb = (f: number) => authoredStance('climb', source, [clip('climb', f, 40)]);
    expect(climb(5)).toEqual(none);
    expect(climb(8)).toEqual({ ...none, FL: true });
    expect(climb(15)).toEqual({ ...none, FL: true, FR: true });
    expect(climb(28)).toEqual(none);
    expect(climb(38)).toEqual({ ...none, FL: true, FR: true });
    expect(authoredStance('swim', source, [clip('climb', 38, 40)])).toEqual(none);
  });
  it('requires unanimous actual blend contributions including interrupted actions', () => {
    const idle = clip('idle', 50, 288, 0.5), walk = clip('walk', 5.2, 26, 0.5);
    expect(authoredStance('ice', source, [idle, walk])).toEqual(stance(walk));
    expect(authoredStance('ice', source, [idle, clip('launch', 2, 9, 0.01)])).toEqual(none);
    expect(authoredStance('ice', source, [idle, clip('launch', 2, 9, 0)])).toEqual(all);
  });
  it('fails closed without explicit schedule correspondence, on bad durations and invalid samples', () => {
    const idle = clip('idle', 10, 288);
    expect(authoredStance('ice', undefined, [idle])).toEqual(none);
    expect(authoredStance('ice', 'other', [idle])).toEqual(none);
    for (const bad of [{ ...idle, duration: 1 }, { ...idle, time: NaN }, { ...idle, time: -1 },
      { ...idle, weight: NaN }, { ...idle, weight: -1 }, { ...idle, name: 'custom' }]) {
      expect(stance(bad)).toEqual(none);
    }
    expect(authoredStance('ice', source, [idle, idle])).toEqual(none);
  });
});

describe('contact sample continuity', () => {
  it('accepts a short forward step and forward loop wrap, but not a seek or missed frame', () => {
    expect(continuousContactSamples([clip('walk', 5, 26)], [clip('walk', 5.5, 26)])).toBe(true);
    expect(continuousContactSamples([clip('walk', 25.75, 26)], [clip('walk', 0.25, 26)])).toBe(true);
    expect(continuousContactSamples([clip('walk', 5, 26)], [clip('walk', 7, 26)])).toBe(false);
    expect(continuousContactSamples([clip('walk', 5, 26)], [clip('walk', 4.5, 26)])).toBe(false);
    expect(continuousContactSamples([clip('land', 20, 20)], [clip('land', 0, 20)])).toBe(false);
  });
  it('resets anchor continuity when active contributors change', () => {
    const idle = clip('idle', 5, 288, 0.5), walk = clip('walk', 5, 26, 0.5);
    expect(continuousContactSamples([idle], [idle, walk])).toBe(false);
    expect(continuousContactSamples([idle, walk], [idle])).toBe(false);
    expect(continuousContactSamples([idle, walk], [{ ...idle, weight: 0.6 }, { ...walk, weight: 0.4 }])).toBe(true);
    expect(continuousContactSamples([idle, idle], [idle, walk])).toBe(false);
  });
});
