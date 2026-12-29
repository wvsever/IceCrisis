/** Native loss while an owned device is ready. Intentional teardown is not a loss incident. */
export interface DeviceLoss {
  reason: 'destroyed' | 'unknown';
  message: string;
}

export function classifyDeviceLoss(info: Pick<GPUDeviceLostInfo, 'reason' | 'message'>): DeviceLoss {
  return { reason: info.reason === 'destroyed' ? 'destroyed' : 'unknown', message: info.message };
}

export type RecoveryResult = 'recovered' | 'failed' | 'timed-out' | 'cancelled';
export type RecoveryPhase = 'idle' | 'recovering' | RecoveryResult;

export interface RecoveryCandidate {
  dispose(): void;
}

/**
 * One recovery incident at a time. Preparation owns partial resources until it
 * returns a complete detached candidate. Only a synchronous publish transfers
 * that candidate to the caller. A timeout is terminal for the incident: do not
 * start another attempt while an uninterruptible native operation may still run.
 */
export class RecoveryLifecycle<T extends RecoveryCandidate> {
  private phase: RecoveryPhase = 'idle';
  private generation = 0;
  private attempts = 0;
  private failure: string | null = null;
  private active?: AbortController;

  diagnostics() {
    return { phase: this.phase, generation: this.generation, attempts: this.attempts, failure: this.failure };
  }

  /** Fence the current generation before signalling cancellation. */
  cancel() {
    if (this.phase !== 'recovering') return;
    this.generation++;
    this.phase = 'cancelled';
    this.active?.abort();
  }

  /** Stale or duplicate loss callbacks cannot initiate another incident. */
  async recover(expectedGeneration: number, prepare: (signal: AbortSignal) => Promise<T>,
    publish: (candidate: T) => void, options: { maxAttempts: number; milliseconds: number; signal?: AbortSignal }): Promise<RecoveryResult | 'ignored'> {
    if (expectedGeneration !== this.generation || (this.phase !== 'idle' && this.phase !== 'recovered')) return 'ignored';
    if (!Number.isSafeInteger(options.maxAttempts) || options.maxAttempts < 1 ||
        !Number.isFinite(options.milliseconds) || options.milliseconds <= 0) throw Error('Invalid recovery bounds');
    const generation = ++this.generation;
    this.phase = 'recovering';
    this.attempts = 0;
    this.failure = null;
    const controller = new AbortController();
    this.active = controller;
    const current = () => this.generation === generation && this.phase === 'recovering' && !controller.signal.aborted;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelWait!: () => void;
    const interrupted = new Promise<'interrupted'>(resolve => { cancelWait = () => resolve('interrupted'); });
    controller.signal.addEventListener('abort', cancelWait, { once: true });
    const externalCancel = () => this.cancel();
    options.signal?.addEventListener('abort', externalCancel, { once: true });
    if (options.signal?.aborted) this.cancel();
    timer = setTimeout(() => {
      if (!current()) return;
      this.phase = 'timed-out';
      this.failure = 'recovery deadline exceeded';
      controller.abort();
    }, options.milliseconds);
    try {
      while (current() && this.attempts < options.maxAttempts) {
        this.attempts++;
        // Promise handlers stay attached even after the bounded caller returns.
        const operation = Promise.resolve().then(async () => {
          if (!current()) return false;
          const candidate = await prepare(controller.signal);
          let transferred = false;
          try {
            if (!current()) return false;
            publish(candidate);
            transferred = true;
            this.phase = 'recovered';
            this.failure = null;
            return true;
          } finally {
            if (!transferred) candidate.dispose();
          }
        }).catch(error => {
          if (current()) this.failure = String(error);
          return false;
        });
        const result = await Promise.race([operation, interrupted]);
        if (result === true) return 'recovered';
        if (!current()) break;
      }
      if (current()) this.phase = 'failed';
      if (controller.signal.aborted) return this.generation !== generation ? 'cancelled' : 'timed-out';
      return 'failed';
    } finally {
      clearTimeout(timer);
      controller.signal.removeEventListener('abort', cancelWait);
      options.signal?.removeEventListener('abort', externalCancel);
      if (this.active === controller) this.active = undefined;
    }
  }
}
