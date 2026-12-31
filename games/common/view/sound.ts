/** All sound is made in code; there are no recordings. Nothing is told by sound alone. */
export class Sound {
  private ctx: AudioContext | null = null; private out!: GainNode; private noise!: AudioBuffer; private wind!: { gain: GainNode; filter: BiquadFilterNode }; muted = false; private volume = 0.7;
  set level(v: number) { this.volume = v; this.set(); }
  mute(on: boolean) { this.muted = on; this.set(); }
  private set() { if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05); }
  /** Browsers only allow this after a click or a key. */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext(); this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : this.volume; this.out.connect(c.createDynamicsCompressor()).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let n = 0; n < d.length; n++) d[n] = Math.random() * 2 - 1;
    const s = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain(); s.buffer = this.noise; s.loop = true; filter.type = 'bandpass'; filter.frequency.value = 420; filter.Q.value = 0.7; gain.gain.value = 0.03; s.connect(filter).connect(gain).connect(this.out); s.start(); this.wind = { gain, filter };
  }
  storm(v: number) { if (this.ctx) { this.wind.gain.gain.setTargetAtTime(0.025 + v * 0.16, this.ctx.currentTime, 0.8); this.wind.filter.frequency.setTargetAtTime(380 + v * 500, this.ctx.currentTime, 0.8); } }
  private hiss(at: number, seconds: number, type: BiquadFilterType, from: number, to: number, loud: number) { const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at; s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + seconds); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, loud), t + Math.min(0.05, seconds * 0.15)); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + seconds + 0.05); }
  private tone(at: number, seconds: number, from: number, to: number, loud: number, type: OscillatorType = 'sine') { const c = this.ctx!, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + seconds); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds); o.connect(g).connect(this.out); o.start(t); o.stop(t + seconds + 0.05); }
  /** `loud` from 0 to 1. */
  play(name: 'step' | 'splash' | 'crack' | 'break' | 'count' | 'go' | 'good' | 'win' | 'lose' | 'call' | 'ping', loud = 1) {
    if (!this.ctx || loud <= 0.01) return;
    if (name === 'step') this.hiss(0, 0.09, 'bandpass', 900, 420, 0.1 * loud);
    else if (name === 'splash') { this.hiss(0, 0.8, 'bandpass', 1300, 380, 0.5 * loud); this.tone(0, 0.25, 90, 42, 0.25 * loud); }
    else if (name === 'crack') { for (const at of [0, 0.06, 0.15, 0.34]) this.hiss(at, 0.08, 'highpass', 2600, 1000, 0.45 * loud); this.hiss(0, 0.7, 'lowpass', 300, 70, 0.5 * loud); }
    else if (name === 'break') { this.hiss(0, 2.2, 'lowpass', 460, 50, 0.8 * loud); this.hiss(0.05, 1.4, 'bandpass', 1500, 400, 0.35 * loud); this.tone(0, 0.8, 66, 30, 0.4 * loud); }
    else if (name === 'count') this.tone(0, 0.2, 440, 440, 0.2, 'triangle'); else if (name === 'go') this.tone(0, 0.6, 880, 880, 0.24, 'triangle');
    else if (name === 'good') [523, 784].forEach((f, n) => this.tone(n * 0.09, 0.35, f, f, 0.16)); else if (name === 'win') [523, 659, 784, 1047].forEach((f, n) => this.tone(n * 0.13, 0.9, f, f, 0.17));
    else if (name === 'lose') [392, 311, 262].forEach((f, n) => this.tone(n * 0.2, 0.8, f, f * 0.97, 0.16));
    else if (name === 'call') { this.tone(0, 0.45, 430, 610, 0.14 * loud, 'sawtooth'); this.tone(0.5, 0.6, 520, 360, 0.12 * loud, 'sawtooth'); }
    else [660, 880].forEach((f, n) => this.tone(n * 0.07, 0.16, f, f, 0.15, 'triangle'));
  }
}
