import type { WebGPUFrameTimingReport } from '../../../../../arctic-engine/debug/pass-timing.ts';
import type { StartupTimingReport } from './startup-timing';
import type { ShadowTrackingDiagnostics } from '../../../../../arctic-engine/light/stable-sun-shadow.ts';
import type { Spread } from '../../../../../arctic-engine/gpu/recent.ts';

export interface Drawn { calls: number; triangles: number }
export type Pass = 'shadow' | 'mirror' | 'main';

export interface Report {
  renderer: string; quality: string; width: number; height: number; pixelRatio: number;
  /** Milliseconds between active frames, and CPU elapsed time around rendering calls (not whole-frame CPU or GPU time). */
  frame: Spread; cpu: Spread;
  webgpuTiming?: WebGPUFrameTimingReport;
  /** Successful first presentation only; excludes asset loading and device initialization. */
  webgpuStartup?: StartupTimingReport;
  /** Latest directional shadow focus, available after the first scene render. */
  shadowTracking?: ShadowTrackingDiagnostics;
  /** The latest frame. */
  passes: Record<Pass | 'total', Drawn>;
  /** The most that one frame has drawn since the start. */
  peak: Record<'main' | 'total', Drawn>;
}
