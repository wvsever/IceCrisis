import type { SoundName } from './mapping';
import { loudness, RATE, synthesize } from './synth';

/** A generated sound and how loud it is. */
export interface Made { channels: Float32Array<ArrayBuffer>[]; loudness: number }

export function make(name: SoundName): Made {
  const channels = synthesize(name) as Float32Array<ArrayBuffer>[];
  return { channels, loudness: loudness(channels, RATE, name === 'ambience') };
}

// Only when this file runs as a worker: `make` is also used without one.
if (typeof document === 'undefined' && typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.addEventListener('message', ({ data: name }: MessageEvent<SoundName>) => {
    const made = make(name);
    self.postMessage({ name, made }, { transfer: made.channels.map((c) => c.buffer) });
  });
}
