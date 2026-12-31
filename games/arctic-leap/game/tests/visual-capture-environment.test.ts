import { describe, expect, it } from 'vitest';
import { LIGHT_NAMES } from '../src/rendering/light-names';
import { ENV_SLICES, ENV_QUALITIES, ENV_UNSUPPORTED, environmentSlice, planEnvironment, observeEnvironmentCase } from '../e2e/visual-capture-environment';
import { DT } from '../src/simulation/constants';
import { fishPose } from '../src/simulation/course';
import { createGame, stepGame } from '../src/simulation/simulation';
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
  it('matches drift samples across lighting and quality, with genuine differing floe poses', () => {
    const a = planEnvironment(environmentSlice('drift-daylight-low'));
    const b = planEnvironment(environmentSlice('drift-aurora-medium'));
    expect(a).toEqual(b);
    expect(a.cases.map(c => c.tick)).toEqual([0, 60, 120]);
    expect(a.tape).toHaveLength(120);
    expect(new Set(a.cases.map(c => JSON.stringify(c.witness))).size).toBe(3);
  });
  it('samples rising, apex and falling positions of one genuinely airborne fish', () => {
    const a = planEnvironment(environmentSlice('fish-leap-daylight-medium'));
    const b = planEnvironment(environmentSlice('fish-leap-daylight-medium'));
    expect(a).toEqual(b);
    const fish = a.course.fish.find(f => f.gap === 0)!;
    const poses = a.cases.map(c => fishPose(fish, c.tick * DT));
    expect(poses.every(p => p.phase === 'leap' && p.y > 0)).toBe(true);
    expect(poses[1]!.y).toBeGreaterThan(poses[0]!.y);
    expect(poses[1]!.y).toBeGreaterThan(poses[2]!.y);
    expect(a.cases.every(c => c.witness && 'fishId' in c.witness && c.witness.fishId === fish.id)).toBe(true);
  });
  it('selects a real splash event and sustained moving-swim samples', () => {
    const splash = planEnvironment(environmentSlice('splash-daylight-medium'));
    expect(splash.cases[1]!.witness).toMatchObject({ events: expect.arrayContaining(['splash']) });
    const wake = planEnvironment(environmentSlice('wake-daylight-medium'));
    for (const item of wake.cases) {
      expect(item.witness).toMatchObject({ mode: 'swim' });
      if (!item.witness || !('speed' in item.witness)) throw Error('Missing speed witness');
      expect(item.witness.speed).toBeGreaterThan(0.01);
    }
    expect(wake.cases[2]!.tick - wake.cases[0]!.tick).toBe(8);
  }, 30_000);
});

describe('VPT-01E captured environmental observations', () => {
  function checkpoints(id: string) {
    const plan = planEnvironment(environmentSlice(id));
    const state = createGame(plan.course);
    const states = [structuredClone(state)];
    for (const control of plan.tape) {
      stepGame(plan.course, state, control);
      states.push(structuredClone(state));
    }
    return { ...plan, states };
  }
  it('recomputes drift from the observed course and rejects changed geometry', () => {
    const p = checkpoints('drift-daylight-low'), c = p.cases[1]!;
    expect(observeEnvironmentCase(c, p.course, p.states[c.tick]!)).toEqual(c.witness);
    const changed = structuredClone(p.course);
    changed.floes[1]!.anchor.x += 0.25;
    expect(() => observeEnvironmentCase(c, changed, p.states[c.tick]!)).toThrow('witness');
  });
  it('rejects a caught fish or the wrong observed checkpoint', () => {
    const p = checkpoints('fish-leap-daylight-medium'), c = p.cases[1]!;
    const state = structuredClone(p.states[c.tick]!);
    expect(observeEnvironmentCase(c, p.course, state)).toEqual(c.witness);
    if (!c.witness || !('fishId' in c.witness)) throw Error('Missing fish witness');
    state.caught[c.witness.fishId] = true;
    expect(() => observeEnvironmentCase(c, p.course, state)).toThrow('caught fish');
    state.tick++;
    expect(() => observeEnvironmentCase(c, p.course, state)).toThrow('tick mismatch');
  });
  it('binds splash and wake to actual state rather than planned labels', () => {
    const splash = checkpoints('splash-daylight-medium'), c = splash.cases[1]!;
    const state = structuredClone(splash.states[c.tick]!);
    expect(observeEnvironmentCase(c, splash.course, state)).toMatchObject({events: expect.arrayContaining(['splash'])});
    state.events = [];
    expect(() => observeEnvironmentCase(c, splash.course, state)).toThrow('missing splash event');
    const wake = checkpoints('wake-daylight-medium'), w = wake.cases[1]!;
    const swimming = structuredClone(wake.states[w.tick]!);
    expect(observeEnvironmentCase(w, wake.course, swimming)).toMatchObject({mode: 'swim'});
    swimming.bear.velocity.x = swimming.bear.velocity.z = 0;
    expect(() => observeEnvironmentCase(w, wake.course, swimming)).toThrow('moving-swim');
  }, 30_000);
  it('qualifies actual catch/recovery phase events, not just planned labels', () => {
    for (const id of ['gameplay-catch-daylight-medium', 'gameplay-recovery-daylight-medium']) {
      const p = checkpoints(id);
      for (const c of p.cases) expect(observeEnvironmentCase(c, p.course, p.states[c.tick]!)).not.toBeNull();
      const c = p.cases.find(item => item.id === 'env-catch' || item.id === 'env-water-entry')!;
      const wrong = structuredClone(p.states[c.tick]!);
      wrong.events = [];
      expect(() => observeEnvironmentCase(c, p.course, wrong)).toThrow('scenario phase or event');
    }
  }, 30_000);
});
