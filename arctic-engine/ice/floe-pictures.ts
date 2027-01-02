/** Three pictures that sea ice is drawn from, made in code once: snow that the wind has packed, the ice below it, and how a floe breaks. */
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';
import { smooth } from '../core/rolling.ts';

const SIZE = 512, ALL = SIZE * SIZE, LAST = SIZE - 1;
const hash = (n: number, s: number) => { const v = Math.sin(n * 127.1 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

/** Adds gradient noise, about -0.7 to 0.7, with `px` by `py` bumps in the picture. A whole picture at once, as that is many times faster than point by point. */
function add(out: Float32Array, size: number, px: number, py: number, seed: number, much: number) {
  const gx = new Float32Array(px * py), gy = new Float32Array(px * py), cell = new Uint16Array(size), part = new Float32Array(size), ease = new Float32Array(size);
  for (let n = 0; n < px * py; n++) { const a = hash(n, seed) * 6.2832; gx[n] = Math.cos(a) * much; gy[n] = Math.sin(a) * much; }
  for (let x = 0; x < size; x++) { const u = (x / size) * px, i = Math.floor(u), f = u - i; cell[x] = i; part[x] = f; ease[x] = f * f * f * (f * (f * 6 - 15) + 10); }
  for (let y = 0, n = 0; y < size; y++) {
    const v = (y / size) * py, j = Math.floor(v), g = v - j, b = g * g * g * (g * (g * 6 - 15) + 10), up = j * px, down = ((j + 1) % py) * px;
    for (let x = 0; x < size; x++, n++) {
      const i = cell[x]!, k = i + 1 === px ? 0 : i + 1, f = part[x]!, a = ease[x]!;
      const p = gx[up + i]! * f + gy[up + i]! * g, q = gx[up + k]! * (f - 1) + gy[up + k]! * g, r = gx[down + i]! * f + gy[down + i]! * (g - 1), s = gx[down + k]! * (f - 1) + gy[down + k]! * (g - 1), t = p + (q - p) * a;
      out[n]! += t + (r + (s - r) * a - t) * b;
    }
  }
}
/** Large shapes need fewer points: `size` is a power of two. */
const layers = (size: number, list: readonly (readonly [number, number, number, number])[]) => { const out = new Float32Array(size * size); for (const l of list) add(out, size, ...l); return out; };
/** A picture of `size` points between them; it repeats. */
function between(from: Float32Array, size: number, x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, last = size - 1, a = (j & last) * size, b = ((j + 1) & last) * size, l = i & last, r = (i + 1) & last;
  const p = from[a + l]!, q = from[b + l]!; return p + (from[a + r]! - p) * u + (q + (from[b + r]! - q) * u - p - (from[a + r]! - p) * u) * v;
}
function picture(data: Uint8Array, seamless = true) {
  const t = new DataTexture(data, SIZE, SIZE, RGBAFormat); t.wrapS = t.wrapT = seamless ? RepeatWrapping : ClampToEdgeWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true;
  // Ice is nearly always seen at a low angle.
  t.anisotropy = 8; t.needsUpdate = true; return t;
}
/** Slopes in both directions, half being level. `steep` is the slope that fills the range, for a picture of 1 by 1. */
function slopes(high: Float32Array, data: Uint8Array, steep: number) {
  const k = SIZE / 4 / steep;
  for (let y = 0, n = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, n++) { const row = y * SIZE; data[n * 4] = byte(0.5 + (high[row + ((x + 1) & LAST)]! - high[row + ((x - 1) & LAST)]!) * k); data[n * 4 + 1] = byte(0.5 + (high[((y + 1) & LAST) * SIZE + x]! - high[((y - 1) & LAST) * SIZE + x]!) * k); }
}

/** The slope that RG of the snow stand for at their most, for a picture of 1 by 1, and the height between black and white in B. */
export const SNOW_STEEP = 0.62, SNOW_HIGH = 0.06;
/** Drifts in the length of the picture, and where in each of them its brink is. */
const DRIFTS = 7, LEE = 0.8;
/** How much of a plate lies here: its rim is a few centimetres wide where it faces the wind, and half a metre behind. */
const edge = (c: number, at: number, faces: number) => { const sharp = smooth(at - 0.04, at + 0.04, c), soft = smooth(at - 0.28, at + 0.34, c); return soft + (sharp - soft) * faces; };
/** Snow, with the wind along x: RG slopes, B height, A crust: 1 where a hard plate lies on top, 0 where the wind has carried it off. */
export function snowPicture() {
  const low = layers(SIZE, [[2, 6, 1, 1], [6, 15, 2, 0.58], [12, 31, 3, 0.34]]), fine = layers(SIZE, [[29, 41, 4, 1], [61, 83, 5, 0.6]]), grit = layers(SIZE, [[83, 109, 6, 1], [151, 167, 17, 0.6]]), bend = layers(128, [[3, 3, 7, 1], [7, 6, 8, 0.4]]), much = layers(64, [[2, 3, 12, 1], [5, 5, 13, 0.6]]), skin = layers(256, [[4, 9, 9, 1], [11, 23, 10, 0.55], [29, 47, 11, 0.3]]), stray = layers(128, [[2, 3, 14, 1], [4, 9, 15, 0.45]]), brink = layers(128, [[5, 8, 16, 1], [11, 19, 17, 0.6]]);
  const high = new Float32Array(ALL), data = new Uint8Array(ALL * 4);
  for (let y = 0, n = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, n++) {
    // Leaning into the wind makes each ridge steep on one side, with a tongue drawn out behind it.
    const turn = between(bend, 128, x / 4, y / 4), px = x + low[n]! * 46 + turn * 18, py = y + turn * 26, a = between(low, SIZE, px, py), grain = between(fine, SIZE, px, py);
    // The wind does not work everywhere alike: between the ridges lie smooth stretches, or the eye finds the same lines everywhere.
    const wild = 0.2 + 0.8 * smooth(-0.22, 0.3, between(much, 64, x / 8, y / 8));
    // Two thin plates, one on the other. The wind gnaws at the edge that faces it, which is sharp and ragged; behind, a plate runs out under loose snow. An edge as sharp all round would draw closed rings.
    const c = between(skin, 256, px / 2, py / 2) + a * 0.35, torn = c + grain * 0.11, faces = smooth(-0.02, 0.1, c - between(skin, 256, px / 2 - 5, py / 2) - a * 0.35), p = edge(torn, 0.055, faces), q = edge(torn, 0.23, faces), plate = p * 0.6 + q * 0.4;
    // Drifts, several in the length of the picture: a long soft back to the wind, a sharp brink, and a steep short lee. Each one lasts only for a while, so they lie as loose crescents.
    const u = (x / SIZE) * DRIFTS + between(stray, 128, x / 4, y / 4) * 1.0 + low[n]! * 0.10, f = u - Math.floor(u), back = f / LEE, drift = (f < LEE ? back * back * (3 - 2 * back) * 0.5 + back * 0.5 : 1 - smooth(LEE, 1, f)) * smooth(-0.05, 0.4, between(brink, 128, x / 4, y / 4)) * wild;
    // Single grains and crumbs, `grit`, lie as they fell: the ridges do not drag them along. Only the gentle bend is theirs too, or the grid of the noise shows.
    // What the wind carries over the brink comes to rest below it: loose grains, where the back is scoured to a hard plate.
    const lee = Math.max(smooth(LEE, 1, f), 1 - smooth(0, 0.22, f)) * smooth(0.02, 0.3, drift + 0.2 * wild);
    high[n] = (a * 0.019 - a * a * 0.016) * wild + drift * 0.0066 + plate * 0.0022 * (1 - lee) + grain * (0.0013 - p * 0.0007 + lee * 0.0012) + between(grit, SIZE, x + turn * 18, y + turn * 26) * (0.0006 + lee * 0.0005); data[n * 4 + 3] = byte(plate * (1 - lee * 0.85));
  }
  slopes(high, data, SNOW_STEEP); for (let n = 0; n < ALL; n++) data[n * 4 + 2] = byte(0.56 + high[n]! / SNOW_HIGH);
  return picture(data);
}

type Point = [number, number];
/** A line that goes on in short straight steps, as ice breaks: `way` is where it heads, `wild` how much it strays. */
function broken(x: number, y: number, way: number, long: number, step: number, wild: number, seed: number) {
  const out: Point[] = [[x, y]];
  for (let k = 0, stray = 0; k * step < long; k++) { stray = stray * 0.45 + (hash(k, seed) - 0.5) * wild; const s = step * (0.5 + hash(k, seed + 1)); x += Math.cos(way + stray) * s; y += Math.sin(way + stray) * s; out.push([x, y]); }
  return out;
}
/** Tells every point near a line how far it is from that line, unless another one is nearer. All in points of the picture. */
function near(out: Float32Array, line: readonly Point[], reach: number, repeats: boolean, more: (along: number) => number = () => 0) {
  for (let k = 0; k + 1 < line.length; k++) {
    const [ax, ay] = line[k]!, [bx, by] = line[k + 1]!, ex = bx - ax, ey = by - ay, l = ex * ex + ey * ey || 1, plus = more(k / line.length);
    for (let y = Math.floor(Math.min(ay, by) - reach); y <= Math.max(ay, by) + reach; y++) for (let x = Math.floor(Math.min(ax, bx) - reach); x <= Math.max(ax, bx) + reach; x++) {
      if (!repeats && (x < 0 || y < 0 || x > LAST || y > LAST)) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l)), d = Math.hypot(x - ax - ex * t, y - ay - ey * t) + plus, n = (y & LAST) * SIZE + (x & LAST); if (d < out[n]!) out[n] = d;
    }
  }
}

/** The slope that RG of the ice stand for at their most, for a picture of 1 by 1. */
export const ICE_STEEP = 0.9;
/** Ice without snow: RG slopes of faces that broke, B how milky it is with air, A white cracks and bubbles inside. */
export function icePicture() {
  const one = layers(SIZE, [[5, 6, 21, 1], [13, 12, 22, 0.45]]), two = layers(SIZE, [[6, 5, 23, 1], [11, 14, 24, 0.45]]), rough = layers(SIZE, [[31, 27, 25, 1], [67, 71, 26, 0.6]]), milk = layers(256, [[3, 4, 27, 1], [7, 8, 28, 0.6], [17, 15, 29, 0.4], [41, 37, 30, 0.25]]);
  const high = new Float32Array(ALL), crack = new Float32Array(ALL).fill(9), data = new Uint8Array(ALL * 4);
  for (let k = 0; k < 9; k++) {
    const x = hash(k, 31) * SIZE, y = hash(k, 32) * SIZE, way = hash(k, 33) * 6.28, long = 130 + hash(k, 34) * 260, line = broken(x, y, way, long, 11, 0.7, 40 + k * 2), from = line[Math.floor(line.length * 0.4)]!;
    near(crack, line, 4, true, (t) => t * 1.6); near(crack, broken(from[0], from[1], way + (k % 2 ? 0.9 : -0.8), long * 0.4, 9, 0.8, 70 + k * 2), 4, true, (t) => 0.7 + t * 1.4);
  }
  for (let y = 0, n = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, n++) {
    // The higher of two surfaces: where they meet is a sharp ridge, as between two breaks.
    high[n] = Math.max(one[n]!, two[n]! + 0.05) * 0.052 + rough[n]! * 0.0028; const m = between(milk, 256, x / 2, y / 2);
    data[n * 4 + 2] = byte(0.5 + m * 0.62); data[n * 4 + 3] = byte(Math.max(0, 1 - crack[n]! / 2.4) * 0.9 + smooth(0.34, 0.5, rough[n]!) * smooth(0, 0.3, m) * 0.5);
  }
  slopes(high, data, ICE_STEEP); return picture(data);
}

/** How far from a crack black is in the picture of a break, as a part of its width. */
export const BREAK_REACH = 0.036;
/** How one floe breaks, seen from above and with its middle in the middle: distance to the crack that goes through it (R), to those that leave it (G), and to hair cracks (B). A says how wide they gape. */
export function breakPicture() {
  const reach = BREAK_REACH * SIZE, mid = SIZE / 2, main = new Float32Array(ALL).fill(reach), side = new Float32Array(ALL).fill(reach), hair = new Float32Array(ALL).fill(reach), gape = layers(128, [[5, 5, 51, 1], [13, 13, 52, 0.6]]);
  for (const up of [1, -1]) {
    const line = broken(mid, mid, up * 1.571, SIZE * 0.56, 11, 1.7, up + 60); near(main, line, reach, false);
    for (let k = 0; k < 4; k++) {
      const from = line[2 + Math.round(k * 6 + hash(k, up + 62) * 2)]; if (!from) continue;
      const way = up * 1.571 + ((k + (up > 0 ? 1 : 0)) % 2 ? 1 : -1) * (0.85 + hash(k, up + 64) * 0.6), long = SIZE * 0.55, arm = broken(from[0], from[1], way, long, 10, 1.7, up * 9 + k * 3 + 90); near(side, arm, reach, false);
      for (let j = 0; j < 4; j++) { const p = arm[4 + j * 6 + Math.round(hash(j, k + up + 66) * 3)]; if (p) near(hair, broken(p[0], p[1], way + (j % 2 ? 1 : -1) * (0.7 + hash(j, k + 68) * 0.8), SIZE * (0.08 + 0.14 * hash(j, k + up + 70)), 9, 1.4, up * 31 + k * 11 + j + 140), reach * 0.6, false, (t) => t * 5); }
    }
    for (let k = 0; k < 9; k++) { const p = line[k * 3 + 1]; if (p) near(hair, broken(p[0], p[1], hash(k, up + 72) * 6.28, SIZE * (0.05 + 0.1 * hash(k, up + 73)), 8, 1.5, up * 17 + k + 200), reach * 0.6, false, (t) => t * 5); }
  }
  const data = new Uint8Array(ALL * 4);
  for (let y = 0, n = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, n++) { data[n * 4] = byte(main[n]! / reach); data[n * 4 + 1] = byte(side[n]! / reach); data[n * 4 + 2] = byte(hair[n]! / reach); data[n * 4 + 3] = byte(0.5 + between(gape, 128, x / 4, y / 4) * 0.8); }
  return picture(data, false);
}
