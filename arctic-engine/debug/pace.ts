const WINDOW = 2, SLOW = 0.024, FINE = 0.0185, PATIENCE = 12;
/** Steps down that there are. */
export const LEVELS = 3;
/** Chooses how much is drawn for a graphics card, from how long pictures take. It also goes back up, and does not give up quality that brings no speed. */
export class Pace {
  /** Steps down from the best picture. */ level = 0;
  private time = 0; private pictures = 0; private before = 0; private wait = PATIENCE; private fine = 0; private raised = 99;
  /** Another picture after so many seconds. True when the level changed. */
  feed(seconds: number): boolean {
    this.time += seconds; this.pictures++; if (this.time < WINDOW) return false;
    const mean = this.time / this.pictures, { level } = this; this.time = this.pictures = 0; this.raised++;
    if (mean > SLOW) {
      this.fine = 0;
      // The last step brought nothing: the screen or the battery sets the pace, not the graphics card.
      if (this.before && mean > this.before * 0.93) { this.level--; this.before = 0; this.wait = Infinity; }
      else if (this.level < LEVELS && this.wait < Infinity) { if (this.raised < 4) this.wait *= 2; this.before = mean; this.level++; }
    } else { this.before = 0; if (mean < FINE && this.level && this.wait < Infinity && (this.fine += WINDOW) >= this.wait) { this.fine = 0; this.raised = 0; this.level--; } }
    return this.level !== level;
  }
}
