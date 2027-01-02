/** A large engine, tyres on snow, the crack of what breaks, and the signals of the run. All of it is made in code. */
import { EngineVoice, V8 } from '../../../arctic-engine/audio/engine.ts';
import { Synth } from '../../../arctic-engine/audio/synth.ts';
import { speedOf, type Car } from '../../../arctic-engine/sim/car.ts';
import { Revs, REVS } from './revs.ts';
import type { Kind } from './sim/yard.ts';
export class YardSound extends Synth {
  private engine!: EngineVoice; private readonly revs = new Revs(); private was = 0; private pulled = 0; private pops = 0; private voice!: GainNode; private low!: BiquadFilterNode; private snow!: ReturnType<Synth['steady']>; private skid!: ReturnType<Synth['steady']>; private gear = 1;
  constructor() { super({ level: 0.7, full: 0.8 }); }
  protected override build(c: AudioContext) {
    this.voice = c.createGain(); this.voice.gain.value = 0; this.low = c.createBiquadFilter(); this.low.type = 'lowpass'; this.low.Q.value = 0.5; this.engine = new EngineVoice(c, this.low, V8);
    this.low.connect(this.voice).connect(this.out); this.snow = this.steady('bandpass', 700, 0.5, 0); this.skid = this.steady('bandpass', 1900, 0.9, 0);
  }
  update(car: Car, gas: number, on: boolean) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, { revs } = this; revs.step(car, on ? gas : 0, Math.min(0.1, t - this.was)); this.was = t; const high = revs.rpm / REVS.most, set = (p: AudioParam, v: number, quick = 0.04) => p.setTargetAtTime(v, t, quick), slip = Math.max(...car.wheels.map((w) => (w.load ? Math.abs(w.across) : 0))), speed = speedOf(car), down = car.wheels.some((w) => w.load) ? 1 : 0;
    this.engine.set(revs.rpm, revs.load, t); set(this.low.frequency, 900 + 1500 * high + 1600 * revs.load, 0.06); set(this.voice.gain, on ? 0.34 + high * 0.16 + revs.load * 0.16 : 0, 0.06);
    // Off the gas, what is left burns in the pipes: a few dull cracks.
    if (on && high > 0.5 && this.pulled > 0.5 && gas < 0.2) this.pops = 4; this.pulled = gas; if (gas > 0.5) this.pops = 0; if (on && this.pops && Math.random() < 0.13) { this.pops--; this.hiss(0, 0.07, 'lowpass', 1100, 180, 0.4); this.tone(0, 0.06, 120, 55, 0.3); }
    set(this.snow.gain.gain, on ? down * Math.min(0.2, speed * 0.016) : 0); set(this.snow.filter.frequency, 420 + speed * 40); set(this.skid.gain.gain, on ? down * Math.min(0.14, slip * 0.026) : 0);
    if (car.gear !== this.gear) { if (on && car.gear > this.gear) this.hiss(0, 0.12, 'bandpass', 700, 200, 0.3); this.gear = car.gear; }
  }
  blow(kind: Kind, hard: number) {
    if (!this.ctx) return; if (kind !== 'charger') { const loud = Math.min(1, 0.15 + hard * 0.09); this.hiss(0, 0.3, 'lowpass', 900, 120, loud); this.tone(0, 0.22, 130, 38, loud * 0.8); return; }
    this.hiss(0, 0.16, 'highpass', 2600, 900, 0.7); this.tone(0, 0.2, 210, 60, 0.7, 'square'); this.tone(0.06, 0.5, 1400, 90, 0.18, 'sawtooth'); this.hiss(0.1, 0.45, 'bandpass', 3800, 1400, 0.3);
  }
  /** Three short ones and a long one. */ count(go: boolean) { if (this.ctx) this.tone(0, go ? 0.7 : 0.16, go ? 1180 : 590, go ? 1180 : 590, 0.25, 'triangle'); }
  /** Higher with each turn. */ turned(n: number) { if (!this.ctx) return; const f = 520 * 2 ** (Math.min(12, n - 1) / 12); this.tone(0, 0.12, f, f, 0.22, 'triangle'); this.tone(0.1, 0.2, f * 1.5, f * 1.5, 0.2, 'triangle'); }
  /** The multiplier goes up. */ chain(n: number) { if (this.ctx) [0, 1, 2].forEach((k) => this.tone(0.2 + k * 0.06, 0.16, 440 * 2 ** ((n * 2 + k * 4) / 12), 440 * 2 ** ((n * 2 + k * 4) / 12), 0.14, 'triangle')); }
  all() { if (this.ctx) [1, 1.25, 1.5, 2].forEach((k, n) => this.tone(n * 0.12, 0.3, 520 * k, 520 * k, 0.25, 'triangle')); }
}
