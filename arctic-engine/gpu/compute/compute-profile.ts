import { Recent } from '../recent.ts';

const LIMIT = 32;
const valid = (ms: number) => Number.isFinite(ms) && ms >= 0;
class Workload {
  readonly cpu = new Recent(120);
  readonly shader = new Recent(120);
  readonly pipeline = new Recent(120);
  submissions = 0;
  compilations = 0;
  compileFailures = 0;
  report() {
    return { submissions: this.submissions, compilations: this.compilations, compileFailures: this.compileFailures,
      cpuSubmission: this.cpu.spread(), shaderDiagnostics: this.shader.spread(), pipelineCreation: this.pipeline.spread() };
  }
}

/** Fixed-cardinality session diagnostics. Overflow is aggregated, never silently dropped. */
export class ComputeProfile {
  private readonly labels = new Map<string, Workload>();
  private readonly overflow = new Workload();
  private direct = 0;
  private indirect = 0;
  private indirectDraws = 0;
  private indexedIndirectDraws = 0;

  private workload(label: string) {
    const existing = label.length <= 128 ? this.labels.get(label) : undefined;
    if (existing) return existing;
    if (label.length > 128 || this.labels.size >= LIMIT) return this.overflow;
    const value = new Workload();
    this.labels.set(label, value);
    return value;
  }
  submitted(label: string, ms: number) {
    const w = this.workload(label);
    w.submissions++;
    if (valid(ms)) w.cpu.add(ms);
  }
  compiled(label: string, shaderMs: number, pipelineMs: number, success: boolean) {
    const w = this.workload(label);
    if (success) w.compilations++;
    else w.compileFailures++;
    if (valid(shaderMs)) w.shader.add(shaderMs);
    if (valid(pipelineMs)) w.pipeline.add(pipelineMs);
  }
  dispatch(indirect: boolean) { if (indirect) this.indirect++; else this.direct++; }
  draw(indexed: boolean) { if (indexed) this.indexedIndirectDraws++; else this.indirectDraws++; }
  report() {
    return { workloads: [...this.labels].map(([label, w]) => ({ label, ...w.report() })), overflow: this.overflow.report(),
      encoded: { directDispatches: this.direct, indirectDispatches: this.indirect,
        indirectDraws: this.indirectDraws, indexedIndirectDraws: this.indexedIndirectDraws } };
  }
}

/** WebGPU timestamps are unsigned 64-bit nanoseconds. Subtract as bigint before
 * conversion. Preserve the existing isolated-probe positive-duration contract;
 * persistent sampling may explicitly retain quantized zero as a valid sample.
 * Neither interpretation proves useful physical timing resolution. */
export function timestampMilliseconds(start: bigint, end: bigint,
  zero: 'discard' | 'allow-quantized' = 'discard'): number | null {
  if (start < 0n || end < start || end > ((1n << 64n) - 1n)) return null;
  const delta = end - start;
  if ((delta === 0n && zero !== 'allow-quantized') || delta > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(delta) / 1e6;
}
