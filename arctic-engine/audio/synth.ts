/** The ground for sound that is made in code: starting it, how loud it is, and the two shapes most effects are built from. A game extends it with its own sounds. */
export interface Mix {
  /** Loudness from 0 to 1, until somebody changes it. */ level: number;
  /** What full loudness is for this game. */ full?: number;
  /** Seconds in which a noise of so many seconds comes up. */ rise?: (seconds: number) => number;
}

export class Synth {
  muted = false;
  /** Null until `start`. */ protected ctx: AudioContext | null = null;
  /** Everything goes through here, and then through a limiter. */ protected out!: GainNode;
  /** Two seconds of it. */ protected noise!: AudioBuffer;
  /** Where effects go. A game with an echo adds it here. */ protected into: AudioNode[] = [];
  private volume: number; private readonly full: number; private readonly rise: (seconds: number) => number;
  constructor({ level, full = 1, rise = (s) => Math.min(0.02, s / 4) }: Mix) { this.volume = level; this.full = full; this.rise = rise; }

  /** From 0 to 1. */
  set level(v: number) { this.volume = v; this.turn(); }
  mute(on: boolean) { this.muted = on; this.turn(); }
  private get loud() { return this.muted ? 0 : this.volume * this.full; }
  private turn() { if (this.ctx) this.out.gain.setTargetAtTime(this.loud, this.ctx.currentTime, 0.05); }

  /** Browsers only allow this after a click or a key. Call it at each of them: a page that was away may have to start again. */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext(); this.out = c.createGain(); this.out.gain.value = this.loud; this.out.connect(c.createDynamicsCompressor()).connect(c.destination); this.into = [this.out];
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let n = 0; n < d.length; n++) d[n] = Math.random() * 2 - 1;
    this.build(c);
  }
  /** What sounds all the time. Called once, by the first `start`. */
  protected build(_: AudioContext) {}
  /** Noise through a filter that goes on for good, such as wind or a wash. */
  protected steady(type: BiquadFilterType, hz: number, q: number, loud: number, into: AudioNode = this.out) {
    const c = this.ctx!, s = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain(); s.buffer = this.noise; s.loop = true; filter.type = type; filter.frequency.value = hz; filter.Q.value = q; gain.gain.value = loud;
    s.connect(filter).connect(gain).connect(into); s.start(); return { filter, gain };
  }

  /** Noise through a filter that moves, `at` seconds from now: a splash, a crack, a step. */
  protected hiss(at: number, seconds: number, type: BiquadFilterType, from: number, to: number, loud: number, { q = 1, rise = this.rise(seconds) } = {}) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), t = c.currentTime + at; s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + seconds);
    s.connect(f).connect(this.swell(t, seconds, loud, rise)); s.start(t, Math.random()); s.stop(t + seconds + 0.05);
  }
  /** A note that may slide, `at` seconds from now. */
  protected tone(at: number, seconds: number, from: number, to: number, loud: number, type: OscillatorType = 'sine') {
    const c = this.ctx!, o = c.createOscillator(), t = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + seconds);
    o.connect(this.swell(t, seconds, loud, 0.012)); o.start(t); o.stop(t + seconds + 0.05);
  }
  /** Lets what `play` makes come from one side: -1 is left, 1 is right. */
  protected beside(side: number, play: () => void) {
    const { ctx, into } = this; if (!ctx || Math.abs(side) < 0.02) { play(); return; }
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, side)); for (const to of into) p.connect(to); this.into = [p]; try { play(); } finally { this.into = into; }
  }
  /** Comes up fast and dies away. An exponential ramp may not touch 0. */
  private swell(t: number, seconds: number, loud: number, rise: number) {
    const g = this.ctx!.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, loud), t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    for (const to of this.into) g.connect(to); return g;
  }
}
