import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { planPhotographicLights } from '../src/yard-lights.js';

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

test('HQ authored definitions preserve six prior fixture anchors and exposure', async () => {
  const layout = JSON.parse(await readFile(new URL('../../scenes/AF-LANDSCAPE-006.layout.json', import.meta.url), 'utf8'));
  const instances = layout.structures.placements.filter(p => p.photographicLights).map(p => {
    const yaw = p.yawDegrees * Math.PI / 180, c = Math.round(Math.cos(yaw)*1e7)/1e7, s = Math.round(Math.sin(yaw)*1e7)/1e7;
    return {...p, matrix: [c,0,-s,0, 0,1,0,0, s,0,c,0, p.x,p.y,p.z,1]};
  });
  const result = planPhotographicLights(instances, 'night', .01);
  assert.deepEqual(result.map(l => l.id), ['lamp-0','lamp-1','lamp-2','lamp-3','office-entrance-spill-0','office-entrance-spill-1']);
  assert.deepEqual(result[0].position, [20, 2.6+4.35, -3766.9+.41]);
  assert.deepEqual(result[4].position, [36.08,4.25,-3700.35]);
  assert.deepEqual(result.map(l => l.intensity), [3,3,3,3,.6,.6]);
});
