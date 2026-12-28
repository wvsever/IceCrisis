/** Asynchronous GPU elapsed-time queries. No finish(), synchronous result reads or unbounded queue. */
export interface TimerBackend<Q> {
  create(): Q | null;
  begin(query: Q): void;
  end(): void;
  available(query: Q): boolean;
  nanoseconds(query: Q): number;
  disjoint(): boolean;
  lost(): boolean;
  busy(): boolean;
  delete(query: Q): void;
}

export interface GpuDiagnostics {
  status: 'available' | 'context-lost' | 'unsupported';
  pending: number;
  skipped: number;
  discarded: number;
  disjoint: number;
}

const LIMIT = 8;

/** Owns only the queries it creates. Results can arrive several frames late. */
export class GpuTimer<Q> {
  private readonly pending: Q[] = [];
  private active: Q | null = null;
  private skipped = 0;
  private discarded = 0;
  private disjoint = 0;
  private lost = false;
  private disposed = false;

  constructor(private readonly backend: TimerBackend<Q>, private readonly sample: (milliseconds: number) => void) {}

  private contextLost(): boolean {
    if (this.lost) return true;
    if (!this.backend.lost()) return false;
    this.lost = true;
    this.discarded += this.pending.length + Number(this.active !== null);
    this.pending.length = 0;
    this.active = null;
    return true;
  }

  private discardPending() {
    this.discarded += this.pending.length;
    for (const q of this.pending) this.backend.delete(q);
    this.pending.length = 0;
  }

  poll() {
    if (this.disposed || this.contextLost() || this.active !== null) return;
    if (this.backend.disjoint()) {
      this.disjoint++;
      this.discardPending();
      return;
    }
    const completed: number[] = [];
    while (this.pending.length) {
      const q = this.pending[0]!;
      if (!this.backend.available(q)) break;
      completed.push(this.backend.nanoseconds(q));
      this.pending.shift();
      this.backend.delete(q);
    }
    // A disjoint noticed while reading invalidates the entire just-read batch too.
    if (this.backend.disjoint()) {
      this.disjoint++;
      this.discarded += completed.length;
      this.discardPending();
      return;
    }
    for (const ns of completed) {
      if (Number.isFinite(ns) && ns >= 0) this.sample(ns / 1e6);
      else this.discarded++;
    }
  }

  begin() {
    if (this.disposed || this.contextLost() || this.active !== null) return;
    if (this.pending.length >= LIMIT || this.backend.busy()) { this.skipped++; return; }
    const q = this.backend.create();
    if (q === null) { this.skipped++; return; }
    this.backend.begin(q);
    this.active = q;
  }

  end() {
    if (this.disposed || this.contextLost() || this.active === null) return;
    this.backend.end();
    this.pending.push(this.active);
    this.active = null;
  }

  diagnostics(): GpuDiagnostics {
    return { status: this.lost ? 'context-lost' : 'available', pending: this.pending.length + Number(this.active !== null),
      skipped: this.skipped, discarded: this.discarded, disjoint: this.disjoint };
  }

  dispose() {
    if (this.disposed) return;
    if (!this.contextLost()) {
      this.end();
      this.discardPending();
    }
    this.disposed = true;
  }
}

interface TimerExtension {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

export function createGpuTimer(gl: WebGL2RenderingContext, sample: (milliseconds: number) => void): GpuTimer<WebGLQuery> | null {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null;
  if (!ext) return null;
  const target = ext.TIME_ELAPSED_EXT;
  return new GpuTimer({
    create: () => gl.createQuery(),
    begin: q => gl.beginQuery(target, q),
    end: () => gl.endQuery(target),
    available: q => Boolean(gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)),
    nanoseconds: q => Number(gl.getQueryParameter(q, gl.QUERY_RESULT)),
    disjoint: () => Boolean(gl.getParameter(ext.GPU_DISJOINT_EXT)),
    lost: () => gl.isContextLost(),
    busy: () => gl.getQuery(target, gl.CURRENT_QUERY) !== null,
    delete: q => gl.deleteQuery(q),
  }, sample);
}
