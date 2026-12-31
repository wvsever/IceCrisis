/** What sounds of a snow scooter all the time, until its loudness is 0. */
interface Sled { slow: AudioBufferSourceNode; fast: AudioBufferSourceNode; slowly: GainNode; fastly: GainNode; growl: BiquadFilterNode; bark: BiquadFilterNode; engine: GainNode; lugs: OscillatorNode; whir: GainNode; hiss: GainNode; hissing: BiquadFilterNode; scrape: GainNode; scraping: BiquadFilterNode }
/** Turns a minute of the engine in its two loops. */
const SLOW = 1800, FAST = 6600;

/** All sound is made in code; there are no recordings. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode; private noise!: AudioBuffer;
  private motor!: { a: OscillatorNode; b: OscillatorNode; filter: BiquadFilterNode; gain: GainNode }; private rush!: { filter: BiquadFilterNode; gain: GainNode };
  private sled: Sled | null = null; private turns = 0;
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
    if (!this.ctx) return;
    if (ice !== null) return this.ride(on, gas, speed, flying, drift, ice);
    if (this.sled) this.hush(this.sled);
    const t = this.ctx.currentTime, hz = 42 + speed * 3.1 + (gas ? (flying ? 34 : 10) : 0);
    this.motor.a.frequency.setTargetAtTime(hz, t, 0.09); this.motor.b.frequency.setTargetAtTime(hz * 0.503, t, 0.09); this.motor.filter.frequency.setTargetAtTime(260 + speed * 34 + (gas ? 260 : 0), t, 0.1);
    this.motor.gain.gain.setTargetAtTime(on ? (gas ? 0.13 : 0.07) : 0, t, 0.12); this.rush.gain.gain.setTargetAtTime(on ? (flying ? 0.03 : Math.min(0.2, speed * 0.007) + (drift ? 0.16 : 0)) : 0.015, t, 0.2); this.rush.filter.frequency.setTargetAtTime(450 + speed * 34 + (drift ? 500 : 0), t, 0.2);
  }
  /** One loop of a two-stroke engine with two cylinders: two bangs in each turn, and no two bangs are alike. Unevenly at idle, as such an engine misses now and then. */
  private bangs(rpm: number, uneven: number) {
    const c = this.ctx!, turn = Math.round((c.sampleRate * 60) / rpm), TURNS = 48, size = turn * TURNS, buffer = c.createBuffer(1, size, c.sampleRate), d = buffer.getChannelData(0), k = 1 / c.sampleRate;
    for (let n = 0; n < TURNS * 2; n++) {
      const from = Math.round((n + (Math.random() - 0.5) * uneven * 0.12 + (n % 2) * 0.07) * turn / 2), loud = (1 - uneven * Math.random() ** 2 * 0.85) * (n % 2 ? 0.66 : 1), long = turn * 2.5, own = 1 + (Math.random() - 0.5) * 0.05 * (1 + uneven);
      // The push of the gas, the pipe that rings after it, and a little rush.
      let rush = 0; for (let i = 0; i < long; i++) { const t = i * k, x = i / turn; rush += (Math.random() * 2 - 1 - rush) * 0.25; d[(((from + i) % size) + size) % size]! += loud * (Math.sin(Math.min(1, x * 3.2) * Math.PI) * Math.exp(-x * 2.2) * 0.75 + Math.sin(t * 2 * Math.PI * 235 * own) * Math.exp(-t * 95) * 0.36 + Math.sin(t * 2 * Math.PI * 610 * own) * Math.exp(-t * 150) * 0.42 + rush * Math.exp(-x * 5) * 0.55); }
    }
    let mean = 0, sum = 0; for (const v of d) mean += v / size; for (let i = 0; i < size; i++) { d[i]! -= mean; sum += d[i]! ** 2; } const even = 0.25 / Math.sqrt(sum / size); for (let i = 0; i < size; i++) d[i]! *= even; return buffer;
  }
  /** Built when someone first sits on a scooter. */
  private mount(): Sled {
    const c = this.ctx!, gain = (to: AudioNode, v = 0) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; }, filter = (type: BiquadFilterType, hz: number, q: number, to: AudioNode, db = 0) => { const f = c.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; f.gain.value = db; f.connect(to); return f; };
    const loop = (b: AudioBuffer, to: AudioNode) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(to); s.start(0, Math.random()); return s; };
    const engine = gain(this.out), growl = filter('lowpass', 900, 0.4, engine), bark = filter('peaking', 520, 0.9, growl), body = filter('highpass', 55, 0.6, bark), slowly = gain(body, 1), fastly = gain(body);
    const whir = gain(this.out), whirring = filter('bandpass', 420, 0.8, whir), lugs = c.createOscillator(); lugs.type = 'triangle'; lugs.connect(gain(whirring, 0.5)); lugs.start(); loop(this.noise, gain(whirring, 0.55));
    const hiss = gain(this.out), hissing = filter('bandpass', 2600, 0.45, hiss), scrape = gain(this.out), scraping = filter('bandpass', 1500, 1.1, scrape); loop(this.noise, hissing); loop(this.noise, filter('peaking', 3100, 3, scraping, 7));
    return { slow: loop(this.bangs(SLOW, 1), slowly), fast: loop(this.bangs(FAST, 0.35), fastly), slowly, fastly, growl, bark, engine, lugs, whir, hiss, hissing, scrape, scraping };
  }
  private hush(s: Sled) { const t = this.ctx!.currentTime; for (const g of [s.engine, s.whir, s.hiss, s.scrape]) g.gain.setTargetAtTime(0, t, 0.08); this.turns = 0; }
  /** A snow scooter: the engine, the track and the skis. */
  private ride(on: boolean, gas: number, speed: number, flying: boolean, drift: boolean, ice: number) {
    const s = this.sled ??= this.mount(), t = this.ctx!.currentTime, to = (p: AudioParam, v: number, slow = 0.1) => { p.setTargetAtTime(v, t, slow); };
    to(this.motor.gain.gain, 0); to(this.rush.filter.frequency, 380 + speed * 16, 0.2); to(this.rush.gain.gain, on ? Math.min(0.075, 0.008 + speed * 0.0022) : 0.015, 0.2);
    if (!on) return this.hush(s);
    // The clutch lets the engine come up at once and the belt does the rest, so the turns say more about the gas than about the speed. In the air nothing holds the track.
    const fast = Math.min(1, speed / 36), power = gas > 0; let turns = power ? (flying ? 8500 : 5900 + fast * 1700 + (drift ? 350 : 0) + ice * 250) : 1500 + (flying ? 900 : fast * 2300); const up = turns > this.turns, wait = up ? (flying ? 0.07 : 0.14) : 0.26;
    // It never holds quite the same note.
    this.turns = turns; turns *= 1 + 0.012 * Math.sin(t * 2.3) + 0.008 * Math.sin(t * 5.9); const high = Math.max(0, Math.min(1, (turns - 2700) / 2400));
    to(s.slow.playbackRate, turns / SLOW, wait); to(s.fast.playbackRate, turns / FAST, wait); to(s.slowly.gain, Math.cos((high * Math.PI) / 2), wait); to(s.fastly.gain, Math.sin((high * Math.PI) / 2), wait);
    // Under load it growls, and running free it sounds thin.
    const load = power && !flying ? 1 : 0; to(s.growl.frequency, 620 + high * 700 + load * 750 + fast * 250, 0.12); to(s.bark.frequency, load ? 480 : 820, 0.12); to(s.bark.gain, load ? 5 : 1.5, 0.12); to(s.engine.gain, load ? 0.26 : power ? 0.19 : 0.17 + high * 0.02, 0.1);
    const held = flying ? 0 : 1; to(s.lugs.frequency, 30 + speed * 9.5 + (flying && power ? 90 : 0), 0.12); to(s.whir.gain, Math.min(0.17, speed * 0.0058) * (flying ? 0.6 : 1), 0.12);
    to(s.hissing.frequency, 1900 + speed * 45 + (drift ? 300 : 0), 0.15); to(s.hiss.gain, held * (1 - ice * 0.8) * (Math.min(0.1, speed * 0.0034) + (drift ? 0.12 : 0)), 0.09); to(s.scraping.frequency, 1050 + speed * 22 + (drift ? 350 : 0), 0.12); to(s.scrape.gain, held * ice * (Math.min(0.09, speed * 0.003) + (drift ? 0.13 : 0)), 0.07);
  }
  /** Snow that is pressed together, and springs and skis that knock. */
  private land(power: number) {
    const c = this.ctx!, hard = Math.min(1, 0.3 + power * 0.25), noise = (at: number, seconds: number, type: BiquadFilterType, from: number, to: number, loud: number) => {
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at; s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + seconds);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + seconds + 0.05);
    };
    this.tone(0, 0.32, 82, 34, 0.5 * hard); noise(0, 0.42, 'lowpass', 520, 90, 0.75 * hard); noise(0.015, 0.3, 'bandpass', 1900, 700, 0.3 * hard);
    [[0.045, 287, 0.07], [0.05, 763, 0.035], [0.055, 1241, 0.016], [0.15, 311, 0.03]].forEach(([at, hz, loud]) => this.tone(at!, 0.13, hz!, hz! * 0.96, loud! * hard, 'triangle'));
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
    else if (name === 'thud') this.land(power);
    else if (name === 'splash') { this.far('splash', Math.min(1, power * 0.45)); this.tone(0, 0.25, 90, 40, 0.35 * Math.min(1, power)); }
    else {
      const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime, loud = Math.min(0.6, power * 0.05);
      s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(1500, t); f.frequency.exponentialRampToValueAtTime(140, t + 0.3); g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + 0.4);
      this.tone(0, 0.2, 110, 48, loud);
    }
  }
}
