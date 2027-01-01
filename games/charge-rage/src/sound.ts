/** A large engine, tyres on snow, the crack of what breaks, and the signals of the run. All of it is made in code. */
import { Synth } from '../../../arctic-engine/audio/synth.ts';
import { PICKUP, speedOf, type Car } from '../../../arctic-engine/sim/car.ts';
import type { Kind } from './sim/yard.ts';
export class YardSound extends Synth {
  private engine: { o: OscillatorNode; times: number }[] = []; private voice!: GainNode; private low!: BiquadFilterNode; private snow!: ReturnType<Synth['steady']>; private skid!: ReturnType<Synth['steady']>; private gear = 1;
  constructor() { super({ level: 0.7, full: 0.8 }); }
  protected override build(c: AudioContext) {
    this.voice = c.createGain(); this.voice.gain.value = 0; this.low = c.createBiquadFilter(); this.low.type = 'lowpass'; this.low.Q.value = 1.1;
    const curve = new Float32Array(257); for (let n = 0; n < 257; n++) curve[n] = Math.tanh(((n - 128) / 128) * 3); const hard = c.createWaveShaper(); hard.curve = curve;
    // Eight cylinders, of which the two banks do not quite agree: that is what makes it throb.
    for (const [times, loud, type] of [[4, 0.34, 'sawtooth'], [2, 0.5, 'sawtooth'], [0.5, 0.4, 'triangle'], [1.5, 0.3, 'square'], [1.01, 0.3, 'sawtooth']] as const) { const o = c.createOscillator(), g = c.createGain(); o.type = type; g.gain.value = loud; o.connect(g).connect(hard); o.start(); this.engine.push({ o, times }); }
    hard.connect(this.low).connect(this.voice).connect(this.out); this.snow = this.steady('bandpass', 700, 0.5, 0); this.skid = this.steady('bandpass', 1900, 0.9, 0);
  }
  update(car: Car, gas: number, on: boolean) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, rev = car.rpm / PICKUP.redline, set = (p: AudioParam, v: number, quick = 0.04) => p.setTargetAtTime(v, t, quick), slip = Math.max(...car.wheels.map((w) => (w.load ? Math.abs(w.across) : 0))), speed = speedOf(car), down = car.wheels.some((w) => w.load) ? 1 : 0;
    for (const { o, times } of this.engine) set(o.frequency, (car.rpm / 60) * times, 0.03); set(this.low.frequency, 220 + rev * 1500 * (0.35 + 0.65 * gas), 0.06); set(this.voice.gain, on ? 0.1 + rev * 0.1 + gas * 0.08 : 0, 0.06);
    set(this.snow.gain.gain, on ? down * Math.min(0.3, speed * 0.02) : 0); set(this.snow.filter.frequency, 420 + speed * 40); set(this.skid.gain.gain, on ? down * Math.min(0.22, slip * 0.045) : 0);
    if (car.gear !== this.gear) { if (on && car.gear > this.gear) this.hiss(0, 0.12, 'bandpass', 700, 200, 0.3); this.gear = car.gear; }
  }
  blow(kind: Kind, hard: number) {
    if (!this.ctx) return; if (kind !== 'charger') { const loud = Math.min(1, 0.15 + hard * 0.09); this.hiss(0, 0.3, 'lowpass', 900, 120, loud); this.tone(0, 0.22, 130, 38, loud * 0.8); return; }
    this.hiss(0, 0.16, 'highpass', 2600, 900, 0.7); this.tone(0, 0.2, 210, 60, 0.7, 'square'); this.tone(0.06, 0.5, 1400, 90, 0.18, 'sawtooth'); this.hiss(0.1, 0.45, 'bandpass', 3800, 1400, 0.3);
  }
  /** Three short ones and a long one. */ count(go: boolean) { if (this.ctx) this.tone(0, go ? 0.7 : 0.16, go ? 1180 : 590, go ? 1180 : 590, 0.25, 'triangle'); }
  /** Higher with each turn. */ turned(n: number) { if (!this.ctx) return; const f = 520 * 2 ** (Math.min(12, n - 1) / 12); this.tone(0, 0.12, f, f, 0.22, 'triangle'); this.tone(0.1, 0.2, f * 1.5, f * 1.5, 0.2, 'triangle'); }
  all() { if (this.ctx) [1, 1.25, 1.5, 2].forEach((k, n) => this.tone(n * 0.12, 0.3, 520 * k, 520 * k, 0.25, 'triangle')); }
}
