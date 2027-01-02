/** Keys are all or nothing, so the wheel takes a moment: out at a pace that a tap can use, and back to the middle or over to the other side faster. */
export class Wheel {
  at = 0; private readonly out: number; private readonly back: number;
  /** Shares of the whole wheel a second. */
  constructor(out = 3.6, back = 7.5) { this.out = out; this.back = back; }
  step(want: number, seconds: number) { const rate = want === 0 || Math.sign(want) !== Math.sign(this.at) ? this.back : this.out; this.at += Math.max(-rate * seconds, Math.min(rate * seconds, want - this.at)); return this.at; }
}
