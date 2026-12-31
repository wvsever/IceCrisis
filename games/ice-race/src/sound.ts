/** All sound is made in code; there are no recordings. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode; private noise!: AudioBuffer;
  private motor!: { a: OscillatorNode; b: OscillatorNode; filter: BiquadFilterNode; gain: GainNode }; private rush!: { filter: BiquadFilterNode; gain: GainNode };
  muted = false; private volume = 0.8;
  /** From 0 to 1. */
  set level(v: number) { this.volume = v; this.mute(this.muted); }

  /** Browsers only allow this after a click or a key. */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext(), out = this.out = c.createGain(); out.gain.value = this.muted ? 0 : this.volume * 0.88; out.connect(c.createDynamicsCompressor()).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let n = 0; n < d.length; n++) d[n] = Math.random() * 2 - 1;
    const a = c.createOscillator(), b = c.createOscillator(), filter = c.createBiquadFilter(), gain = c.createGain(); a.type = 'sawtooth'; b.type = 'square'; filter.type = 'lowpass'; filter.Q.value = 1.5; gain.gain.value = 0;
    a.connect(filter); b.connect(filter); filter.connect(gain).connect(out); a.start(); b.start(); this.motor = { a, b, filter, gain };
    const s = c.createBufferSource(), wash = c.createBiquadFilter(), loud = c.createGain(); s.buffer = this.noise; s.loop = true; wash.type = 'bandpass'; wash.frequency.value = 700; wash.Q.value = 0.6; loud.gain.value = 0; s.connect(wash).connect(loud).connect(out); s.start(); this.rush = { filter: wash, gain: loud };
  }
  mute(on: boolean) { this.muted = on; if (this.ctx) this.out.gain.setTargetAtTime(on ? 0 : this.volume * 0.88, this.ctx.currentTime, 0.05); }
  /** The engine and the water along the hull; `on` is false when there is no race. In the air the propeller spins freely. */
  drive(on: boolean, gas: number, speed: number, flying = false, drift = false, /** How icy the ground is under a snow scooter; null in a boat. */ ice: number | null = null) {
    void ice;
    if (!this.ctx) return;
    const t = this.ctx.currentTime, hz = 42 + speed * 3.1 + (gas ? (flying ? 34 : 10) : 0);
    this.motor.a.frequency.setTargetAtTime(hz, t, 0.09); this.motor.b.frequency.setTargetAtTime(hz * 0.503, t, 0.09); this.motor.filter.frequency.setTargetAtTime(260 + speed * 34 + (gas ? 260 : 0), t, 0.1);
    this.motor.gain.gain.setTargetAtTime(on ? (gas ? 0.13 : 0.07) : 0, t, 0.12); this.rush.gain.gain.setTargetAtTime(on ? (flying ? 0.03 : Math.min(0.2, speed * 0.007) + (drift ? 0.16 : 0)) : 0.015, t, 0.2); this.rush.filter.frequency.setTargetAtTime(450 + speed * 34 + (drift ? 500 : 0), t, 0.2);
  }
  private tone(at: number, seconds: number, from: number, to: number, loud: number, type: OscillatorType = 'sine') {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + seconds);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds); o.connect(g).connect(this.out); o.start(t); o.stop(t + seconds + 0.05);
  }
  /** Something heavy at a distance; `loud` is 0 to 1. */
  far(name: 'crack' | 'calve' | 'pour' | 'roar' | 'splash', loud: number) {
    if (!this.ctx || loud <= 0) return;
    const c = this.ctx, noise = (at: number, seconds: number, type: BiquadFilterType, from: number, to: number, level: number) => {
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at; s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + seconds);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * loud), t + Math.min(0.12, seconds * 0.1)); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + seconds + 0.05);
    };
    if (name === 'crack') { for (const at of [0, 0.05, 0.13, 0.31]) noise(at, 0.09, 'highpass', 2600, 900, 0.5); noise(0, 0.9, 'lowpass', 300, 70, 0.6); }
    else if (name === 'splash') { noise(0, 0.9, 'bandpass', 1300, 380, 0.7); noise(0.04, 0.5, 'lowpass', 400, 80, 0.7); }
    else if (name === 'pour') { noise(0, 4.6, 'highpass', 1400, 3200, 0.16); noise(0, 4.6, 'bandpass', 500, 240, 0.3); }
    else if (name === 'roar') { noise(0, 6.5, 'lowpass', 260, 45, 1.1); noise(0.2, 5, 'bandpass', 900, 300, 0.4); for (const at of [0.4, 0.9, 1.3, 1.9]) noise(at, 0.5, 'lowpass', 520, 90, 0.6); }
    else { noise(0, 3.4, 'lowpass', 420, 50, 1); noise(0.03, 2.2, 'bandpass', 1500, 420, 0.55); noise(0.5, 3, 'bandpass', 700, 260, 0.25); this.tone(0, 1.1, 62, 28, 0.5 * loud); }
  }
  play(name: 'ready' | 'go' | 'lap' | 'finish' | 'bump' | 'fish' | 'boost' | 'splash' | 'thud', power = 1) {
    if (!this.ctx) return;
    if (name === 'ready') this.tone(0, 0.22, 440, 440, 0.22, 'triangle');
    else if (name === 'go') this.tone(0, 0.7, 880, 880, 0.26, 'triangle');
    else if (name === 'lap') [659, 988].forEach((f, n) => this.tone(n * 0.1, 0.4, f, f, 0.16));
    else if (name === 'finish') [523, 659, 784, 1047].forEach((f, n) => this.tone(n * 0.13, 0.9, f, f, 0.18));
    else if (name === 'fish') { this.tone(0, 0.12, 520, 180, 0.24); this.tone(0.09, 0.5, 260, 1050, 0.17, 'triangle'); this.tone(0.17, 0.5, 390, 1575, 0.09); }
    else if (name === 'boost') { this.tone(0, 2.2, 70, 520, 0.16, 'sawtooth'); this.tone(0.2, 2, 210, 1575, 0.07, 'triangle'); }
    else if (name === 'thud') this.tone(0, 0.25, 90, 40, Math.min(0.5, 0.2 * power));
    else if (name === 'splash') { this.far('splash', Math.min(1, power * 0.45)); this.tone(0, 0.25, 90, 40, 0.35); }
    else {
      const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime, loud = Math.min(0.6, power * 0.05);
      s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(1500, t); f.frequency.exponentialRampToValueAtTime(140, t + 0.3); g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + 0.4);
      this.tone(0, 0.2, 110, 48, loud);
    }
  }
}
