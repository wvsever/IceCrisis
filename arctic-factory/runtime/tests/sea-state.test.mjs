import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEA_STATES, getSeaState, seaWhitecapCoverage } from '../src/sea-state.js';

class Scalar {
  constructor(value) { this.value = value; }
  valueOf() { return this.value; }
  clamp(lo, hi) { return new Scalar(Math.min(hi, Math.max(lo, this.value))); }
  max(n) { return new Scalar(Math.max(this.value, Number(n))); }
  add(n) { return new Scalar(this.value + Number(n)); }
  mul(n) { return new Scalar(this.value * Number(n)); }
  oneMinus() { return new Scalar(1 - this.value); }
}
const smooth = (lo, hi, x) => {
  const t = Math.max(0, Math.min(1, (Number(x) - lo) / (hi - lo)));
  return new Scalar(t * t * (3 - 2 * t));
};
function coverage({wind = 2.5, froth = 1, contact = 0, depth = 10, cap = 0.28} = {}) {
  return Number(seaWhitecapCoverage(...[wind, froth, contact, depth].map(v => new Scalar(v)), cap, smooth));
}
test('legacy constants are preserved and sea states have increasing wind, speed and whitecap limits', () => {
  assert.deepEqual(getSeaState('legacy'), {windMin: 0.30, windMax: 1.35, speed: 1, whitecapMax: 0});
  const names = ['calm', 'moderate', 'storm'];
  for (const key of ['windMin', 'windMax', 'speed', 'whitecapMax'])
    assert.ok(SEA_STATES[names[0]][key] < SEA_STATES[names[1]][key] && SEA_STATES[names[1]][key] < SEA_STATES[names[2]][key]);
  for (const recipe of Object.values(SEA_STATES)) {
    assert.ok(Object.isFrozen(recipe));
    assert.ok(recipe.windMin >= 0 && recipe.windMax >= recipe.windMin && recipe.windMax <= 2.5);
    assert.ok(recipe.whitecapMax >= 0 && recipe.whitecapMax <= 0.28);
  }
  for (const name of [null, 'unknown', '__proto__', ['storm']]) assert.throws(() => getSeaState(name), RangeError);
});
test('whitecaps vanish in shallow water, at solid contact, and without wind or froth', () => {
  for (const options of [{depth: 2}, {contact: 1}, {wind: 0.75}, {froth: 0}, {cap: 0}])
    assert.equal(coverage(options), 0);
  assert.equal(coverage(), 0.28);
});
test('whitecap envelope is bounded, and increases with wind and depth', () => {
  assert.ok(coverage({wind: 2.2}) > coverage({wind: 1.5}));
  assert.ok(coverage({depth: 5}) > coverage({depth: 3}));
  for (const wind of [-1, 0, 1, 2, 3])
    for (const froth of [-1, 0, 0.7, 1, 2])
      for (const contact of [-1, 0, 0.5, 1, 2])
        for (const depth of [-1, 0, 3, 10]) {
          const value = coverage({wind, froth, contact, depth});
          assert.ok(Number.isFinite(value) && value >= 0 && value <= 0.28);
        }
});
