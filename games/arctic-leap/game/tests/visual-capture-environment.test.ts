import { describe, expect, it } from 'vitest';
import { LIGHT_NAMES } from '../src/rendering/light-names';
import { ENV_SLICES, ENV_QUALITIES, ENV_UNSUPPORTED, environmentSlice, planEnvironment } from '../e2e/visual-capture-environment';
import { validateCapturePlan } from '../e2e/visual-capture-contract';

describe('VPT-01E environmental catalogue', () => {
  it('enumerates all light and quality combinations with unique stable slice IDs', () => {
    expect(new Set(ENV_SLICES.map(s => s.id)).size).toBe(ENV_SLICES.length);
    for (const light of LIGHT_NAMES) for (const quality of ENV_QUALITIES) {
      expect(environmentSlice('landscape-' + light + '-' + quality)).toMatchObject({ light, quality, camera: 'wide' });
    }
    expect(() => environmentSlice('unknown')).toThrow('Unknown environmental');
    expect(ENV_UNSUPPORTED.map(item => item.id)).toContain('night-without-aurora');
  });
  it('uses identical course, tape, case IDs and ticks across matched landscape variants', () => {
    const reference = planEnvironment(environmentSlice('landscape-daylight-low'));
    const variant = planEnvironment(environmentSlice('landscape-overcast-high'));
    expect(variant).toEqual(reference);
    expect(reference.cases.map(c => [c.id, c.tick, c.hud])).toEqual([
      ['env-spawn-clean', 0, false], ['env-spawn-gameplay', 0, true], ['env-tick-2-clean', 2, false],
    ]);
    for (const backend of ['webgpu', 'webgl2'] as const) {
      expect(validateCapturePlan({ seed: 20261227, backend, quality: 'low', light: 'daylight',
        camera: 'wide', viewport: { width: 1920, height: 1080 }, dpr: 1,
        model: { stage: 'legacy-approved', revision: 'a'.repeat(64), sha256: 'b'.repeat(64) },
      }, reference.cases)).toHaveLength(3);
    }
  });
});
