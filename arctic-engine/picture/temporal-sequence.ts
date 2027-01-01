import { Matrix4 } from 'three';


/** CPU bookkeeping only. No history texture or temporal filtering is implied. */
export type TemporalReset = 'initial' | 'resolution' | 'replay' | 'camera-cut' |
  'model' | 'lighting' | 'device-loss' | 'failed-frame' | 'overlap' | 'disposed';

export interface TemporalSample {
  readonly generation: number;
  readonly index: number;
  /** Pixel units at the actual scene-target resolution. */
  readonly jitter: readonly [number, number];
}

function radicalInverse(index: number, base: number) {
  let result = 0, fraction = 1/base;
  while (index > 0) {
    result += (index % base)*fraction;
    index = Math.floor(index/base);
    fraction /= base;
  }
  return result;
}

/** Fixed Halton(2,3) cycle of 8 samples, or as many as asked for; index zero is the first presented sample.
 * The phase depends on accepted presentations, never wall time or simulation tick. */
export function temporalJitter(index: number, cycle = 8): readonly [number, number] {
  if (!Number.isSafeInteger(index) || index < 0) throw Error('Invalid temporal sample index');
  const phase = index % cycle + 1;
  return [radicalInverse(phase, 2)-0.5, radicalInverse(phase, 3)-0.5];
}

/** Apply a clip-space translation to a COPY of the original projection.
 * Positive jitter moves the rendered image right/up in NDC (not CSS pixels).
 * Future callers must also update the inverse on their private presentation
 * camera. Never mutate the gameplay, mirror or diagnostic evidence camera. */
export function jitteredProjection(projection: Matrix4, jitter: readonly [number, number],
  width: number, height: number): Matrix4 {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 ||
      !jitter.every(v => Number.isFinite(v) && Math.abs(v) <= 0.5))
    throw Error('Invalid temporal projection dimensions or jitter');
  const result = projection.clone(), m = result.elements, x = 2*jitter[0]/width, y = 2*jitter[1]/height;
  for (let column=0; column<4; column++) {
    const i=column*4, w=m[i+3]!;
    m[i]=m[i]!+x*w;
    m[i+1]=m[i+1]!+y*w;
  }
  return result;
}

/** Tickets fence completion across asynchronous queue fences and resets.
 * Match the existing bounded GPU submission pipeline: after warm-up two
 * frames may be in flight. Assign distinct sample indices at submission,
 * but advance the committed phase only over an ordered completed prefix.
 * This is CPU bookkeeping, not a validation receipt or a history texture. */
export class TemporalSequence {
  private readonly maxInFlight: number;
  private epoch=0;
  private count=0;
  private pending: { ticket: TemporalSample; completed: boolean }[]=[];
  private reason: TemporalReset='initial';
  private terminal=false;

  constructor(maxInFlight = 2) {
    if (!Number.isSafeInteger(maxInFlight) || maxInFlight < 1) throw Error('Invalid temporal in-flight limit');
    this.maxInFlight = maxInFlight;
  }

  diagnostics() {
    return { generation:this.epoch, acceptedSamples:this.count, lastReset:this.reason, disposed:this.terminal };
  }

  invalidate(reason: TemporalReset) {
    if (this.terminal) return;
    this.epoch++;
    this.count=0;
    this.pending=[];
    this.reason=reason;
    this.terminal=reason==='disposed';
  }

  begin(): TemporalSample {
    if (this.terminal) throw Error('Temporal sequence disposed');
    // A caller exceeding the bounded outstanding window (including a
    // completed successor waiting for its predecessor) must not grow a
    // history queue or reuse indices in the same generation. Fail closed.
    if (this.pending.length>=this.maxInFlight) this.invalidate('overlap');
    const index=this.count+this.pending.length;
    const jitter=Object.freeze(temporalJitter(index));
    const ticket=Object.freeze({generation:this.epoch,index,jitter});
    this.pending.push({ticket,completed:false});
    return ticket;
  }

  /** True means the exact outstanding ticket was marked completed once.
   * A successor may be buffered until the preceding ticket completes. */
  complete(ticket: TemporalSample): boolean {
    if (this.terminal) return false;
    const entry=this.pending.find(entry=>entry.ticket===ticket);
    if (!entry || entry.completed) return false;
    entry.completed=true;
    while (this.pending[0]?.completed) {
      this.pending.shift();
      this.count++;
    }
    return true;
  }

  /** Exact outstanding submission, not a copied or already completed ticket. */
  isPending(ticket: TemporalSample): boolean {
    return !this.terminal && this.pending.some(entry=>entry.ticket===ticket && !entry.completed);
  }

  abort(ticket: TemporalSample, reason: 'failed-frame' | 'device-loss' = 'failed-frame') {
    // The presentation finally block calls abort even after completion.
    // A completed successor buffered behind its predecessor is not a failure.
    if (this.pending.some(entry=>entry.ticket===ticket && !entry.completed)) this.invalidate(reason);
  }
}
