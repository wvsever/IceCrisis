import type { SoundName } from './mapping';
import { make, type Made } from './synth-worker';

/** Makes sounds beside the page, so that loading goes on meanwhile. Where that is impossible, or goes wrong, the page makes them itself. */
export class SoundMaker {
  private worker: Worker | null = null;
  private readonly waiting = new Map<SoundName, (made: Made | null) => void>();

  constructor() {
    if (typeof Worker === 'undefined') return;
    try {
      this.worker = new Worker(new URL('./synth-worker.ts', import.meta.url), { type: 'module' });
      this.worker.addEventListener('message', ({ data }: MessageEvent<{ name: SoundName; made: Made }>) => this.done(data.name, data.made));
      this.worker.addEventListener('error', (event) => { event.preventDefault(); this.dispose(); });
    } catch { this.worker = null; }
  }

  private done(name: SoundName, made: Made | null) {
    const tell = this.waiting.get(name);
    this.waiting.delete(name);
    tell?.(made);
  }

  async make(name: SoundName): Promise<Made> {
    const { worker } = this;
    const made = worker && await new Promise<Made | null>((resolve) => { this.waiting.set(name, resolve); worker.postMessage(name); });
    return made ?? make(name);
  }

  /** Sounds that are still being made are then made by the page. */
  dispose() {
    this.worker?.terminate();
    this.worker = null;
    for (const name of [...this.waiting.keys()]) this.done(name, null);
  }
}
