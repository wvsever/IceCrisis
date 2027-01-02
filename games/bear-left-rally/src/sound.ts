import { Synth } from '../../../arctic-engine/audio/synth.ts';
import { RALLY_CAR, speedOf, type Car } from '../../../arctic-engine/sim/car.ts';
import { recording, shares, TURNS } from './engine-sound.ts';
import type { Kind } from './sim/solid.ts';
/** The engine, the tyres on snow and ice, the wind, and the signals of the clock. All of it is made in code. */
export class RallySound extends Synth {
  private engine: { play: AudioBufferSourceNode; loud: GainNode; n: number; gas: boolean }[] = []; private voice!: GainNode; private tone2!: BiquadFilterNode; private snow!: ReturnType<Synth['steady']>; private skid!: ReturnType<Synth['steady']>; private air!: ReturnType<Synth['steady']>; private howl!: ReturnType<Synth['steady']>; private echo!: GainNode; private gear = 1; private load = 0; private was = 0; private pops = 0;
  /** Gravel: grinding under the tyres, a rattle where it lies loose, and when the next stone strikes the floor. */ private grind!: ReturnType<Synth['steady']>; private rattle!: ReturnType<Synth['steady']>; private next = 0;
  constructor() { super({ level: 0.7, full: 0.8 }); }
  /** An iPhone calls it interrupted after a call or a locked screen, and that has to be ended as well. */
  override start() { super.start(); if ((this.ctx?.state as string) === 'interrupted') void this.ctx?.resume(); }
  protected override build(c: AudioContext) {
    this.voice = c.createGain(); this.voice.gain.value = 0; this.tone2 = c.createBiquadFilter(); this.tone2.type = 'lowpass'; this.tone2.Q.value = 0.5;
    // All start at the same moment and keep step, so that two of them together are one engine.
    const begin = c.currentTime + 0.02; for (const gas of [true, false]) TURNS.forEach((rpm, n) => { const made = recording(rpm, gas, c.sampleRate), b = c.createBuffer(1, made.length, c.sampleRate), play = c.createBufferSource(), loud = c.createGain(); b.copyToChannel(made, 0); play.buffer = b; play.loop = true; play.playbackRate.value = RALLY_CAR.idle / rpm; loud.gain.value = 0; play.connect(loud).connect(this.tone2); play.start(begin); this.engine.push({ play, loud, n, gas }); });
    this.tone2.connect(this.voice).connect(this.out);
    // Rock all around throws the engine back, again and again and duller each time.
    this.echo = c.createGain(); this.echo.gain.value = 0; this.voice.connect(this.echo);
    for (const [late, again] of [[0.071, 0.52], [0.113, 0.46]] as const) { const d = c.createDelay(0.3), dull = c.createBiquadFilter(), back = c.createGain(); d.delayTime.value = late; dull.type = 'lowpass'; dull.frequency.value = 1300; back.gain.value = again; this.echo.connect(d).connect(dull).connect(back).connect(d); dull.connect(this.out); }
    this.snow = this.steady('bandpass', 900, 0.5, 0); this.skid = this.steady('bandpass', 2600, 1.2, 0); this.air = this.steady('lowpass', 420, 0.4, 0); this.howl = this.steady('bandpass', 420, 7, 0); this.grind = this.steady('bandpass', 1500, 0.7, 0); this.rattle = this.steady('highpass', 3200, 0.6, 0);
  }
  /** `roofed`: how far the car is in a tunnel, 0 to 1. `wind`: how hard a side wind blows, 0 to 1. `loose`: how loose the gravel under the car is, 0 to 1, or -1 where there is none. */
  update(car: Car, gas: number, on: boolean, ice: number, roofed = 0, wind = 0, loose = -1) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, speed = speedOf(car), rev = car.rpm / RALLY_CAR.redline, set = (p: AudioParam, v: number, quick = 0.04) => p.setTargetAtTime(v, t, quick), slip = Math.max(...car.wheels.map((w) => (w.load ? Math.abs(w.across) : 0))), ground = car.wheels.some((w) => w.load) ? 1 : 0;
    // No gas reaches the engine while the next gear goes in, and at the highest turns it is cut again and again.
    const pulls = car.shift ? 0 : gas; this.load += ((car.rpm > RALLY_CAR.redline + 150 && (t * 15) % 1 < 0.4 ? 0 : pulls) - this.load) * 0.35; const share = shares(car.rpm);
    for (const { play, loud, n, gas: with_ } of this.engine) { set(play.playbackRate, Math.max(600, car.rpm) / TURNS[n]!, 0.025); set(loud.gain, share[n]! * Math.sqrt(with_ ? this.load : 1 - this.load), 0.03); }
    set(this.tone2.frequency, 1800 + rev * 4200 + 3000 * this.load, 0.05); set(this.voice.gain, on ? 0.3 + rev * 0.3 + this.load * 0.25 : 0, 0.05);
    // Off the gas at high turns, what is left burns in the pipe: a few dull cracks, and the turbo lets go of its air.
    if (on && rev > 0.55 && this.was > 0.5 && pulls < 0.2) { this.hiss(0, 0.22, 'bandpass', 3400, 1500, 0.1); this.pops = car.shift ? 1 : 3; } this.was = pulls;
    if (on && this.pops && pulls < 0.2 && Math.random() < 0.12) { this.pops--; this.hiss(0, 0.06, 'lowpass', 1500, 260, 0.45); this.tone(0, 0.05, 150, 70, 0.3); } if (pulls > 0.5 && !car.shift) this.pops = 0;
    set(this.echo.gain, on ? roofed * 0.75 : 0, 0.15);
    set(this.snow.gain.gain, on ? ground * Math.min(0.32, speed * 0.009) * (1 - 0.6 * ice) : 0); set(this.snow.filter.frequency, 500 + speed * 28); set(this.skid.gain.gain, on ? ground * Math.min(0.2, slip * 0.03) * (0.4 + ice) : 0); set(this.air.gain.gain, 0.03 + Math.min(0.25, speed * speed * 0.00015) + 0.22 * wind * wind, 0.12); set(this.air.filter.frequency, 420 + 380 * wind, 0.2);
    // Gravel grinds under the tyres, brighter where it lies loose and when they slide, and single stones strike the floor of the car.
    const on2 = on && loose >= 0 ? ground : 0, spin = Math.max(...car.wheels.map((w) => (w.load ? w.slip : 0)));
    set(this.grind.gain.gain, on2 * Math.min(0.34, speed * 0.011) * (0.5 + 0.5 * loose) + on2 * Math.min(0.16, slip * 0.03)); set(this.grind.filter.frequency, 900 + speed * 26 + loose * 500); set(this.rattle.gain.gain, on2 * Math.min(0.12, speed * 0.0036) * loose + on2 * Math.min(0.1, slip * 0.02));
    if (on2 && speed > 4 && t > this.next) { const hard = Math.min(1, speed / 35); this.next = t + (0.04 + Math.random() * 0.5) / (0.3 + 2.2 * hard * (0.35 + loose) + Math.min(1.5, spin * 0.3)); this.tone(0, 0.03 + Math.random() * 0.03, 700 + Math.random() * 1500, 300 + Math.random() * 300, (0.03 + 0.1 * Math.random() ** 2) * (0.4 + hard), 'triangle'); this.hiss(0, 0.03, 'bandpass', 2600 + Math.random() * 1800, 1500, (0.05 + 0.1 * Math.random()) * hard); }
    // The gust howls around the car, higher the harder it blows.
    set(this.howl.gain.gain, 0.34 * Math.max(0, wind - 0.25) ** 1.5, 0.15); set(this.howl.filter.frequency, 330 + 420 * wind, 0.25);
    if (car.gear !== this.gear) { if (on && car.gear > this.gear) this.hiss(0, 0.05, 'lowpass', 700, 200, 0.3); this.gear = car.gear; } if (on && car.hit > 2) { this.hiss(0, 0.25, 'lowpass', 500, 90, Math.min(0.9, car.hit * 0.12)); this.tone(0, 0.16, 95, 42, 0.5); }
  }
  /** Something was hit: a stick, a board, or something that does not give way. */
  blow(kind: Kind, hard: number) { if (!this.ctx) return; if (!['pole', 'arrow', 'cloth'].includes(kind)) { const loud = Math.min(1, 0.15 + hard * 0.09); this.hiss(0, 0.3, 'lowpass', 900, 120, loud); this.tone(0, 0.22, 130, 38, loud * 0.8); if (hard > 3) this.hiss(0.03, 0.5, 'highpass', 2400, 1200, loud * 0.4); } else { this.hiss(0, 0.07, 'bandpass', 1500, 700, 0.5); this.tone(0, 0.07, kind === 'pole' ? 420 : 240, 150, 0.35, 'triangle'); } }
  /** The car falls into the sea. */
  plunge() { if (!this.ctx) return; this.hiss(0, 1.1, 'lowpass', 1500, 160, 0.8); this.hiss(0.12, 1.6, 'bandpass', 2400, 500, 0.3); this.tone(0, 0.35, 85, 30, 0.7); }
  /** Three short ones and a long one. */ count(go: boolean) { if (this.ctx) this.tone(0, go ? 0.7 : 0.16, go ? 1180 : 590, go ? 1180 : 590, 0.25, 'triangle'); }
  split(good: boolean) { if (!this.ctx) return; this.tone(0, 0.14, 700, 700, 0.2, 'triangle'); this.tone(0.14, 0.24, good ? 1050 : 480, good ? 1050 : 480, 0.2, 'triangle'); }
}
