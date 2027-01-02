/** The engine of the car as a row of short recordings that are made in code: for some turns a minute, with the gas down and with it off. The game plays the two that are nearest, faster or slower, as games do with recordings of a real car. Pure: samples in, samples out. */
/** Turns a minute of the recordings. */
export const TURNS = [1100, 1700, 2500, 3500, 4700, 6000, 7200] as const;
/** Four cylinders fire once each in two turns. They are never quite alike, nor quite evenly spaced: that is the rumble under the note. */
const CYLINDERS = [[0, 1], [0.243, 0.8], [0.506, 0.93], [0.744, 0.7]] as const;
/** What the exhaust and the body ring with: hertz, how long it rings, how loud. */
const RINGS = [[95, 1.6, 0.5], [190, 1.8, 0.55], [420, 2.4, 1.1], [820, 2.6, 1.2], [1500, 2.4, 1], [2800, 2, 0.6]] as const;

function numbers(seed: number) { let r = seed; return () => (r = (r * 16807) % 2147483647) / 2147483647; }
/** A piece that can be repeated without a seam, about a second long, at most 1 loud. */
export function recording(rpm: number, gas: boolean, rate: number): Float32Array<ArrayBuffer> {
  const cycle = (120 / rpm) * rate, cycles = Math.max(8, Math.round(rate / cycle)), long = Math.round(cycle * cycles), raw = new Float32Array(long), chance = numbers(Math.round(rpm) * 2 + (gas ? 1 : 0) + 11), high = rpm / 7200;
  // Each firing lets a push of gas into the pipe: up at once, away within a few milliseconds, with the hiss of the gas in it.
  for (let n = 0; n < cycles; n++) for (const [when, strong] of CYLINDERS) {
    const loud = strong * (1 + (chance() - 0.5) * (gas ? 0.22 : 0.7)), at = (n + when + (chance() - 0.5) * (gas ? 0.006 : 0.016)) * cycle, falls = rate * (gas ? 0.0011 : 0.0019) * (1.25 - 0.5 * high), up = rate * (gas ? 0.00016 : 0.0005), rough = gas ? 0.35 : 0.22;
    for (let k = 0; k < falls * 7; k++) raw[(((Math.floor(at) + k) % long) + long) % long]! += loud * (1 - Math.exp(-k / up)) * Math.exp(-k / falls) * (1 + rough * 2 * (chance() - 0.5));
  }
  // The valves and the air that is drawn in.
  for (let n = 0; n < long; n++) raw[n]! += (chance() - 0.5) * (gas ? 0.1 : 0.05) * (0.3 + high);
  let mean = 0; for (const v of raw) mean += v / long;
  // Twice round, and only the second time is kept: then what still rings at the end goes on at the start.
  const out = new Float32Array(long), dull = 1 - Math.exp((-2 * Math.PI * (gas ? 1500 + 3200 * high : 700 + 900 * high)) / rate), rings = RINGS.map(([hz, q, loud]) => { const w = (2 * Math.PI * hz) / rate, a = Math.sin(w) / (2 * q); return { b: (a / (1 + a)) * loud, c: (2 * Math.cos(w)) / (1 + a), d: (1 - a) / (1 + a), x1: 0, x2: 0, y1: 0, y2: 0 }; });
  let low = 0;
  for (let turn = 0; turn < 2; turn++) for (let n = 0; n < long; n++) {
    const x = raw[n]! - mean; let sum = x * 0.1; for (const r of rings) { const y = r.b * (x - r.x2) + r.c * r.y1 - r.d * r.y2; r.x2 = r.x1; r.x1 = x; r.y2 = r.y1; r.y1 = y; sum += y; }
    low += (Math.tanh(sum * (gas ? 3 : 1.8)) - low) * dull; if (turn) out[n] = low;
  }
  // All equally loud to the ear, as far as the average goes.
  let power = 0; for (const v of out) power += (v * v) / long; const level = 0.2 / Math.sqrt(power); for (let n = 0; n < long; n++) out[n] = Math.max(-1, Math.min(1, out[n]! * level)); return out;
}
/** How loud each recording is at these turns: the two nearest share it. */
export function shares(rpm: number): number[] {
  const at = Math.max(TURNS[0], Math.min(TURNS[TURNS.length - 1]!, rpm)); let n = 1; while (n < TURNS.length - 1 && at > TURNS[n]!) n++;
  const k = (at - TURNS[n - 1]!) / (TURNS[n]! - TURNS[n - 1]!); return TURNS.map((_, m) => (m === n - 1 ? (1 - k) ** 0.7 : m === n ? k ** 0.7 : 0));
}
