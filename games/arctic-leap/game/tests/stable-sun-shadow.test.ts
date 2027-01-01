import { DirectionalLight, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { AURORA, DAYLIGHT, GOLDEN_HOUR, OVERCAST, VPT_NEUTRAL } from '../src/rendering/light';
import { QUALITY } from '../src/rendering/quality';
import { StableSunShadow, SUN_FILTER_METRES, sunFilterRadius } from '../../../../arctic-engine/light/stable-sun-shadow.ts';
import { createDaylightSun } from '../src/rendering/webgpu-lighting';

test('sub-texel lateral tracking is stable and a boundary crossing shifts exactly one texel', () => {
  for (const quality of Object.values(QUALITY)) {
    const sun = createDaylightSun(quality);
    const tracking = new StableSunShadow(sun);
    const direction = DAYLIGHT.sun.direction;
    const right = new Vector3().crossVectors(sun.shadow.camera.up, direction).normalize();
    const texel = 32 / quality.shadowSize;
    const origin = new Vector3();
    tracking.follow(origin, direction);
    const initial = sun.target.position.clone();
    tracking.follow(right.clone().multiplyScalar(texel * 0.49), direction);
    expect(sun.target.position.distanceTo(initial)).toBeLessThan(1e-10);
    tracking.follow(right.clone().multiplyScalar(texel * 0.51), direction);
    expect(sun.target.position.clone().sub(initial).dot(right)).toBeCloseTo(texel, 12);
    expect(sun.position.clone().sub(sun.target.position).normalize().distanceTo(direction)).toBeLessThan(1e-10);
    sun.shadow.dispose();
  }
});

test('both light-space axes are quantized and the depth follows the anchor', () => {
  const sun = createDaylightSun(QUALITY.medium);
  sun.shadow.mapSize.set(1024, 2048);
  sun.shadow.camera.zoom = 2;
  const direction = DAYLIGHT.sun.direction, tracking = new StableSunShadow(sun);
  const right = new Vector3().crossVectors(sun.shadow.camera.up, direction).normalize();
  const up = new Vector3().crossVectors(direction, right);
  const dx = 16 / 1024, dy = 16 / 2048;
  const anchor = right.clone().multiplyScalar(-3.7 * dx).addScaledVector(up, 2.6 * dy).addScaledVector(direction, 2);
  tracking.follow(anchor, direction);
  expect(sun.target.position.dot(right)).toBeCloseTo(-4 * dx, 12);
  expect(sun.target.position.dot(up)).toBeCloseTo(3 * dy, 12);
  expect(sun.target.position.dot(direction)).toBeCloseTo(2, 12);
  expect(anchor.dot(direction)).toBeCloseTo(2, 12);
  sun.shadow.dispose();
});

test('vertical sun remains finite and invalid inputs do not mutate positions', () => {
  const sun = new DirectionalLight(), tracking = new StableSunShadow(sun);
  tracking.follow({ x: 1, y: 0, z: 2 }, new Vector3(0, 1, 0));
  const before = sun.position.clone();
  expect(before.toArray().every(Number.isFinite)).toBe(true);
  expect(() => tracking.follow({ x: NaN, y: 0, z: 0 }, new Vector3(0, 1, 0))).toThrow();
  expect(sun.position.equals(before)).toBe(true);
  sun.shadow.dispose();
});

test('debug tracking reports actual alignment and bounded focus displacement', () => {
  const sun = createDaylightSun(QUALITY.medium);
  const tracking = new StableSunShadow(sun);
  expect(() => tracking.diagnostics()).toThrow();
  for (const x of [-120.55, -0.009, 0, 0.008, 64.23]) {
    tracking.follow({ x, y: 0, z: 4.3 + x }, DAYLIGHT.sun.direction);
    const result = tracking.diagnostics();
    expect(result.residual.every(n => Math.abs(n) < 1e-8)).toBe(true);
    expect(result.focusError).toBeLessThanOrEqual(Math.hypot(...result.texel) / 2 + 1e-8);
  }
  sun.shadow.dispose();
});

test('near-pole fallback is history independent when returning to ordinary daylight', () => {
  const first = createDaylightSun(QUALITY.medium), second = createDaylightSun(QUALITY.medium);
  const a = new StableSunShadow(first), b = new StableSunShadow(second);
  const focus = { x: 2.371, y: 0.1, z: -5.337 };
  a.follow(focus, new Vector3(0, 1, 0));
  expect(first.shadow.camera.up.toArray()).toEqual([0, 0, 1]);
  a.follow(focus, DAYLIGHT.sun.direction);
  b.follow(focus, DAYLIGHT.sun.direction);
  expect(first.shadow.camera.up.equals(second.shadow.camera.up)).toBe(true);
  expect(first.target.position.distanceTo(second.target.position)).toBeLessThan(1e-12);
  expect(first.position.distanceTo(second.position)).toBeLessThan(1e-12);
  expect(a.diagnostics()).toEqual(b.diagnostics());
  first.shadow.dispose();
  second.shadow.dispose();
});

test('invalid map dimensions and zoom cannot corrupt the last valid shadow transform', () => {
  const sun = createDaylightSun(QUALITY.low), tracking = new StableSunShadow(sun);
  const focus = { x: 1, y: 0, z: 2 };
  tracking.follow(focus, DAYLIGHT.sun.direction);
  const before = sun.position.clone(), target = sun.target.position.clone(), up = sun.shadow.camera.up.clone();
  sun.shadow.mapSize.set(-1024, -1024);
  sun.shadow.camera.zoom = -1;
  expect(() => tracking.follow(focus, DAYLIGHT.sun.direction)).toThrow();
  expect(sun.position.equals(before)).toBe(true);
  expect(sun.target.position.equals(target)).toBe(true);
  expect(sun.shadow.camera.up.equals(up)).toBe(true);
  sun.shadow.dispose();
});

test('shadow filter radius preserves its metric footprint across quality presets', () => {
  for (const [quality, expected] of [[QUALITY.low, 1.5], [QUALITY.medium, 3], [QUALITY.high, 6]] as const) {
    const sun = createDaylightSun(quality);
    const tracker = new StableSunShadow(sun);
    tracker.follow({ x: 0, y: 0, z: 0 }, DAYLIGHT.sun.direction);
    expect(sun.shadow.radius).toBeCloseTo(expected, 12);
    expect(sun.shadow.radius * tracker.diagnostics().texel[0]).toBeCloseTo(SUN_FILTER_METRES, 12);
    expect(sun.shadow.mapSize.x).toBe(quality.shadowSize);
    sun.shadow.dispose();
  }
  expect(sunFilterRadius(0.01, 0.03125)).toBeCloseTo(1.5, 12);
  expect(sunFilterRadius(0.001, 0.001)).toBe(6);
  expect(sunFilterRadius(1, 1)).toBe(1);
  expect(() => sunFilterRadius(0, 1)).toThrow();
  expect(() => sunFilterRadius(NaN, 1)).toThrow();
});


test('AR-08 overcast broadens the existing metric PCF footprint, without changing tracking or bias', () => {
  for (const quality of Object.values(QUALITY)) {
    const clear = createDaylightSun(quality, DAYLIGHT);
    const diffuse = createDaylightSun(quality, OVERCAST);
    const a = new StableSunShadow(clear), b = new StableSunShadow(diffuse, OVERCAST.sun.shadowFilterScale);
    const focus = { x: 2.371, y: 0.1, z: -5.337 };
    a.follow(focus, DAYLIGHT.sun.direction);
    b.follow(focus, DAYLIGHT.sun.direction);
    expect(diffuse.shadow.radius).toBeCloseTo(clear.shadow.radius * 1.5, 12);
    expect(diffuse.shadow.radius * b.diagnostics().texel[0]).toBeCloseTo(SUN_FILTER_METRES * 1.5, 12);
    expect(b.diagnostics()).toEqual(a.diagnostics());
    expect(diffuse.target.position.equals(clear.target.position)).toBe(true);
    expect(diffuse.shadow.normalBias).toBe(clear.shadow.normalBias);
    expect(diffuse.shadow.bias).toBe(clear.shadow.bias);
    expect(diffuse.shadow.mapSize.equals(clear.shadow.mapSize)).toBe(true);
    clear.shadow.dispose(); diffuse.shadow.dispose();
  }
});

test('AR-08 neutral, clear, golden-hour and night retain the exact baseline filter', () => {
  for (const light of [DAYLIGHT, GOLDEN_HOUR, AURORA, VPT_NEUTRAL]) {
    expect(light.sun.shadowFilterScale).toBeUndefined();
    const sun = createDaylightSun(QUALITY.medium, light);
    const tracker = new StableSunShadow(sun, light.sun.shadowFilterScale);
    tracker.follow(new Vector3(), light.sun.direction);
    expect(sun.shadow.radius).toBe(3);
    sun.shadow.dispose();
  }
  expect(sunFilterRadius(0.001, 0.001, 1.5)).toBe(9);
  expect(sunFilterRadius(1, 1, 1.5)).toBe(1);
  for (const invalid of [NaN, Infinity, 0.5, 2]) {
    expect(() => sunFilterRadius(0.01, 0.01, invalid)).toThrow();
    expect(() => new StableSunShadow(new DirectionalLight(), invalid)).toThrow();
  }
});
