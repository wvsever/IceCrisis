import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GLASS_IOR, GLASS_F0, GLASS_BACKING_FLOOR, GLASS_BACKING_NEUTRAL_SHARE, glazingTransmission, clearPaneWeight, paneOpticalWeight, paneDistortionScale, GLASS_LEAF_TILT, GLASS_PANE_BULGE, GLASS_MACRO_TILT, roomWallShade, roomRayProjection, distantRoomMean, frostBandWidth, edgeFrostCoverage, condensationCoverage, ROUND_PANE_CELL, roundPaneDistance, GLASS_SHEET_METRES, GLASS_SHEET_COUNT, GLASS_PROXY_MIN_COSINE, parallelPaneDisplacementFactor } from '../src/glazing-optics.js';

// Scalar interpreter for the small TSL arithmetic contract. Exercises the same
// expressions as the shader; actual node compilation is covered by browser captures.
class Scalar {
  constructor(value) { this.value = value; }
  valueOf() { return this.value; }
  clamp(lo, hi) { return new Scalar(Math.min(hi, Math.max(lo, this.value))); }
  oneMinus() { return new Scalar(1 - this.value); }
  pow(n) { return new Scalar(this.value ** n); }
  mul(n) { return new Scalar(this.value * n); }
  add(n) { return new Scalar(this.value + Number(n)); }
  div(n) { return new Scalar(this.value / n); }
  max(n) { return new Scalar(Math.max(this.value, Number(n))); }
  min(n) { return new Scalar(Math.min(this.value, Number(n))); }
}
const s = n => new Scalar(n);
const t = n => Number(glazingTransmission(s(n)));
const weight = (b, c, signal) => Number(clearPaneWeight(s(b), s(c), s(signal)));

test('four dielectric interfaces have bounded monotonic transmission', () => {
  assert.equal(GLASS_IOR, 1.5);
  assert.ok(Math.abs(GLASS_F0 - 0.04) < 1e-12);
  assert.equal(t(0), 0);
  assert.equal(t(-1), 0);
  assert.ok(Math.abs(t(1) - 6 / 7) < 1e-12);
  assert.equal(t(2), t(1));
  let previous = 0;
  for (let i = 0; i <= 100; i++) {
    const through = t(i / 100);
    assert.ok(Number.isFinite(through) && through >= previous && through <= 1);
    previous = through;
  }
});

test('only clear windows receive lifted backing, not lamps, blinds or signals', () => {
  assert.equal(weight(1, 0, 0), 1);
  assert.equal(weight(0, 0, 0), 0);
  assert.equal(weight(1, 1, 0), 0);
  assert.equal(weight(1, 0, 1), 0);
  assert.equal(weight(1, 0.5, 0), 0.5);
  assert.ok(GLASS_BACKING_FLOOR > 0 && GLASS_BACKING_FLOOR < 0.2);
  assert.ok(GLASS_BACKING_NEUTRAL_SHARE > 0 && GLASS_BACKING_NEUTRAL_SHARE <= 1);
});

test('blind-covered and clear windows share optical attenuation, unlike signals and lamps', () => {
  assert.equal(Number(paneOpticalWeight(s(1), s(0))), 1);
  assert.equal(weight(1, 1, 0), 0);
  assert.equal(Number(paneOpticalWeight(s(1), s(1))), 0);
  assert.equal(Number(paneOpticalWeight(s(0), s(0))), 0);
  const attenuation = (b, sig, c) => 1 + Number(paneOpticalWeight(s(b), s(sig))) * (t(c) - 1);
  assert.equal(attenuation(1, 0, 0), 0);
  assert.ok(Math.abs(attenuation(1, 0, 1) - 6 / 7) < 1e-12);
  assert.equal(attenuation(0, 0, 0), 1);
  assert.equal(attenuation(1, 1, 0), 1);
});

test('window distortion is bounded and legacy signal slopes are preserved', () => {
  const scale = (w, legacy, target) => Number(paneDistortionScale(s(w), legacy, target));
  for (const [legacy, target] of [[0.05, GLASS_LEAF_TILT], [0.03, GLASS_MACRO_TILT]]) {
    assert.equal(scale(0, legacy, target), legacy);
    assert.ok(Math.abs(scale(1, legacy, target) - target) < 1e-12);
    assert.ok(scale(0.5, legacy, target) < legacy);
  }
  // Each tangent slope is bounded by half the leaf and normalized bulge coefficients.
  assert.ok((GLASS_LEAF_TILT + GLASS_PANE_BULGE) / 2 < 0.02);
  assert.ok(GLASS_MACRO_TILT < 0.01);
});

test('room wall mottling remains subdued and finite at all noise levels', () => {
  for (let i = -10; i <= 110; i++) {
    const shade = Number(roomWallShade(s(i / 100)));
    assert.ok(Number.isFinite(shade) && shade >= 0.90 && shade <= 1);
  }
  assert.equal(Number(roomWallShade(s(0))), 0.90);
  assert.equal(Number(roomWallShade(s(1))), 1);
});

test('lamp projection handles non-unit rays and clamps to the visible room segment', () => {
  const projection = (dot, len, end) => Number(roomRayProjection(s(dot), s(len), s(end)));
  assert.equal(projection(6, 4, 3), 1.5);
  assert.equal(projection(12, 4, 2), 2);
  assert.equal(projection(-1, 4, 3), 0);
  assert.equal(projection(1, 0, 3), 3);
  assert.equal(projection(1, 4, -1), 0);
  // Same world point for a ray twice as long and its rescaled room parameter.
  assert.equal(projection(12, 16, 1.5) * 2, projection(6, 4, 3));
});

test('distant glazing preserves distinct clear and blind backing means', () => {
  const mean = n => Number(distantRoomMean(s(n)));
  assert.equal(mean(0), 0.85);
  assert.ok(Math.abs(mean(1) - 0.55) < 1e-12);
  assert.ok(Math.abs(mean(0.5) - 0.70) < 1e-12);
  assert.equal(mean(-1), mean(0));
  assert.equal(mean(2), mean(1));
  assert.ok(mean(1) * t(1) < mean(0) * t(1));
  assert.equal(t(0) * mean(0), 0);
});

test('edge frost band is size-bounded with deeper lower corners', () => {
  const band = (size, corner, grain) => Number(frostBandWidth(s(size), s(corner), s(grain)));
  for (const size of [0, 0.02, 0.1, 0.5, 1, 4]) {
    const straight = band(size, 0, 0.5), lower = band(size, 1, 0.5);
    assert.ok(straight >= 0 && lower >= straight && lower <= size * 0.12);
  }
  assert.ok(band(1, 1, 0.5) > band(1, 0, 0.5));
  assert.ok(band(1, 1, 1) < 0.07);
});

test('frost vanishes with zero exposure and leaves the pane centre clear', () => {
  const frost = (distance, width, cold, grain) => Number(edgeFrostCoverage(s(distance), s(width), s(cold), s(grain)));
  assert.equal(frost(0, 0.05, 0, 1), 0);
  assert.equal(frost(0, 0.05, 1, 1), 0.45);
  assert.equal(frost(0.05, 0.05, 1, 1), 0);
  assert.equal(frost(0.03, 0.05, 0.5, 1), 0);
  assert.ok(frost(0, 0.05, 0.001, 1) < 0.001);
  for (const size of [0.02, 0.1, 1, 4]) {
    const width = Number(frostBandWidth(s(size), s(1), s(1)));
    assert.equal(frost(size / 2, width, 1, 1), 0);
  }
  let previous = 0.45;
  for (let i = 0; i <= 100; i++) {
    const coverage = frost(i * 0.001, 0.05, 1, 1);
    assert.ok(Number.isFinite(coverage) && coverage >= 0 && coverage <= previous);
    previous = coverage;
  }
});

test('opt-in condensation is bounded, lower-weighted and excludes ineligible or frosted glass', () => {
  const film = (amount, eligible, lower, grain, frost) => Number(condensationCoverage(s(amount), s(eligible), s(lower), s(grain), s(frost)));
  assert.equal(film(0, 1, 1, 1, 0), 0);
  assert.equal(film(1, 0, 1, 1, 0), 0);
  assert.equal(film(1, 1, 1, 1, 1), 0);
  assert.ok(Math.abs(film(1, 1, 1, 1, 0) - 0.18) < 1e-12);
  assert.ok(film(1, 1, 0, 1, 0) < film(1, 1, 1, 1, 0));
  assert.ok(film(1, 1, 1, 1, 0.45) < film(1, 1, 1, 1, 0));
  assert.equal(film(2, 1, 1, 1, 0), film(1, 1, 1, 1, 0));
});

test('round panes have radial edge distance and retain a clear centre', () => {
  assert.equal(ROUND_PANE_CELL, 64);
  const distance = (radius, size) => Number(roundPaneDistance(s(radius), s(size)));
  assert.equal(distance(0, 1.4), 0.7);
  assert.equal(distance(1, 1.4), 0);
  assert.equal(distance(1.05, 1.4), 0);
  assert.ok(Math.abs(distance(Math.hypot(0.6, 0.8), 1.4)) < 1e-12);
  assert.equal(Number(edgeFrostCoverage(s(distance(0, 1.4)), s(0.06), s(1), s(1))), 0);
  assert.ok(Number(edgeFrostCoverage(s(distance(0.99, 1.4)), s(0.06), s(1), s(1))) > 0);
});

test('parallel-pane optical displacement follows Snell and stays bounded at grazing angles', () => {
  assert.equal(GLASS_SHEET_METRES, 0.004);
  assert.equal(GLASS_SHEET_COUNT, 2);
  const factor = c => Number(parallelPaneDisplacementFactor(s(c)));
  const shift = c => Math.sqrt(Math.max(0, 1 - c * c)) * factor(c);
  assert.equal(shift(1), 0);
  const cosine = Math.cos(Math.PI / 3), sine = Math.sin(Math.PI / 3);
  const refractedCosine = Math.sqrt(1 - (sine / GLASS_IOR) ** 2);
  const expected = 0.008 * (sine / cosine - sine / (GLASS_IOR * refractedCosine));
  assert.ok(Math.abs(shift(cosine) - expected) < 1e-12);
  assert.equal(factor(0), factor(GLASS_PROXY_MIN_COSINE));
  assert.equal(factor(-1), factor(0));
  assert.equal(factor(2), factor(1));
  let previous = 0;
  for (let i = 100; i >= 0; i--) {
    const displacement = shift(i / 100);
    assert.ok(Number.isFinite(displacement) && displacement >= previous - 1e-12 && displacement < 0.05);
    previous = displacement;
  }
});
