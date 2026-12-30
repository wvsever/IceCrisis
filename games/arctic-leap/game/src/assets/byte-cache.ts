/** Encoded asset bytes only, scoped to an explicit session/build owner.
 * Keys must include the resolved URL and immutable revision/stage identity.
 * No global cache, decoded object reuse or GPU memory accounting. */
export interface AssetByteCacheLimits {
  maxEntries: number;
  maxBytes: number;
  maxPending: number;
}

export type AssetByteLoader = (signal: AbortSignal) => Promise<ArrayBuffer>;

export class AssetByteCache {
  private readonly entries = new Map<string, ArrayBuffer>();
  private readonly pending = new Map<string, Promise<ArrayBuffer>>();
  private readonly lifetime = new AbortController();
  private retainedBytes = 0;
  private hits = 0;
  private misses = 0;
  private joins = 0;
  private evictions = 0;
  private bypasses = 0;
  private rejectedAdmissions = 0;
  private readonly limits: AssetByteCacheLimits;

  constructor(limits: AssetByteCacheLimits) {
    for (const value of [limits.maxEntries, limits.maxBytes, limits.maxPending]) {
      if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Invalid asset byte cache limit');
    }
    if (!limits.maxPending) throw new RangeError('Asset byte cache requires a positive pending limit');
    this.limits = { ...limits };
  }

  /** Retained encoded bytes are exact ArrayBuffer lengths; excludes pending,
   * transient and caller-owned copies, decoded resources and GPU allocations. */
  diagnostics() {
    return {
      entries: this.entries.size, retainedBytes: this.retainedBytes, pending: this.pending.size,
      hits: this.hits, misses: this.misses, joins: this.joins, evictions: this.evictions,
      bypasses: this.bypasses, rejectedAdmissions: this.rejectedAdmissions,
      closed: this.lifetime.signal.aborted,
    };
  }

  /** Concurrent requests for one immutable key share a producer. Consumers
   * receive independent copies and may cancel without cancelling peers. */
  async get(key: string, load: AssetByteLoader, signal?: AbortSignal): Promise<ArrayBuffer> {
    this.lifetime.signal.throwIfAborted();
    signal?.throwIfAborted();
    if (!key) throw new Error('Asset byte cache requires an identity key');
    const cached = this.entries.get(key);
    if (cached) {
      this.hits++;
      this.entries.delete(key);
      this.entries.set(key, cached);
      return cached.slice(0);
    }
    let work = this.pending.get(key);
    if (work) {
      this.joins++;
    } else {
      if (this.pending.size >= this.limits.maxPending) {
        this.rejectedAdmissions++;
        throw new Error('Asset byte cache pending limit reached');
      }
      this.misses++;
      const lifetime = this.lifetime.signal;
      work = Promise.resolve().then(() => {
        lifetime.throwIfAborted();
        return load(lifetime);
      }).then(bytes => {
        lifetime.throwIfAborted();
        // Own a snapshot, never retain producer-mutable or detachable storage.
        const owned = bytes.slice(0);
        this.admit(key, owned);
        return owned;
      }).finally(() => { this.pending.delete(key); });
      this.pending.set(key, work);
    }
    const bytes = await waitForBytes(work, this.lifetime.signal, signal);
    this.lifetime.signal.throwIfAborted();
    signal?.throwIfAborted();
    return bytes.slice(0);
  }

  private admit(key: string, bytes: ArrayBuffer): void {
    if (!this.limits.maxEntries || bytes.byteLength > this.limits.maxBytes || !this.limits.maxBytes) {
      this.bypasses++;
      return;
    }
    while (this.entries.size >= this.limits.maxEntries || this.retainedBytes > this.limits.maxBytes - bytes.byteLength) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      const removed = this.entries.get(oldest.value)!;
      this.entries.delete(oldest.value);
      this.retainedBytes -= removed.byteLength;
      this.evictions++;
    }
    this.entries.set(key, bytes);
    this.retainedBytes += bytes.byteLength;
  }

  /** Terminal closure: release retained bytes, reject waiters, abort producers.
   * Producers which ignore cancellation cannot repopulate the closed cache. */
  close(): void {
    if (this.lifetime.signal.aborted) return;
    this.lifetime.abort();
    this.entries.clear();
    this.pending.clear();
    this.retainedBytes = 0;
  }
}

function waitForBytes(work: Promise<ArrayBuffer>, lifetime: AbortSignal, consumer?: AbortSignal): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const signals = consumer && consumer !== lifetime ? [lifetime, consumer] : [lifetime];
    const remove = () => { for (const signal of signals) signal.removeEventListener('abort', abort); };
    const abort = () => {
      remove();
      reject(signals.find(signal => signal.aborted)?.reason);
    };
    // Attach handlers even if already aborted, to observe producer rejection.
    work.then(bytes => { remove(); resolve(bytes); }, error => { remove(); reject(error); });
    for (const signal of signals) signal.addEventListener('abort', abort, { once: true });
    if (signals.some(signal => signal.aborted)) abort();
  });
}
