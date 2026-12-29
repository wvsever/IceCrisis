/** All sound is made in code; there are no recordings. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode; private echo!: GainNode; private noise!: AudioBuffer;
  private wind!: GainNode; private cave!: GainNode; private machine!: GainNode; private deep!: BiquadFilterNode;
  muted = false;

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext();
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.8;
    this.deep = c.createBiquadFilter(); this.deep.type = 'lowpass'; this.deep.frequency.value = 18000;
    const limit = c.createDynamicsCompressor(); this.deep.connect(this.out).connect(limit).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate); const d = this.noise.getChannelData(0); for (let n = 0; n < d.length; n++) d[n] = Math.random() * 2 - 1;
    // A cave: noise that dies away.
    const hall = c.createConvolver(), ir = c.createBuffer(2, c.sampleRate * 2.6, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const i = ir.getChannelData(ch); for (let n = 0; n < i.length; n++) i[n] = (Math.random() * 2 - 1) * (1 - n / i.length) ** 3; }
    hall.buffer = ir; this.echo = c.createGain(); this.echo.gain.value = 0.1; this.echo.connect(hall).connect(this.deep);
    const loop = (frequency: number, q: number, type: BiquadFilterType) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = frequency; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(this.deep); s.start(); return { f, g }; };
    const w = loop(420, 1.4, 'bandpass'); this.wind = w.g;
    const lfo = c.createOscillator(), depth = c.createGain(); lfo.frequency.value = 0.13; depth.gain.value = 190; lfo.connect(depth).connect(w.f.frequency); lfo.start();
    this.machine = loop(95, 5, 'bandpass').g;
    // Under the ice: slow chords.
    this.cave = c.createGain(); this.cave.gain.value = 0; this.cave.connect(this.deep); this.cave.connect(this.echo);
    [55, 82.4, 110, 164.8, 246.9].forEach((f, n) => { const o = c.createOscillator(), g = c.createGain(), slow = c.createOscillator(), a = c.createGain(); o.type = n < 2 ? 'triangle' : 'sine'; o.frequency.value = f; g.gain.value = 0.05 / (1 + n * 0.5); slow.frequency.value = 0.05 + n * 0.023; a.gain.value = g.gain.value * 0.9; slow.connect(a).connect(g.gain); o.connect(g).connect(this.cave); o.start(); slow.start(); });
  }
  pause(on: boolean) { if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()); }
  mute(on: boolean) { this.muted = on; if (this.ctx) this.out.gain.setTargetAtTime(on ? 0 : 0.8, this.ctx.currentTime, 0.05); }

  /** Sets the background to where she is. */
  place(sky: number, machine: number, under: boolean, gust = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.wind.gain.setTargetAtTime(0.03 + sky * 0.2 + gust * 0.6, t, gust ? 0.25 : 0.8); this.cave.gain.setTargetAtTime(1 - sky * 0.65, t, 1.5); this.machine.gain.setTargetAtTime(machine * 0.9, t, 0.6);
    this.echo.gain.setTargetAtTime(sky > 0.6 ? 0.08 : 0.55, t, 0.5); this.deep.frequency.setTargetAtTime(under ? 480 : 18000, t, 0.08);
  }

  private hiss(at: number, seconds: number, type: BiquadFilterType, from: number, to: number, loud: number, q = 1) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at;
    s.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + seconds);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + Math.min(0.02, seconds / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    s.connect(f).connect(g); g.connect(this.deep); g.connect(this.echo); s.start(t, Math.random() * 2); s.stop(t + seconds + 0.05);
  }
  private tone(at: number, seconds: number, from: number, to: number, loud: number, type: OscillatorType = 'sine') {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + seconds);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    o.connect(g); g.connect(this.deep); g.connect(this.echo); o.start(t); o.stop(t + seconds + 0.05);
  }

  play(name: string) {
    if (!this.ctx) return;
    const hiss = this.hiss.bind(this), tone = this.tone.bind(this);
    switch (name) {
      case 'step': hiss(0, 0.09, 'bandpass', 900 + Math.random() * 500, 500, 0.1, 0.8); break;
      case 'metal': hiss(0, 0.05, 'bandpass', 1700, 900, 0.06, 3); tone(0, 0.12, 190 + Math.random() * 30, 150, 0.05, 'triangle'); break;
      case 'jump': hiss(0, 0.2, 'bandpass', 500, 1300, 0.12); break;
      case 'land': hiss(0, 0.22, 'lowpass', 900, 150, 0.35); tone(0, 0.15, 90, 45, 0.25); break;
      case 'grab': hiss(0, 0.12, 'highpass', 1800, 3500, 0.16); tone(0, 0.1, 140, 80, 0.16); break;
      case 'climb': hiss(0.1, 0.45, 'bandpass', 700, 1500, 0.1); break;
      case 'splash': hiss(0, 0.8, 'lowpass', 3500, 300, 0.4); break;
      case 'surface': hiss(0, 0.4, 'bandpass', 700, 2400, 0.16); break;
      case 'roar': this.growl(); break;
      case 'push': hiss(0, 1, 'lowpass', 320, 240, 0.5, 2); hiss(0, 1, 'bandpass', 1500, 1200, 0.05, 4); break;
      case 'plate': tone(0, 0.5, 110, 60, 0.4); [392, 587].forEach((f, n) => tone(0.1 + n * 0.12, 1.4, f, f, 0.12)); break;
      case 'gate': hiss(0, 2.3, 'lowpass', 200, 110, 0.9, 3); tone(2.2, 0.5, 70, 35, 0.6); break;
      case 'lever': [0, 0.14, 0.3].forEach((t) => { hiss(t, 0.06, 'bandpass', 2400, 1200, 0.25, 5); tone(t, 0.12, 320, 220, 0.12, 'square'); }); hiss(0.4, 1.3, 'highpass', 3500, 700, 0.12); break;
      case 'powerdown': tone(0, 2.6, 190, 24, 0.4, 'sawtooth'); [523, 659, 784].forEach((f, n) => tone(2 + n * 0.16, 2, f, f, 0.12)); break;
      case 'crack': for (let n = 0; n < 14; n++) tone(Math.random() * 0.5, 0.25, 1400 + Math.random() * 2600, 900 + Math.random() * 900, 0.08); hiss(0, 0.7, 'highpass', 900, 3000, 0.4); tone(0, 0.5, 80, 35, 0.5); break;
      case 'crumble': for (let n = 0; n < 6; n++) hiss(n * 0.14, 0.12, 'bandpass', 900 + Math.random() * 900, 400, 0.25, 2); break;
      case 'shake': for (let n = 0; n < 5; n++) tone(n * 0.07, 0.09, 1900, 1500, 0.07); break;
      case 'smash': for (let n = 0; n < 7; n++) tone(Math.random() * 0.15, 0.2, 2000 + Math.random() * 2000, 1200, 0.07); hiss(0, 0.3, 'highpass', 1200, 3000, 0.3); break;
      case 'fish': [659, 880, 1175].forEach((f, n) => tone(n * 0.06, 0.35, f, f, 0.12)); break;
      case 'stone': [220, 330, 440, 660].forEach((f, n) => tone(n * 0.22, 2.4, f, f, 0.12)); break;
      case 'heart': [262, 392, 523, 659, 784, 1047].forEach((f, n) => tone(n * 0.13, 2.8, f, f * 1.002, 0.16)); break;
      case 'place': [196, 294, 392, 587].forEach((f, n) => tone(n * 0.09, 3, f, f, 0.18)); tone(0, 1.2, 65, 50, 0.5); break;
      case 'finale': [131, 196, 262, 330, 392, 523, 659, 784].forEach((f, n) => tone(n * 0.28, 6, f, f, 0.15)); hiss(1.5, 5, 'highpass', 5000, 1500, 0.06); break;
      case 'spotted': [0, 0.13].forEach((t) => tone(t, 0.1, 880, 880, 0.16, 'square')); break;
      case 'stun': hiss(0, 0.5, 'bandpass', 3000, 600, 0.22, 6); tone(0, 0.4, 500, 90, 0.12, 'sawtooth'); break;
      case 'death': tone(0, 1, 160, 55, 0.35, 'triangle'); hiss(0, 0.8, 'lowpass', 700, 120, 0.2); break;
    }
  }
  private growl() {
    const c = this.ctx!, t = c.currentTime, g = c.createGain(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), drive = c.createWaveShaper(), mix = c.createGain();
    const curve = new Float32Array(256); for (let n = 0; n < 256; n++) curve[n] = Math.tanh(((n - 128) / 128) * 4); drive.curve = curve;
    f1.type = f2.type = 'bandpass'; f1.Q.value = 2.2; f2.Q.value = 3; f1.frequency.setValueAtTime(260, t); f1.frequency.linearRampToValueAtTime(620, t + 0.3); f1.frequency.linearRampToValueAtTime(250, t + 1.3); f2.frequency.setValueAtTime(900, t); f2.frequency.linearRampToValueAtTime(1500, t + 0.35); f2.frequency.linearRampToValueAtTime(700, t + 1.3);
    for (const [hz, type, loud] of [[74, 'sawtooth', 0.7], [77.5, 'sawtooth', 0.6], [37, 'square', 0.4]] as const) { const o = c.createOscillator(), a = c.createGain(), flutter = c.createOscillator(), by = c.createGain(); o.type = type; o.frequency.setValueAtTime(hz, t); o.frequency.linearRampToValueAtTime(hz * 1.45, t + 0.3); o.frequency.linearRampToValueAtTime(hz * 0.75, t + 1.3); flutter.frequency.value = 27; by.gain.value = loud * 0.5; a.gain.value = loud; flutter.connect(by).connect(a.gain); o.connect(a).connect(mix); o.start(t); o.stop(t + 1.4); flutter.start(t); flutter.stop(t + 1.4); }
    const s = c.createBufferSource(), b = c.createGain(); s.buffer = this.noise; b.gain.value = 0.55; s.connect(b).connect(mix); s.start(t); s.stop(t + 1.4);
    mix.connect(drive); drive.connect(f1).connect(g); drive.connect(f2).connect(g);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.12); g.gain.setValueAtTime(0.9, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);
    g.connect(this.deep); g.connect(this.echo);
  }
}
