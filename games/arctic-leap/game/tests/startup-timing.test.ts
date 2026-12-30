import { expect, test } from 'vitest';
import { STARTUP_PHASES, StartupTiming } from '../src/rendering/startup-timing';

test('startup stages partition elapsed wall-clock time without double counting', () => {
  const timing = new StartupTiming(100);
  const durations = [10, 20, 0, 3, 40, 4, 5];
  let now = 100;
  STARTUP_PHASES.forEach((phase, i) => timing.mark(phase, now += durations[i]!));
  expect(timing.report()).toEqual({ totalMs: 82, phasesMs: {
    mirrorPreparation: 10, sceneCompilation: 20, compileFence: 0,
    sceneSubmission: 3, sceneFence: 40, presentationSubmission: 4, presentationFence: 5,
  } });
});

test('incomplete or misordered startup evidence cannot become a completed report', () => {
  const timing = new StartupTiming(100);
  expect(() => timing.report()).toThrow('Incomplete');
  expect(() => timing.mark('sceneCompilation', 120)).toThrow('Invalid');
  expect(() => timing.mark('mirrorPreparation', 99)).toThrow('Invalid');
  timing.mark('mirrorPreparation', 120);
  expect(() => timing.mark('mirrorPreparation', 130)).toThrow('Invalid');
  expect(() => timing.mark('sceneCompilation', NaN)).toThrow('Invalid');
});
