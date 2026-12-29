import { expect, test } from 'vitest';
import { float } from 'three/tsl';
import { atmosphericResponse, forwardPhase, rayleighPhase, SCATTERING } from '../src/rendering/atmospheric-scattering';
import { LIGHTS } from '../src/rendering/light';
import { clearSkyRadiance, horizonRadiance, skyGlsl } from '../src/rendering/sky';
import { atmosphericResponseNode } from '../src/rendering/webgpu-lighting';

test('normalized Rayleigh phase is symmetric and bounded; aerosol lobes are forward scattering', () => {
  expect(rayleighPhase(-1)).toBe(1);
  expect(rayleighPhase(0)).toBe(0.5);
  expect(rayleighPhase(1)).toBe(1);
  for (const g of [SCATTERING.broadG, SCATTERING.forwardG]) {
    expect(forwardPhase(1, g)).toBe(1);
    let previous = 0;
    for (let i = 0; i <= 200; i++) {
      const phase = forwardPhase(-1 + i / 100, g);
      expect(phase).toBeGreaterThan(previous);
      expect(phase).toBeLessThanOrEqual(1);
      previous = phase;
    }
  }
  expect(forwardPhase(0.95, SCATTERING.forwardG)).toBeLessThan(forwardPhase(0.95, SCATTERING.broadG));
});

test('scattering remains finite at the horizon, preserves bounds and has no hard forward cutoff', () => {
  for (const h of [-0.001, 0, 0.012, 0.25, 1]) {
    for (let i = -100; i <= 100; i++) {
      const { molecular, aerosol } = atmosphericResponse(h, i / 100);
      expect(molecular).toBeGreaterThanOrEqual(0.96 - 1e-12);
      expect(molecular).toBeLessThanOrEqual(1);
      expect(aerosol).toBeGreaterThan(0);
      expect(aerosol).toBeLessThanOrEqual(0.57 + 1e-12);
    }
  }
  expect(atmosphericResponse(0, 1).aerosol).toBeGreaterThan(atmosphericResponse(1, 1).aerosol);
  expect(Math.abs(atmosphericResponse(0.1, -0.00001).aerosol - atmosphericResponse(0.1, 0.00001).aerosol)).toBeLessThan(0.00001);
  const node = atmosphericResponseNode(float(0), float(1));
  expect(node.molecular).toBeTruthy();
  expect(node.aerosol).toBeTruthy();
});

test('all authored light profiles retain continuous nonnegative horizon and sky radiance', () => {
  for (const light of Object.values(LIGHTS)) {
    const source = skyGlsl(light);
    expect(source).toContain('atmosphericResponse(h, mu)');
    expect(source).toContain('atmosphericForwardPhase');
    const start = horizonRadiance(0, light), end = horizonRadiance(2 * Math.PI, light);
    start.forEach((v, i) => expect(v).toBeCloseTo(end[i]!, 10));
    for (const elevation of [0, 0.01, 0.05, 0.3, 0.7, Math.PI / 2]) {
      for (let i = 0; i < 36; i++) {
        const a = i * Math.PI / 18;
        const radiance = clearSkyRadiance(Math.cos(elevation) * Math.sin(a), Math.sin(elevation), Math.cos(elevation) * Math.cos(a), light);
        expect(radiance.every(v => Number.isFinite(v) && v >= 0)).toBe(true);
      }
    }
  }
});
