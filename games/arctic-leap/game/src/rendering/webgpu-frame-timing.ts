import { Recent, type Spread } from './stats';

export interface WebGPUFrameTimingReport {
  /** Synchronous JS elapsed around render submission, including the final quad. */
  cpuSubmission: Spread;
  /** Wall-clock time from submission to observed queue fence, not GPU execution. */
  queueFence: Spread;
  /** Delayed renderer timestamp samples; not necessarily whole-frame GPU work. */
  timestamp: { status: 'unknown' | 'unsupported' | 'awaiting-samples' | 'available'; elapsed: Spread; pending: number; discarded: number };
}

const valid = (ms: number | undefined): ms is number => ms !== undefined && Number.isFinite(ms) && ms > 0;

/** Session-local bounded diagnostics; never influences admission or quality. */
export class WebGPUFrameTiming {
  private readonly cpu = new Recent(600);
  private readonly fence = new Recent(600);
  private readonly gpu = new Recent(600);
  private supported: boolean | undefined;
  private pending = 0;
  private discarded = 0;

  capability(supported: boolean) { this.supported = supported; }
  cpuSubmission(ms: number) { if (valid(ms)) this.cpu.add(ms); }
  queueFence(ms: number) { if (valid(ms)) this.fence.add(ms); }
  queryStarted() { if (this.supported) this.pending++; }
  queryFinished(ms: number | undefined) {
    if (!this.pending) return;
    this.pending--;
    if (valid(ms)) this.gpu.add(ms);
    else this.discarded++;
  }

  report(): WebGPUFrameTimingReport {
    const elapsed = this.gpu.spread();
    return {
      cpuSubmission: this.cpu.spread(), queueFence: this.fence.spread(),
      timestamp: { status: this.supported === undefined ? 'unknown' : !this.supported ? 'unsupported' :
        elapsed.samples ? 'available' : 'awaiting-samples', elapsed, pending: this.pending, discarded: this.discarded },
    };
  }
}
