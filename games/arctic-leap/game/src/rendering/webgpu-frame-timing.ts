import { Recent, type Spread } from '../../../../../arctic-engine/gpu/recent.ts';

export type TimedRenderPass = 'mirror' | 'scene' | 'glare';
export interface PassTimingReport {
  status: 'unknown' | 'unsupported' | 'awaiting-samples' | 'available';
  elapsed: Spread;
  pending: number;
  discarded: number;
}

export interface WebGPUFrameTimingReport {
  /** Synchronous JS elapsed around render submission, including the final quad. */
  cpuSubmission: Spread;
  /** Wall-clock time from submission to observed queue fence, not GPU execution. */
  queueFence: Spread;
  /** Delayed renderer timestamp samples; not necessarily whole-frame GPU work. */
  /** Original per-pass renderer timestamps, not isolated shadow or presentation costs. */
  renderPasses: Record<TimedRenderPass, PassTimingReport>;
  timestamp: { status: 'unknown' | 'unsupported' | 'awaiting-samples' | 'available'; elapsed: Spread; pending: number; discarded: number };
}

const valid = (ms: number | undefined): ms is number => ms !== undefined && Number.isFinite(ms) && ms > 0;

/** Session-local bounded diagnostics; never influences admission or quality. */
export class WebGPUFrameTiming {
  private readonly cpu = new Recent(600);
  private readonly fence = new Recent(600);
  private readonly gpu = new Recent(600);
  private readonly passes = {
    mirror: { samples: new Recent(600), pending: 0, discarded: 0 },
    scene: { samples: new Recent(600), pending: 0, discarded: 0 },
    glare: { samples: new Recent(600), pending: 0, discarded: 0 },
  };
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

  /** Observe the existing query promise, never create a second query or await on the frame path.
   * Each pass settles independently; missing data cannot hide a valid sibling pass. */
  observePass(pass: TimedRenderPass, result: Promise<{ delta: number } | null>, live: () => boolean) {
    if (!this.supported) return;
    const record = this.passes[pass];
    record.pending++;
    const finish = (ms: number | undefined) => {
      record.pending--;
      if (valid(ms)) record.samples.add(ms);
      else record.discarded++;
    };
    void result.then(part => finish(live() ? part?.delta : undefined), () => finish(undefined));
  }

  private passReport(pass: TimedRenderPass): PassTimingReport {
    const { samples, pending, discarded } = this.passes[pass];
    const elapsed = samples.spread();
    return { status: this.supported === undefined ? 'unknown' : !this.supported ? 'unsupported' :
      elapsed.samples ? 'available' : 'awaiting-samples', elapsed, pending, discarded };
  }

  report(): WebGPUFrameTimingReport {
    const elapsed = this.gpu.spread();
    return {
      cpuSubmission: this.cpu.spread(), queueFence: this.fence.spread(),
      renderPasses: { mirror: this.passReport('mirror'), scene: this.passReport('scene'), glare: this.passReport('glare') },
      timestamp: { status: this.supported === undefined ? 'unknown' : !this.supported ? 'unsupported' :
        elapsed.samples ? 'available' : 'awaiting-samples', elapsed, pending: this.pending, discarded: this.discarded },
    };
  }
}
