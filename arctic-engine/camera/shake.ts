/** A jolt of the camera that fades. How it is added to the picture, and whether somebody asked for less motion, is the game's. */
export class Shake {
  private left = 0; private readonly most: number; private readonly fade: number; private readonly reach: number; private readonly pace: readonly [number, number];
  /** `most` a jolt can be, what it loses in a second, metres to each side at 1, and how fast it goes sideways and up. */
  constructor({ most = Infinity, fade, reach, pace }: { most?: number; fade: number; reach: number; pace: readonly [number, number] }) { this.most = most; this.fade = fade; this.reach = reach; this.pace = pace; }
  /** A weaker one does not add to a stronger one. */
  add(power: number) { this.left = Math.max(this.left, Math.min(this.most, power)); }
  stop() { this.left = 0; }
  /** Metres sideways and up, `seconds` after the last picture. */
  step(seconds: number, time: number): [number, number] {
    this.left = Math.max(0, this.left - seconds * this.fade); const k = this.left * this.reach; return [Math.sin(time * this.pace[0]) * k, Math.sin(time * this.pace[1]) * k];
  }
}
