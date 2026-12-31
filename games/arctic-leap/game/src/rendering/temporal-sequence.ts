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

/** Fixed 8-sample Halton(2,3) cycle; index zero is the first presented sample.
 * The phase depends on accepted presentations, never wall time or simulation tick. */
export function temporalJitter(index: number): readonly [number, number] {
  if (!Number.isSafeInteger(index) || index < 0) throw Error('Invalid temporal sample index');
  const phase = index % 8 + 1;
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

/** Tickets fence completion across async submissions and resets.
 * A ticket is accepted at most once, after a successful presentation fence.
 * No pending or stale ticket can advance the sample sequence. */
export class TemporalSequence {
  private epoch=0;
  private count=0;
  private pending: TemporalSample | undefined;
  private reason: TemporalReset='initial';
  private terminal=false;

  diagnostics() {
    return { generation:this.epoch, acceptedSamples:this.count, lastReset:this.reason, disposed:this.terminal };
  }

  invalidate(reason: TemporalReset) {
    if (this.terminal) return;
    this.epoch++;
    this.count=0;
    this.pending=undefined;
    this.reason=reason;
    this.terminal=reason==='disposed';
  }

  begin(): TemporalSample {
    if (this.terminal) throw Error('Temporal sequence disposed');
    if (this.pending) this.invalidate('overlap');
    const jitter=Object.freeze(temporalJitter(this.count));
    const ticket=Object.freeze({generation:this.epoch,index:this.count,jitter});
    this.pending=ticket;
    return ticket;
  }

  complete(ticket: TemporalSample): boolean {
    if (this.terminal || ticket !== this.pending) return false;
    this.pending=undefined;
    this.count++;
    return true;
  }

  abort(ticket: TemporalSample, reason: 'failed-frame' | 'device-loss' = 'failed-frame') {
    if (ticket===this.pending) this.invalidate(reason);
  }
}
