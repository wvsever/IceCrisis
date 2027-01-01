import { expect, test } from 'vitest';
import { STARTUP_PHASES, StartupTiming, GameStartupTiming } from '../src/rendering/startup-timing';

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

test('game checkpoints partition elapsed startup and retain separate fallback boundaries', () => {
  const timing = new GameStartupTiming(100);
  timing.mark('assetsReady', 125);
  timing.mark('rendererAdmission', 140);
  timing.mark('webgpuEnvironmentReady', 150);
  timing.mark('webgpuSceneFailed', 160);
  timing.mark('webgpuRollback', 162);
  timing.mark('webgl2RendererReady', 172);
  timing.mark('webgl2EnvironmentReady', 180);
  timing.mark('webgl2FirstFrame', 250);
  timing.mark('backendVerified', 251);
  const report = timing.report();
  expect(report.totalMs).toBe(151);
  expect(report.checkpoints.reduce((sum, item) => sum + item.elapsedMs, 0)).toBe(151);
  expect(report.checkpoints[3]).toEqual({ phase: 'webgpuSceneFailed', elapsedMs: 10, sinceStartMs: 60 });
  expect(report.checkpoints.at(-1)).toEqual({ phase: 'backendVerified', elapsedMs: 1, sinceStartMs: 151 });
  report.checkpoints[0]!.elapsedMs = 0;
  expect(timing.report().checkpoints[0]!.elapsedMs).toBe(25);
});

test('game checkpoint clock refuses reversed or invalid timestamps', () => {
  const timing = new GameStartupTiming(100);
  expect(() => timing.mark('assetsReady', 99)).toThrow('Invalid');
  expect(() => timing.mark('assetsReady', NaN)).toThrow('Invalid');
  timing.mark('assetsReady', 100);
  expect(timing.report().totalMs).toBe(0);
});
