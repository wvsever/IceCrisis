/** Turns uneven time into even steps. Call `add` with the seconds that passed, then take one step for each `next` that says true. */
export class Steps {
  /** Seconds that are not stepped yet. */ due = 0;
  /** Seconds in a step. */ readonly size: number; /** The most seconds to catch up: after a long stop time is lost rather than made up in a jump. */ readonly most: number;
  constructor(size: number, most = Infinity) { this.size = size; this.most = most; }
  add(seconds: number) { this.due = Math.min(this.due + seconds, this.most); }
  next(): boolean { if (this.due < this.size) return false; this.due -= this.size; return true; }
}
