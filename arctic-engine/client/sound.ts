import { Synth } from '../audio/synth.ts';

export type Name = 'step' | 'land' | 'stroke' | 'splash' | 'crack' | 'break' | 'count' | 'go' | 'good' | 'win' | 'lose' | 'call' | 'whine' | 'yelp' | 'coo' | 'ping';
/** All sound is made in code; there are no recordings. Nothing is told by sound alone. */
export class Sound extends Synth {
  private wind!: ReturnType<Synth['steady']>;
  constructor() { super({ level: 0.7, rise: (s) => Math.min(0.05, s * 0.15) }); }
  protected override build() { this.wind = this.steady('bandpass', 420, 0.7, 0.03); }
  /** How much of the wind is heard, 0 to 1: less for someone who listens for something else. */ open = 1;
  storm(v: number) { if (this.ctx) { this.wind.gain.gain.setTargetAtTime((0.025 + v * 0.16) * this.open, this.ctx.currentTime, 0.8); this.wind.filter.frequency.setTargetAtTime(380 + v * 500, this.ctx.currentTime, 0.8); } }
  /** `loud` from 0 to 1, `side` from -1 on the left to 1 on the right. */
  play(name: Name, loud = 1, side = 0) { if (this.ctx && loud > 0.01) this.beside(side, () => this.make(name, loud)); }
  private make(name: Name, loud: number) {
    if (name === 'step') this.hiss(0, 0.09, 'bandpass', 900, 420, 0.1 * loud);
    // Four heavy paws on snow, and a pull through the water.
    else if (name === 'land') { this.hiss(0, 0.22, 'lowpass', 620, 130, 0.5 * loud); this.hiss(0.02, 0.16, 'bandpass', 1500, 700, 0.12 * loud); this.tone(0, 0.18, 88, 44, 0.3 * loud); }
    else if (name === 'stroke') this.hiss(0, 0.5, 'bandpass', 520, 980, 0.16 * loud, { rise: 0.16 });
    else if (name === 'splash') { this.hiss(0, 0.8, 'bandpass', 1300, 380, 0.5 * loud); this.tone(0, 0.25, 90, 42, 0.25 * loud); }
    else if (name === 'crack') { for (const at of [0, 0.06, 0.15, 0.34]) this.hiss(at, 0.08, 'highpass', 2600, 1000, 0.45 * loud); this.hiss(0, 0.7, 'lowpass', 300, 70, 0.5 * loud); }
    else if (name === 'break') { this.hiss(0, 2.2, 'lowpass', 460, 50, 0.8 * loud); this.hiss(0.05, 1.4, 'bandpass', 1500, 400, 0.35 * loud); this.tone(0, 0.8, 66, 30, 0.4 * loud); }
    else if (name === 'count') this.tone(0, 0.2, 440, 440, 0.2, 'triangle'); else if (name === 'go') this.tone(0, 0.6, 880, 880, 0.24, 'triangle');
    else if (name === 'good') [523, 784].forEach((f, n) => this.tone(n * 0.09, 0.35, f, f, 0.16)); else if (name === 'win') [523, 659, 784, 1047].forEach((f, n) => this.tone(n * 0.13, 0.9, f, f, 0.17));
    else if (name === 'lose') [392, 311, 262].forEach((f, n) => this.tone(n * 0.2, 0.8, f, f * 0.97, 0.16));
    else if (name === 'call') { this.tone(0, 0.45, 430, 610, 0.14 * loud, 'sawtooth'); this.tone(0.5, 0.6, 520, 360, 0.12 * loud, 'sawtooth'); }
    // A cub that wants help, one that falls into the cold water, and one that is content.
    else if (name === 'whine') { this.tone(0, 0.5, 560, 760, 0.1 * loud, 'sawtooth'); this.tone(0.42, 0.45, 740, 500, 0.08 * loud, 'sawtooth'); }
    else if (name === 'yelp') { this.tone(0, 0.16, 620, 980, 0.16 * loud, 'sawtooth'); this.tone(0.22, 0.22, 900, 520, 0.13 * loud, 'sawtooth'); }
    else if (name === 'coo') [0, 0.24, 0.48].forEach((at) => this.tone(at, 0.2, 330, 260, 0.16 * loud, 'triangle'));
    else [660, 880].forEach((f, n) => this.tone(n * 0.07, 0.16, f, f, 0.15, 'triangle'));
  }
}
