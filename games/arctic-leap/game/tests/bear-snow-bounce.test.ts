import { describe, expect, test } from 'vitest';
import { floePose, toWorld } from '../src/simulation/course';
import { FLOE_SHAPES } from '../src/simulation/shapes';
import { bearSnowBounceTarget, estimateBearSnowCoverage, smoothBearSnowBounce } from '../src/rendering/bear-snow-bounce';
import { makeFloe } from './helpers';

const floe = makeFloe(0, 0, 0);
const pose = floePose(floe, 0);
const top = FLOE_SHAPES[floe.model].top;
const at = (x: number, z: number, height = 0.4) => ({ x, y: top + height, z });
const sample = (x: number, z: number, height = 0.4) => estimateBearSnowCoverage(at(x,z,height), [floe], [pose]);

describe('PB-10E spatial reflected snow', () => {
  test('large interior, edge, open water and altitude are distinct', () => {
    const inside = sample(0,0), edge = sample(2.394,0), outside = sample(3.5,0);
    expect(inside).toBeGreaterThan(0.75);
    expect(edge).toBeGreaterThan(0.2);
    expect(edge).toBeLessThan(0.75);
    expect(outside).toBeLessThan(edge);
    expect(sample(20,0)).toBe(0);
    expect(sample(0,0,5)).toBeLessThan(inside);
    expect(sample(0,0,-0.01)).toBe(0);
  });

  test('uses drifting rotated floe poses rather than anchors and bounds union coverage', () => {
    const moved = { x: 9, z: -11, yaw: Math.PI / 2, cos: 0, sin: 1 };
    const world = toWorld(moved, 2.394, 0);
    const origin = at(world.x,world.z);
    const one = estimateBearSnowCoverage(origin,[floe],[moved]);
    expect(one).toBeCloseTo(sample(2.394,0), 10);
    expect(estimateBearSnowCoverage(origin,[floe],[pose])).toBe(0);
    const duplicate = estimateBearSnowCoverage(origin,[floe,floe],[moved,moved]);
    expect(duplicate).toBe(one);
    const adjacent = makeFloe(1,4.8,0);
    const near = estimateBearSnowCoverage(at(2.394,0),[floe,adjacent],[pose,floePose(adjacent,0)]);
    expect(near).toBeGreaterThanOrEqual(sample(2.394,0));
    expect(near).toBeLessThanOrEqual(1);
    expect(estimateBearSnowCoverage(at(0,0),[],[])).toBe(0);
    expect(()=>estimateBearSnowCoverage(at(0,0),[floe],[])).toThrow('matching');
  });

  test('coverage is deterministic, continuous near a softened edge and does not change inputs', () => {
    const frozenFloe = Object.freeze({...floe}), frozenPose = Object.freeze({...pose}), origin = Object.freeze(at(2.394,0));
    const first = estimateBearSnowCoverage(origin,[frozenFloe],[frozenPose]);
    expect(estimateBearSnowCoverage(origin,[frozenFloe],[frozenPose])).toBe(first);
    expect(Math.abs(sample(2.394-0.01,0)-sample(2.394+0.01,0))).toBeLessThan(0.1);
  });

  test('retains mode attenuation and bounds the daytime candidate; night uses legacy values', () => {
    expect(bearSnowBounceTarget('ice',0)).toBe(0);
    expect(bearSnowBounceTarget('ice',0.5)).toBe(1);
    expect(bearSnowBounceTarget('ice',0.75)).toBe(1.5);
    expect(bearSnowBounceTarget('ice',1)).toBe(1.5);
    expect(bearSnowBounceTarget('ice',NaN)).toBe(0);
    expect(bearSnowBounceTarget('ice',-0.2)).toBe(0);
    expect(bearSnowBounceTarget('air',1)).toBe(0.75);
    expect(bearSnowBounceTarget('climb',1)).toBeCloseTo(1.05);
    expect(bearSnowBounceTarget('swim',1)).toBeCloseTo(0.15);
    expect(['ice','climb','air','swim'].map(mode=>bearSnowBounceTarget(mode as 'ice'|'climb'|'air'|'swim'))).toEqual([1,0.7,0.5,0.1]);
  });

  test('initial daylight has no flash, smoothing is time-step independent and night stays unchanged', () => {
    expect(smoothBearSnowBounce(undefined,0,0,false)).toBe(0);
    expect(smoothBearSnowBounce(undefined,0.1,0,true)).toBe(1);
    const a = smoothBearSnowBounce(1.5,0,0.2,false);
    const b = smoothBearSnowBounce(smoothBearSnowBounce(1.5,0,0.1,false),0,0.1,false);
    expect(a).toBeCloseTo(b,12);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(1.5);
    expect(smoothBearSnowBounce(1,0.1,0.1,true)).toBeCloseTo(0.55);
    expect(smoothBearSnowBounce(1,0.1,0.5,true)).toBeCloseTo(0.1);
    expect(smoothBearSnowBounce(1,0,-1,false)).toBe(1);
  });
});
