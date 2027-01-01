/** Keys are all or nothing, so the wheel takes a moment: out at a pace that a tap can use, and back to the middle or over to the other side twice as fast. */
export class Wheel {
  at = 0;
  step(want: number, seconds: number) { const rate = want === 0 || Math.sign(want) !== Math.sign(this.at) ? 7.5 : 3.6; this.at += Math.max(-rate * seconds, Math.min(rate * seconds, want - this.at)); return this.at; }
}
