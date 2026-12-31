import type { NativeCompute } from './native-compute';

export type ComputeStep = { readonly id: string; readonly after?: readonly string[] } & (
  { readonly kind: 'native'; readonly encode: (pass: GPUComputePassEncoder, tick: number) => void } |
  { readonly kind: 'tsl'; readonly workload: string }
);

/** Resolve once at setup. Dependencies refer to steps in this schedule, not GPU handles.
 * Independent steps retain a deterministic traversal order. */
export function orderComputeSteps(steps: readonly ComputeStep[]): readonly ComputeStep[] {
  const byId = new Map<string, ComputeStep>();
  for (const step of steps) {
    if (!step.id || byId.has(step.id)) throw new Error('Duplicate or empty compute step: ' + step.id);
    byId.set(step.id, Object.freeze({ ...step, after: Object.freeze([...(step.after ?? [])]) }));
  }
  const active = new Set<string>(), complete = new Set<string>(), ordered: ComputeStep[] = [];
  function visit(id: string) {
    if (complete.has(id)) return;
    if (active.has(id)) throw new Error('Compute dependency cycle: ' + id);
    const step = byId.get(id);
    if (!step) throw new Error('Missing compute dependency: ' + id);
    active.add(id);
    for (const dep of step.after ?? []) visit(dep);
    active.delete(id);
    complete.add(id);
    ordered.push(step);
  }
  for (const id of byId.keys()) visit(id);
  return Object.freeze(ordered);
}

/** Persistent plan. Callbacks bind already-created resources; never allocate GPU
 * resources or await inside a step. Each step submits before its dependent step. */
export class ComputeSchedule {
  private readonly ordered: readonly ComputeStep[];
  private running = false;
  private runs = 0;
  private lastTick: number | null = null;
  constructor(private readonly compute: NativeCompute, steps: readonly ComputeStep[]) {
    this.ordered = orderComputeSteps(steps);
    if (!this.ordered.length) throw new Error('Empty compute schedule');
  }
  get order() { return this.ordered.map(s => s.id); }
  snapshot() { return { runs: this.runs, lastTick: this.lastTick }; }
  run(tick: number, sampleId?: string): Promise<void> | undefined {
    if (!Number.isSafeInteger(tick) || tick < 0 || this.running) throw new Error('Invalid or reentrant compute tick');
    if (sampleId !== undefined && !this.ordered.some(s => s.id === sampleId && s.kind === 'native'))
      throw new Error('Timing requires a native step in this schedule');
    this.compute.assertReady();
    this.running = true;
    try {
      let reading: Promise<void> | undefined;
      for (const step of this.ordered) {
        if (step.kind === 'tsl') this.compute.submitTsl(step.workload);
        else {
          const pending = this.compute.submitPass(step.id, pass => step.encode(pass, tick), step.id === sampleId);
          if (pending) reading = pending;
        }
      }
      this.runs++;
      this.lastTick = tick;
      return reading;
    } finally { this.running = false; }
  }
}
