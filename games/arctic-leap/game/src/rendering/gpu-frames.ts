/** Pictures that may be on their way at once: one is being drawn, one waits its turn, and one is finished but not reported yet. With two, a report that came a little late cost a whole picture, though the graphics card kept up. */
export const MAX_GPU_FRAMES_IN_FLIGHT = 3;

/**
 * Hands pictures to WebGPU without waiting for each to be finished, and checks every one.
 * The first is drawn alone, as it also makes the pipelines. A slow graphics card never gets a longer queue than `MAX_GPU_FRAMES_IN_FLIGHT`.
 */
export class GpuFrames {
  private pending = 0;
  private done = 0;
  private retired = false;
  private submitted = 0;
  private rejected = 0;
  private peakPending = 0;
  private failed = 0;

  /** `live` tells whether results still matter, `fail` receives the first and any later problem. A lower `ahead` is there to compare. */
  constructor(private readonly device: Pick<GPUDevice, 'pushErrorScope' | 'popErrorScope'>, private readonly live: () => boolean, private readonly fail: (message: string) => void, private readonly ahead = MAX_GPU_FRAMES_IN_FLIGHT) {}

  /** Pictures that the graphics card has finished without a problem. */
  get completed() { return this.done; }

  /** Permanently fence off this device's submissions, even if a new session becomes live. */
  retire() { this.retired = true; }

  private active() {
    if (!this.retired && !this.live()) this.retire();
    return !this.retired;
  }

  /** No room for another picture yet. */
  get busy() { return this.pending >= (this.done ? Math.min(this.ahead, MAX_GPU_FRAMES_IN_FLIGHT) : 1); }

  /** Counts are session-local. Rejected calls do not execute their render callback. */
  diagnostics() {
    return { pending: this.pending, completed: this.done, submitted: this.submitted,
      rejected: this.rejected, peakPending: this.peakPending, failed: this.failed };
  }

  /** `render` resolves when the graphics card has finished the picture. After the first one it has to submit everything before it returns. */
  draw(render: () => void | Promise<void>) {
    // Enforce admission at the owner, not just at the animation-frame caller.
    if (!this.active() || this.busy) { this.rejected++; return false; }
    this.pending++;
    this.submitted++;
    this.peakPending = Math.max(this.peakPending, this.pending);
    void this.check(render).catch((error) => {
      this.failed++;
      if (this.active()) this.fail(String(error));
    }).finally(() => { this.pending--; });
    return true;
  }

  private async check(render: () => void | Promise<void>) {
    let problem: Promise<GPUError | null> | undefined;
    this.device.pushErrorScope('validation');
    try {
      let work: void | Promise<void>;
      // The scope closes before another picture can open its own: they would get each other's errors.
      try { work = render(); if (!this.done) await work; } finally {
        problem = this.device.popErrorScope();
        // Observe rejection immediately: a lost device can reject this scope while
        // the submitted work is still pending. Await it below for actual validation.
        void problem.catch(() => {});
      }
      await work;
    } finally {
      const error = await problem;
      if (error) throw Error(`WebGPU validation: ${error.message}`);
    }
    if (this.active()) this.done++;
  }
}
