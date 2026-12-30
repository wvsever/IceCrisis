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
