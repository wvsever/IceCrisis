/** An engine as a row of short recordings that are made in code: for some turns a minute, with the gas down and with it off. The two that are nearest are played, faster or slower, as games do with recordings of a real car. */
export interface EngineSpec {
  /** Turns a minute of the recordings, from low to high. */ readonly turns: readonly number[];
  /** When each cylinder fires, as a share of the two turns in which all of them do, and how loud. Uneven is what makes an engine rumble. */ readonly cylinders: readonly (readonly [when: number, strong: number])[];
  /** What the exhaust and the body ring with: hertz, how long, how loud. */ readonly rings: readonly (readonly [hz: number, q: number, loud: number])[];
  /** Seconds in which the push of one firing dies away, and up to which note it is heard with the gas down, from the lowest to the highest turns. */ readonly push: number; readonly bright: readonly [number, number];
}
/** A large V8 with a crank that lets the two banks fire unevenly, each into its own pipe: that is its burble. */
export const V8: EngineSpec = {
  turns: [700, 1050, 1500, 2100, 2900, 3900, 5200],
  // Firing order 1-8-4-3-6-5-7-2: left, right, right, left, right, left, left, right. The right pipe is longer and heard less.
  cylinders: ([1, 0, 0, 1, 0, 1, 1, 0] as const).map((left, n) => [n / 8 + (left ? 0 : 0.022) + [0, 0.002, -0.003, 0.001, 0.002, -0.002, 0.003, -0.001][n]!, (left ? 1 : 0.45) * [1, 0.94, 1.03, 0.9, 1, 0.96, 0.88, 1.05][n]!] as const),
  rings: [[58, 1.2, 1.3], [105, 1.4, 1.2], [210, 1.2, 0.5], [390, 2.2, 1.1], [640, 2.4, 1.1], [1150, 2.2, 0.8], [2100, 1.8, 0.4]], push: 0.0015, bright: [1900, 4200],
};

function numbers(seed: number) { let r = seed; return () => (r = (r * 16807) % 2147483647) / 2147483647; }
/** A piece that can be repeated without a seam, about two seconds long, at most 1 loud. Pure. */
export function recording(spec: EngineSpec, rpm: number, gas: boolean, rate: number): Float32Array<ArrayBuffer> {
  const cycle = (120 / rpm) * rate, cycles = Math.max(8, Math.round((2 * rate) / cycle)), long = Math.round(cycle * cycles), raw = new Float32Array(long), chance = numbers(Math.round(rpm) * 2 + (gas ? 1 : 0) + 11), high = rpm / spec.turns.at(-1)!;
  // Each firing pushes gas into the pipe: up at once, away within milliseconds, with a hiss in it. No two are alike.
  const falls = rate * spec.push * (gas ? 1 : 1.5) * (1.2 - 0.5 * high), up = rate * (gas ? 0.0003 : 0.0008), rough = gas ? 0.5 : 0.3;
  for (let n = 0; n < cycles; n++) for (const [when, strong] of spec.cylinders) {
    const loud = strong * (1 + (chance() - 0.5) * (gas ? 0.3 : 0.7)), at = Math.floor((n + when + (chance() - 0.5) * (gas ? 0.005 : 0.012)) * cycle);
    for (let k = 0; k < falls * 6; k++) { const m = (((at + k) % long) + long) % long; raw[m] = raw[m]! + loud * (1 - Math.exp(-k / up)) * Math.exp(-k / falls) * (1 + rough * (chance() - 0.5)); }
  }
  for (let n = 0; n < long; n++) raw[n] = raw[n]! + (chance() - 0.5) * (gas ? 0.08 : 0.04) * (0.3 + high);
  let mean = 0; for (const v of raw) mean += v / long;
  // Twice round, and only the second time is kept: what still rings at the end goes on at the start.
  const [low, top] = spec.bright, out = new Float32Array(long), dull = 1 - Math.exp((-2 * Math.PI * (low + (top - low) * high) * (gas ? 1 : 0.45)) / rate);
  const rings = spec.rings.map(([hz, q, loud]) => { const w = (2 * Math.PI * hz) / rate, a = Math.sin(w) / (2 * q); return { b: (a / (1 + a)) * loud, c: (2 * Math.cos(w)) / (1 + a), d: (1 - a) / (1 + a), x1: 0, x2: 0, y1: 0, y2: 0 }; }); let one = 0, two = 0;
  for (let turn = 0; turn < 2; turn++) for (let n = 0; n < long; n++) {
    const x = raw[n]! - mean; let sum = x * 0.15; for (const r of rings) { const y = r.b * (x - r.x2) + r.c * r.y1 - r.d * r.y2; r.x2 = r.x1; r.x1 = x; r.y2 = r.y1; r.y1 = y; sum += y; }
    one += (Math.tanh(sum * (gas ? 2.6 : 1.3)) - one) * dull; two += (one - two) * dull; if (turn) out[n] = two;
  }
  // All equally loud, as far as the average goes.
  let power = 0; for (const v of out) power += (v * v) / long; const level = 0.2 / Math.sqrt(power); for (let n = 0; n < long; n++) out[n] = Math.max(-1, Math.min(1, out[n]! * level)); return out;
}
/** How loud each recording is at these turns: the two nearest share it. */
export function shares(turns: readonly number[], rpm: number): number[] {
  const at = Math.max(turns[0]!, Math.min(turns.at(-1)!, rpm)); let n = 1; while (n < turns.length - 1 && at > turns[n]!) n++;
  const k = (at - turns[n - 1]!) / (turns[n]! - turns[n - 1]!); return turns.map((_, m) => (m === n - 1 ? (1 - k) ** 0.7 : m === n ? k ** 0.7 : 0));
}
/** Plays them. All start at the same moment and keep step, so that two of them together are one engine. */
export class EngineVoice {
  private readonly parts: { play: AudioBufferSourceNode; loud: GainNode; n: number; gas: boolean }[] = []; private readonly spec: EngineSpec;
  constructor(c: BaseAudioContext, into: AudioNode, spec: EngineSpec) {
    this.spec = spec; const begin = c.currentTime + 0.02;
    for (const gas of [true, false]) spec.turns.forEach((rpm, n) => { const made = recording(spec, rpm, gas, c.sampleRate), b = c.createBuffer(1, made.length, c.sampleRate), play = c.createBufferSource(), loud = c.createGain(); b.copyToChannel(made, 0); play.buffer = b; play.loop = true; loud.gain.value = 0; play.connect(loud).connect(into); play.start(begin); this.parts.push({ play, loud, n, gas }); });
  }
  /** `load`: how hard it works, 0 to 1. `t`: now, in seconds of the sound. */
  set(rpm: number, load: number, t: number) { const { turns } = this.spec, share = shares(turns, rpm); for (const { play, loud, n, gas } of this.parts) { play.playbackRate.setTargetAtTime(Math.max(turns[0]! * 0.8, rpm) / turns[n]!, t, 0.03); loud.gain.setTargetAtTime(share[n]! * Math.sqrt(gas ? load : 1 - load), t, 0.04); } }
}
