import type { NativeCompute } from './native-compute.ts';

/** Logical resource IDs describe whole-resource hazards, not native handles.
 * Persistent/external inputs may be read without an in-graph producer. */
export type ComputeStep = {
  readonly id: string;
  readonly after?: readonly string[];
  readonly reads?: readonly string[];
  readonly writes?: readonly string[];
} & (
  { readonly kind: 'native'; readonly encode: (pass: GPUComputePassEncoder, tick: number) => void } |
  { readonly kind: 'tsl'; readonly workload: string } |
  { readonly kind: 'render'; readonly execute: (tick: number) => void }
);

/** Resolve once at setup. Dependencies refer to steps in this schedule, not GPU handles.
 * Independent steps retain a deterministic traversal order. */
export function orderComputeSteps(steps: readonly ComputeStep[]): readonly ComputeStep[] {
  const byId = new Map<string, ComputeStep>();
  for (const step of steps) {
    if (!step.id || byId.has(step.id)) throw new Error('Duplicate or empty compute step: ' + step.id);
    const resources = (ids: readonly string[] = []) => {
      if (ids.some(id => !id) || new Set(ids).size !== ids.length)
        throw new Error('Invalid resource declaration: ' + step.id);
      return Object.freeze([...ids]);
    };
    byId.set(step.id, Object.freeze({ ...step, after: Object.freeze([...(step.after ?? [])]),
      reads: resources(step.reads), writes: resources(step.writes) }));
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
  // A deterministic traversal alone is not a dependency. Require an explicit
  // (possibly transitive) edge for every declared RAW, WAR or WAW hazard.
  const ancestors = new Map<string, Set<string>>();
  const previous: ComputeStep[] = [];
  for (const step of ordered) {
    const dependencies = new Set<string>();
    for (const id of step.after ?? []) {
      dependencies.add(id);
      for (const parent of ancestors.get(id)!) dependencies.add(parent);
    }
    const reads = new Set(step.reads), writes = new Set(step.writes);
    for (const prior of previous) {
      const conflict = prior.writes?.some(id => reads.has(id) || writes.has(id)) ||
        prior.reads?.some(id => writes.has(id));
      if (conflict && !dependencies.has(prior.id))
        throw new Error('Unordered resource hazard: ' + prior.id + ' / ' + step.id);
    }
    ancestors.set(step.id, dependencies);
    previous.push(step);
  }
  return Object.freeze(ordered);
}

type NativeStep = Extract<ComputeStep, {kind:'native'}>;
type Segment = {kind:'native'; steps:NativeStep[]; labels:string[]; label:string} |
  {kind:'tsl'; workload:string} | {kind:'render'; execute:(tick:number)=>void};

/** Partition once; native passes stay separate within one submission. TSL owns
 * its encoder and submission, so it is an explicit segment boundary. */
function segments(ordered: readonly ComputeStep[]): Segment[] {
  const result: Segment[]=[];
  for (const step of ordered) {
    if (step.kind==='tsl') { result.push({kind:'tsl',workload:step.workload}); continue; }
    if (step.kind==='render') { result.push({kind:'render',execute:step.execute}); continue; }
    const last=result.at(-1);
    if (last?.kind==='native') { last.steps.push(step); last.labels.push(step.id); }
    else result.push({kind:'native',steps:[step],labels:[step.id],label:'schedule:'+step.id});
  }
  return result;
}

/** Persistent plan. Callbacks bind already-created resources; never allocate GPU
 * resources, submit recursively, write queue data or await inside a native step.
 * Render steps are synchronous submission boundaries, not encoder callbacks. */
export class ComputeSchedule {
  private readonly ordered: readonly ComputeStep[];
  private readonly segments: Segment[];
  private running = false;
  private runs = 0;
  private lastTick: number | null = null;
  private readonly compute: NativeCompute;
  constructor(compute: NativeCompute, steps: readonly ComputeStep[]) {
    this.compute = compute;
    this.ordered = orderComputeSteps(steps);
    if (!this.ordered.length) throw new Error('Empty compute schedule');
    this.segments=segments(this.ordered);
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
      for (const segment of this.segments) {
        if (segment.kind==='tsl') this.compute.submitTsl(segment.workload);
        else if (segment.kind==='render') {
          // Three owns its render encoder; specialized native draws may submit
          // through this same NativeCompute session. Never cross this boundary.
          this.compute.assertReady();
          const result: unknown = segment.execute(tick);
          if (result !== undefined) throw new Error('Render step must submit synchronously and return void');
          this.compute.assertReady();
        } else {
          const sampled=sampleId!==undefined && segment.labels.includes(sampleId) ? sampleId : undefined;
          const pending=this.compute.submitPassBatch(segment.label,
            (pass,index)=>segment.steps[index]!.encode(pass,tick),segment.labels,sampled);
          if (pending) reading=pending;
        }
      }
      this.runs++;
      this.lastTick = tick;
      return reading;
    } finally { this.running = false; }
  }
}
