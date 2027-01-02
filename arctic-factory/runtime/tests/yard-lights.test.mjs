import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { planPhotographicLights, planLocalShadows, LOCAL_SHADOW_LIMIT, LOCAL_SHADOW_SIZE } from '../src/yard-lights.js';

const fixture = { id: 'beam', position: [0, 4, -.5], target: [0, 0, -.5], color: [1, .7, .5],
  intensityCandela: 100, halfAngleDegrees: 45, penumbra: .3, rangeMetres: 10 };
const item = (light = fixture, matrix = [1,0,0,0, 0,1,0,0, 0,0,1,0, 20,2,-30,1]) => ({
  id: 'arbitrary-part', node: 'AF-OTHER-001/arbitrary', matrix, photographicLights: [light],
});

test('generic fixtures follow their authored local transform, regardless of node name', () => {
  const flipped = item(fixture, [-1,0,0,0, 0,1,0,0, 0,0,-1,0, 20,2,-30,1]);
  const [l] = planPhotographicLights([flipped], 'night', .01);
  assert.deepEqual(l.position, [20,6,-29.5]);
  assert.deepEqual(l.target, [20,2,-29.5]);
  assert.equal(l.intensity, 1);
  assert.equal(l.angle, Math.PI / 4);
  assert.deepEqual(planPhotographicLights([{...flipped, photographicLights: undefined}], 'night', 1), []);
  for (const model of ['clear', 'overcast', 'golden']) assert.deepEqual(planPhotographicLights([flipped], model, 1), []);
});

test('invalid inputs, duplicate ids and excessive fixture budgets fail explicitly', () => {
  for (const value of [-1, NaN, Infinity]) assert.throws(() => planPhotographicLights([item()], 'night', value), RangeError);
  for (const changes of [{rangeMetres: 0}, {halfAngleDegrees: 90}, {color: [1,2,0]}, {target: fixture.position}])
    assert.throws(() => planPhotographicLights([item({...fixture, ...changes})], 'night', 1), RangeError);
  assert.throws(() => planPhotographicLights([item(fixture, [])], 'night', 1), RangeError);
  assert.throws(() => planPhotographicLights([item(), item()], 'night', 1), /duplicate/);
  assert.throws(() => planPhotographicLights(Array.from({length: 9}, (_, i) => item({...fixture, id: String(i)})), 'night', 1), /eight/);
});

test('HQ authored definitions preserve six local fixture anchors on the graded site and exposure', async () => {
  const layout = JSON.parse(await readFile(new URL('../../scenes/AF-LANDSCAPE-006.layout.json', import.meta.url), 'utf8'));
  const instances = layout.structures.placements.filter(p => p.photographicLights).map(p => {
    const yaw = p.yawDegrees * Math.PI / 180, c = Math.round(Math.cos(yaw)*1e7)/1e7, s = Math.round(Math.sin(yaw)*1e7)/1e7;
    return {...p, matrix: [c,0,-s,0, 0,1,0,0, s,0,c,0, p.x,p.y,p.z,1]};
  });
  const result = planPhotographicLights(instances, 'night', .01);
  assert.deepEqual(result.map(l => l.id), ['lamp-0','lamp-1','lamp-2','lamp-3','office-entrance-spill-0','office-entrance-spill-1']);
  // Site grading changes world heights, not the authored local optical offsets.
  const near = (actual, expected) => actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-8, `${v} != ${expected[i]}`));
  const expected = [
    [[20,1.74+4.35,-3766.9+.41], [20,1.74,-3766.9+.41]],
    [[50,3.24+4.35,-3766.9+.41], [50,3.24,-3766.9+.41]],
    [[2+.41,.84+4.35,-3732], [2+.41,.84,-3732]],
    [[68-.41,4.14+4.35,-3731], [68-.41,4.14,-3731]],
    [[36.08,3.4+1.65,-3700.35], [38.2,3.4+.065,-3700.35]],
    [[36.08,3.4+1.65,-3698.45], [38.2,3.4+.065,-3698.45]],
  ];
  result.forEach((light, i) => { near(light.position, expected[i][0]); near(light.target, expected[i][1]); });
  assert.deepEqual(result.map(l => l.intensity), [3,3,3,3,.6,.6]);
});

test('local shadow budget follows the fixed view and is independent of declaration order', () => {
  const beam = (id, x, range, intensity = 1) => ({ id, target: [x, 0, 0], range, intensity });
  const lights = [beam('yard-a', 20, 14), beam('yard-b', -20, 14), beam('entry-a', 0, 4.5), beam('entry-b', 1, 4.5), beam('off', 0, 1, 0)];
  const close = planLocalShadows(lights, [0,0,0]);
  assert.deepEqual(close.map(l => l.id), ['entry-a','entry-b']);
  assert.deepEqual(planLocalShadows([...lights].reverse(), [0,0,0]), close);
  assert.deepEqual(planLocalShadows(lights, [20,0,0]).map(l => l.id), ['yard-a','yard-b']);
  assert.equal(close.length, LOCAL_SHADOW_LIMIT);
  assert.ok(close.every(l => l.mapSize === LOCAL_SHADOW_SIZE && l.near > 0 && l.far === 4.5 && l.normalBias <= .015));
  assert.deepEqual(planLocalShadows([], [0,0,0]), []);
  assert.throws(() => planLocalShadows(lights, [NaN,0,0]), RangeError);
});

test('near clipping and normal bias remain bounded for short authored ranges', () => {
  const [shadow] = planLocalShadows([{id:'short', target:[0,0,0], range:.1, intensity:1}], [0,0,0]);
  assert.ok(shadow.near < shadow.far);
  assert.ok(shadow.normalBias < .001);
});
