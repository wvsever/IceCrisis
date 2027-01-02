import assert from 'node:assert/strict';
import test from 'node:test';
import { planYardLights } from '../src/yard-lights.js';

const item = (id, node = 'AF-LANDMARK-001/yard_lamp', matrix = [1,0,0,0, 0,1,0,0, 0,0,1,0, 20,2.6,-3766.9,1]) => ({ id, node, matrix });

test('lights follow the aperture and rotate with the authored fixture', () => {
  const flipped = item('a', undefined, [-1,0,0,0, 0,1,0,0, 0,0,-1,0, 20,2.6,-3766.9,1]);
  const lights = planYardLights([item('b'), flipped, item('other', 'AF-HOUSE-001/house')], 'night', 0.01);
  assert.deepEqual(lights.map(l => l.id), ['a', 'b']);
  assert.ok(Math.abs(lights[0].position[2] - (-3766.9 + .41)) < 1e-8);
  assert.ok(Math.abs(lights[1].position[2] - (-3766.9 - .41)) < 1e-8);
  for (const l of lights) {
    assert.ok(Math.abs(l.position[1] - 6.95) < 1e-8);
    assert.deepEqual(l.target, [l.position[0], 2.6, l.position[2]]);
    assert.equal(l.intensity, 3);
    assert.equal(l.range, 14);
  }
});

test('day profiles preserve original rendering and empty packages stay empty', () => {
  for (const model of ['clear', 'overcast', 'golden']) assert.deepEqual(planYardLights([item('a')], model, 1), []);
  assert.deepEqual(planYardLights([], 'night', 1), []);
  assert.equal(planYardLights([item('a')], 'twilight', .02)[0].intensity, 6);
});

test('invalid inputs and excessive fixture budgets fail explicitly', () => {
  for (const value of [-1, NaN, Infinity]) assert.throws(() => planYardLights([item('a')], 'night', value), RangeError);
  assert.throws(() => planYardLights([item('a', undefined, [])], 'night', 1), RangeError);
  assert.throws(() => planYardLights(Array.from({ length: 9 }, (_, i) => item(String(i))), 'night', 1), RangeError);
});
