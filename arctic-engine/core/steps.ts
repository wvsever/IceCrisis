/** Turns uneven time into even steps. Call `add` with the seconds that passed, then take one step for each `next` that says true. */
export class Steps {
  /** Seconds that are not stepped yet. */ due = 0;
  /** Seconds in a step. */ readonly size: number; /** The most seconds to catch up: after a long stop time is lost rather than made up in a jump. */ readonly most: number;
  constructor(size: number, most = Infinity) { if (!(size > 0)) throw new RangeError(`A step has to take time: ${size}`); this.size = size; this.most = most; }
  /** Refuses time without an end, for which `next` would say true for ever. */
  add(seconds: number) { const due = Math.min(this.due + seconds, this.most); if (!Number.isFinite(due)) throw new RangeError(`Not a time: ${seconds}`); this.due = due; }
  next(): boolean { if (this.due < this.size) return false; this.due -= this.size; return true; }
}
