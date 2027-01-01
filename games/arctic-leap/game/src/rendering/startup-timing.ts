export const STARTUP_PHASES = ['mirrorPreparation', 'sceneCompilation', 'compileFence',
  'sceneSubmission', 'sceneFence', 'presentationSubmission', 'presentationFence'] as const;
export type StartupPhase = typeof STARTUP_PHASES[number];
export interface StartupTimingReport {
  /** Wall-clock elapsed, not exclusive CPU or GPU execution time. */
  totalMs: number;
  phasesMs: Record<StartupPhase, number>;
}

/** Records the existing sequential first-frame boundaries without adding waits. */
export class StartupTiming {
  private next = 0;
  private last: number;
  private readonly phases: Partial<Record<StartupPhase, number>> = {};
  constructor(private readonly started: number) { this.last = started; }

  mark(phase: StartupPhase, now: number) {
    if (STARTUP_PHASES[this.next] !== phase || !Number.isFinite(now) || now < this.last)
      throw Error('Invalid startup timing boundary');
    this.phases[phase] = now - this.last;
    this.last = now;
    this.next++;
  }

  report(): StartupTimingReport {
    if (this.next !== STARTUP_PHASES.length) throw Error('Incomplete startup timing');
    return { totalMs: this.last - this.started, phasesMs: { ...this.phases } as Record<StartupPhase, number> };
  }
}

/** Sequential checkpoints from entry to the first qualified presentation.
 * Concurrent asset/module/backdrop work means each interval is remaining wait,
 * not exclusive work done by that subsystem. Repeated labels describe retries. */
export type GameStartupCheckpoint = 'courseAndProbe' | 'assetsReady' | 'backdropReady' |
  'rendererAdmission' | 'sceneModuleReady' | 'webgpuEnvironmentReady' |
  'webgl2RendererReady' | 'webgl2EnvironmentReady' | 'webgpuFirstFrame' |
  'webgl2FirstFrame' | 'webgpuSceneFailed' | 'webgpuRollback' | 'backendVerified';
export interface GameStartupReport {
  totalMs: number;
  checkpoints: { phase: GameStartupCheckpoint; elapsedMs: number; sinceStartMs: number }[];
}
export class GameStartupTiming {
  private last: number;
  private readonly checkpoints: GameStartupReport['checkpoints'] = [];
  constructor(private readonly started: number) { this.last = started; }
  mark(phase: GameStartupCheckpoint, now: number) {
    if (!Number.isFinite(now) || now < this.last) throw Error('Invalid game startup timing boundary');
    this.checkpoints.push({ phase, elapsedMs: now - this.last, sinceStartMs: now - this.started });
    this.last = now;
  }
  report(): GameStartupReport {
    return { totalMs: this.last - this.started, checkpoints: this.checkpoints.map(checkpoint => ({ ...checkpoint })) };
  }
}
