/**
 * The mountains around a course: ranges cut by water and ice, with ridges, spurs, gullies and flat tops, and the material that lies on them.
 * They stand for walls of a thousand metres that are some kilometres away; here everything is about an eighth of that size, and as much nearer.
 */
import { Box3, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, RGBAFormat, Sphere, Vector3 } from 'three';
import { MeshStandardNodeMaterial, PhysicalLightingModel, type Node, type WebGPURenderer } from 'three/webgpu';
import { abs, attribute, cameraPosition, dot, float, length, max, mix, normalize, normalWorldGeometry, output, positionLocal, positionWorld, smoothstep, texture, transformNormalToView, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { sunThrough } from '../sky/drift.ts';
import { hidden, horizonLight } from '../tsl/haze.ts';
import { passOf, shownBy } from '../tsl/last-pass.ts';
import { clouds } from '../tsl/clouds.ts';
import { DAY, NOW } from '../sky/light.ts';

/** Where the sun stands in Ice Race by day. */
const SUNLIGHT = DAY.sun;
/** What another game may want otherwise: where the sun stands, how far the ranges are turned around the upright, which way they leave open to the sea, over what angles they begin beside it, how far from the middle anyone comes, and how much thicker or thinner the air is: a game that draws them larger sees them through more of it. */
export interface Range { sun?: Vector3; turn?: number; open?: number; ends?: readonly [number, number]; wide?: number; air?: number }
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Slopes at the corners of the noise below. */
const TURN = Float32Array.from({ length: 512 }, (_, n) => (n & 1 ? Math.sin : Math.cos)(((n >> 1) * 2.399963) % 6.283185));
const corner = (i: number, j: number, s: number, u: number, v: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); const k = ((h >>> 16) & 255) * 2; return TURN[k]! * u + TURN[k + 1]! * v; };
/** Rolling noise from about -0.7 to 0.7. */
function roll(x: number, y: number, s: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * u * (u * (u * 6 - 15) + 10), b = v * v * v * (v * (v * 6 - 15) + 10);
  const p = corner(i, j, s, u, v), q = corner(i, j + 1, s, u, v - 1);
  return (p + (corner(i + 1, j, s, u - 1, v) - p) * a) * (1 - b) + (q + (corner(i + 1, j + 1, s, u - 1, v - 1) - q) * a) * b;
}

/** The grid runs around the course (I) and outwards (J). Rings lie further apart outside, so all cells are square. */
/** The land is drawn in this many parts around, so what lies behind the camera is left out. */
const PARTS = 8;
const I = 1024, J = 160, NEAR = 282, STEP = (Math.PI * 2) / I;
/** The same for the picture on it. */
const W = I * 2, H = J * 2;
const radius = (j: number, step = STEP) => NEAR * Math.exp(j * step);

/** The directions and rings of the grid. */
const cos = Float32Array.from({ length: I }, (_, i) => Math.cos(i * STEP)), sin = Float32Array.from({ length: I }, (_, i) => Math.sin(i * STEP)), ring = Float32Array.from({ length: J }, (_, j) => radius(j));

/** Heights of the land before water has run over it, and how much of it is mountain. */
function plain(wide: number, long: number, { open: way, ends = [0.42, 1.05] }: Range) {
  const step = (Math.PI * 2) / wide, high = new Float32Array(wide * long), lift = new Float32Array(wide * long), toSun = way ?? Math.atan2(SUNLIGHT.z, SUNLIGHT.x);
  const column = (i: number) => {
    const a = i * step, c = Math.cos(a), s = Math.sin(a), off = Math.abs(Math.atan2(Math.sin(a - toSun), Math.cos(a - toSun))), open = smooth(ends[0], ends[1], off);
    if (open <= 0) return;
    // The shore comes nearer and draws back, and the ranges are higher in some places than in others.
    const shore = 318 + 62 * roll(c * 2.6 + 4, s * 2.6, 31) + 26 * roll(c * 8, s * 8 + 9, 32), tall = 0.8 + 0.5 * roll(c * 1.7 + 8, s * 1.7 + 3, 33);
    for (let j = 0, n = i; j < long; j++, n += wide) {
      const r = radius(j, step), x = c * r, z = s * r, wx = x + 46 * roll(x * 0.006, z * 0.006, 1), wz = z + 46 * roll(x * 0.006, z * 0.006, 2);
      // Fjords run in between the massifs.
      const fjord = smooth(0.02, 0.3, Math.abs(roll(wx * 0.0042 + 3, wz * 0.0042, 3)) * 2.2 + smooth(520, 760, r) * 0.12);
      const inland = smooth(shore, shore + 120, r) * smooth(742, 680, r);
      lift[n] = inland * open * (0.12 + 0.88 * fjord) * tall * (0.75 + 0.5 * smooth(400, 640, r));
      let rough = 0; for (let o = 0, f = 0.011, w = 1; o < 4; o++, f *= 2.13, w *= 0.5) rough += w * roll(wx * f, wz * f, 5 + o);
      high[n] = inland * open * (6 + 26 * lift[n]! + 22 * rough * lift[n]!);
    }
  };
  for (let i = 0; i < wide; i++) column(i);
  return { high, lift };
}

/**
 * Lets the land rise while rivers and glaciers cut into it, and rock that is too steep falls down. Every place drains to its lowest neighbour;
 * the more land drains through a place, the deeper it is cut. That is what joins ridges to each other and valleys to each other.
 */
function erode(high: Float32Array, lift: Float32Array, wide: number, long: number, rounds: number, again: number, rise: number, cut: number, steep: (height: number, n: number) => number) {
  const count = wide * long, step = (Math.PI * 2) / wide, to = new Int32Array(count), run = new Float32Array(count), water = new Float32Array(count), size = Float32Array.from({ length: long }, (_, j) => radius(j, step) * step);
  let live = 0; const land = new Int32Array(count); for (let n = wide; n < count - wide; n++) if (lift[n]! > 0) land[live++] = n;
  const SHELVES = 4096, first = new Int32Array(SHELVES + 1), on = new Int16Array(live), order = new Int32Array(live), side = Math.SQRT1_2;
  let top = 1, scale = 1;
  /** Puts some places on their shelf, and then takes them down in turn. */
  const shelve = (start: number, end: number) => { for (let k = start; k < end; k++) { const h = high[land[k]!]!; first[(on[k] = SHELVES - 1 - (h > 0 ? (h * scale) | 0 : 0)) + 1]!++; } };
  const queue = (start: number, end: number) => { for (let k = start; k < end; k++) order[first[on[k]!]!++] = land[k]!; };
  const pour = (start: number, end: number) => { for (let k = start; k < end; k++) { const n = order[k]!, m = to[n]!; if (m !== n) water[m]! += water[n]!; } };
  /** Work goes in pieces, here and below: a browser soon makes a small function fast that is called often, but not a long loop that runs once. */
  const pieces = (part: (start: number, end: number) => void) => { for (let k = 0; k < live; k += 512) part(k, Math.min(live, k + 512)); };
  /** Finds the lowest neighbour of some places. */
  const look = (start: number, end: number) => {
    for (let k = start; k < end; k++) {
      const n = land[k]!, j = (n / wide) | 0, i = n - j * wide, here = high[n]!, west = i ? -1 : wide - 1, east = i < wide - 1 ? 1 : 1 - wide;
      let best = 0, m = 0, d = here - high[n + west]!; if (d > best) { best = d; m = west; }
      d = here - high[n + east]!; if (d > best) { best = d; m = east; }
      d = here - high[n - wide]!; if (d > best) { best = d; m = -wide; }
      d = here - high[n + wide]!; if (d > best) { best = d; m = wide; }
      let cross = false;
      d = (here - high[n - wide + west]!) * side; if (d > best) { best = d; m = west - wide; cross = true; }
      d = (here - high[n - wide + east]!) * side; if (d > best) { best = d; m = east - wide; cross = true; }
      d = (here - high[n + wide + west]!) * side; if (d > best) { best = d; m = west + wide; cross = true; }
      d = (here - high[n + wide + east]!) * side; if (d > best) { m = east + wide; cross = true; }
      to[n] = n + m; run[n] = cross ? size[j]! * Math.SQRT2 : size[j]!; water[n] = size[j]! * size[j]!; if (here > top) top = here;
    }
  };
  /** Lifts some places and cuts them down again, from the sea upwards. */
  const wear = (start: number, end: number) => {
    for (let k = start - 1; k >= end; k--) {
      const n = order[k]!, m = to[n]!, up = high[n]! + rise * lift[n]!; if (m === n) { high[n] = up; continue; }
      const f = cut * Math.sqrt(water[n]!) / run[n]!, low = high[m]!; high[n] = Math.min((up + f * low) / (1 + f), low + steep(low, n) * run[n]!);
    }
  };
  for (let round = 0; round < rounds; round++) {
    top = 1;
    pieces(look);
    // From high to low, sorted onto shelves.
    first.fill(0); scale = (SHELVES - 2) / top; pieces(shelve);
    for (let k = 0; k < SHELVES; k++) first[k + 1]! += first[k]!;
    pieces(queue); pieces(pour);
    // The valleys stay where they are for longer than one step, so one look at the slopes serves `again` steps.
    for (let time = 0; time < again; time++) for (let k = live; k > 0; k -= 512) wear(k, Math.max(0, k - 512));
  }
}

/** Hard beds and soft ones, from low to high: how steep each can stand. Their thickness differs, or a mountain looks like a pile of planks. */
const BEDS = [1.9, 1.9, 0.75, 1.6, 0.9, 1.9, 1.9, 1.9, 0.7, 1.3, 1.9, 0.8, 1.9, 1.9, 1.1, 0.7, 1.9, 1.5, 0.8, 1.9, 1.9, 1.9, 0.75, 1.9];
/** The land as it stands now: its heights at the corners of the mesh, and twice as fine for the picture that lies on it. */
export function relief(range: Range = {}) {
  const half = I / 2, across = J / 2 + 1, coarse = plain(half, across, range);
  erode(coarse.high, coarse.lift, half, across, 6, 2, 14.5, 0.12, (h) => 0.5 + 0.85 * smooth(5, 60, h));
  // Some of the land was a plain before the ice came: there the tops are cut off level and wide, under a cap of snow.
  const level = (j: number) => { for (let i = 0, n = j * half; i < half; i++, n++) if (coarse.high[n]! > 40) {
    const r = radius(j, STEP * 2), a = i * STEP * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, top = 118 + 150 * roll(x * 0.0032 + 5, z * 0.0032 + 2, 41) + 14 * roll(x * 0.014, z * 0.014, 42), over = coarse.high[n]! - top;
    if (over > 0) coarse.high[n] = top + 14 * (1 - Math.exp(-over / 40));
  } };
  for (let j = 0; j < across; j++) level(j);
  // Spurs, the dip of the beds, and where they show: all change slowly, so the coarse grid is enough for them.
  const slant = new Float32Array(half * across), clear = new Float32Array(half * across);
  const detail = (j: number) => { for (let i = 0, n = j * half; i < half; i++, n++) if (coarse.lift[n]! > 0) {
    const r = radius(j, STEP * 2), a = i * STEP * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
    coarse.high[n]! += coarse.lift[n]! * 7 * roll(x * 0.05, z * 0.05, 14); slant[n] = 4 * roll(x * 0.005, z * 0.005, 21) + 0.9 * roll(x * 0.035, z * 0.035, 22); clear[n] = smooth(-0.3, 0.25, roll(x * 0.0045 + 7, z * 0.0045, 23));
  } };
  for (let j = 0; j < across; j++) detail(j);
  // The large valleys are there. Now again with every other place in between, for the spurs, gullies and beds of rock.
  const high = new Float32Array(I * J), lift = new Float32Array(I * J), { high: rough, lift: slow } = coarse;
  const row = (j: number) => {
    const p = (j >> 1) * half, q = ((j + 1) >> 1) * half, r = ring[j]! * 0.13;
    for (let i = 0, n = j * I; i < I; i++, n++) {
      const k = i >> 1, l = ((i + 1) >> 1) & (half - 1), up = (slow[p + k]! + slow[p + l]! + slow[q + k]! + slow[q + l]!) / 4; if (up <= 0) continue;
      lift[n] = up; high[n] = (rough[p + k]! + rough[p + l]! + rough[q + k]! + rough[q + l]!) / 4 + up * 3 * roll(cos[i]! * r, sin[i]! * r, 15);
    }
  };
  for (let j = 0; j < J; j++) row(j);
  erode(high, lift, I, J, 2, 1, 11, 0.17, (h, n) => {
    const m = (n >> 11) * half + ((n & (I - 1)) >> 1), show = clear[m]!, bed = BEDS[Math.max(0, (h * 0.13 + slant[m]!) | 0) % BEDS.length]!, low = (h - 6) / (24 + 34 * show), soft = low <= 0 ? 0 : low >= 1 ? 1 : low * low * (3 - 2 * low);
    return (0.42 + 0.5 * soft) * (1.45 + (bed - 1.45) * 0.45 * show * show);
  });
  return finer(high, lift, slant, clear);
}
/** Once more with every other place in between: small gullies between sharp ribs, and steps of a few metres where a hard bed lies on a soft one. */
function finer(high: Float32Array, lift: Float32Array, slant: Float32Array, clear: Float32Array) {
  const fine = new Float32Array(W * H), up = new Float32Array(W * H), half = I / 2;
  const row = (j: number) => {
    const p = (j >> 1) * I, q = Math.min(J - 1, (j + 1) >> 1) * I, r = radius(j, STEP / 2);
    for (let i = 0, n = j * W; i < W; i++, n++) {
      const k = i >> 1, l = ((i + 1) >> 1) & (I - 1), rise = (lift[p + k]! + lift[q + l]!) / 2; if (rise <= 0) continue;
      const c = (cos[k]! + cos[l]!) / 2 * r, s = (sin[k]! + sin[l]!) / 2 * r;
      up[n] = rise; fine[n] = (high[p + k]! + high[p + l]! + high[q + k]! + high[q + l]!) / 4 + rise * (1.5 * roll(c * 0.11, s * 0.11, 16) + 0.4 * roll(c * 0.29, s * 0.29, 17));
    }
  };
  for (let j = 0; j < H - 1; j++) row(j);
  erode(fine, up, W, H, 1, 2, 2.2, 0.2, (h, n) => {
    const m = (n >> 13) * half + ((n & (W - 1)) >> 2), show = clear[m]!, bed = BEDS[Math.max(0, (h * 0.21 + slant[m]! * 2.6) | 0) % BEDS.length]!, low = (h - 6) / (20 + 30 * show), soft = low <= 0 ? 0 : low >= 1 ? 1 : low * low * (3 - 2 * low);
    return (0.45 + 0.55 * soft) * (1.5 + (bed - 1.45) * (0.35 + 0.65 * show));
  });
  return { high: combed(fine, W, H, 2), fine };
}
/** Water can only run along the grid here, so ribs that lie across it come out as rows of teeth, one place high and one low. An average with the places around takes just these out; what is wider than two places stays. */
function combed(high: Float32Array, wide: number, long: number, every: number) {
  const across = wide / every, even = new Float32Array(across * (long / every));
  const row = (j: number) => { for (let i = 0, n = j * wide, k = (j / every) * across; i < wide; i += every, n += every, k++) {
    if (high[n]! <= 0) continue;
    const e = i < wide - 1 ? 1 : 1 - wide, w = i ? -1 : wide - 1;
    even[k] = high[n]! * 0.25 + (high[n + e]! + high[n + w]! + high[n - wide]! + high[n + wide]!) * 0.125 + (high[n - wide + e]! + high[n - wide + w]! + high[n + wide + e]! + high[n + wide + w]!) * 0.0625;
  } };
  for (let j = every; j < long - 1; j += every) row(j);
  return even;
}

/**
 * What the mesh is too coarse for, as one picture around and outwards: which way the ground faces (RG), snow (B, where the middle is the edge of it) and how light the rock is (A).
 * So a place on a mountain costs one look here, however much has gone into it.
 */
function painted(high: Float32Array) {
  const data = new Uint8Array(W * H * 4), at = (i: number, j: number) => high[Math.max(0, Math.min(H - 1, j)) * W + (i & (W - 1))]!, byte = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
  const row = (j: number) => {
    const r = radius(j, STEP / 2), cell = (r * STEP) / 2;
    for (let i = 0, n = j * W; i < W; i++, n++) {
      const o = n * 4, here = high[n]!; if (here <= 0) { data[o] = data[o + 1] = 128; data[o + 2] = 255; data[o + 3] = 128; continue; }
      const k = i >> 1, c = cos[k]!, s = sin[k]!, out = at(i, j + 1) - at(i, j - 1), along = at(i + 1, j) - at(i - 1, j), nx = -(out * c - along * s), nz = -(out * s + along * c), long = Math.sqrt(nx * nx + nz * nz + 4 * cell * cell), face = (2 * cell) / long;
      const ring3 = (d: number) => (at(i + d, j) + at(i - d, j) + at(i, j + d) + at(i, j - d)) / 4 - here, near = ring3(2) / cell, far = ring3(7) / cell, out2 = (at(i, j + 5) - at(i, j - 5)) / 10, along2 = (at(i + 5, j) - at(i - 5, j)) / 10, wide = cell / Math.sqrt(out2 * out2 + along2 * along2 + cell * cell);
      const x = c * r, z = s * r, spread = roll(x * 0.013, z * 0.013, 51) + 0.6 * roll(x * 0.05, z * 0.05, 52);
      // Ledges and gentle ground hold snow, gullies gather it, ribs are blown clean.
      const snow = (wide * 0.6 + face * 0.4 - 0.69) * 1.5 + Math.max(-0.3, Math.min(0.34, near * 0.2 + far * 0.05)) + spread * 0.2 + 0.06 * smooth(20, 130, here);
      const stone = 0.5 - Math.max(-0.3, Math.min(0.35, near * 0.16 + far * 0.035)) + 0.1 * (face - wide);
      data[o] = byte(0.5 + (nx / long) * 0.5); data[o + 1] = byte(0.5 + (nz / long) * 0.5); data[o + 2] = byte(0.5 + snow); data[o + 3] = byte(stone);
    }
  };
  for (let j = 0; j < H; j++) row(j);
  const t = new DataTexture(data, W, H, RGBAFormat); t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/** Shadows of other mountains and the light of the sky, at every other place: both change slowly. */
function daylight(high: Float32Array, SUN: readonly number[]) {
  const half = I / 2, across = J / 2, sun = new Float32Array(half * across), sky = new Float32Array(half * across), flat = Math.sqrt(SUN[0]! ** 2 + SUN[2]! ** 2), sx = SUN[0]! / flat, sz = SUN[2]! / flat, climb = SUN[1]! / flat;
  const row = (q: number) => { for (let p = 0, n = q * half; p < half; p++, n++) {
    const i = p * 2, j = q * 2, here = high[j * I + i]!; if (here <= 0) { sun[n] = sky[n] = 1; continue; }
    // Follow the way to the sun over the grid.
    let lit = 1, u = i, v = j, far = 0, step = 1.4;
    for (let hop = 0; hop < 16; hop++) {
      const e = Math.round(u) & (I - 1), size = ring[Math.round(v)]! * STEP;
      u += (sz * cos[e]! - sx * sin[e]!) * step; v += (sx * cos[e]! + sz * sin[e]!) * step; far += step * size; if (v < 0 || v >= J - 1) break;
      const free = 0.5 + (here + far * climb - high[Math.round(v) * I + (Math.round(u) & (I - 1))]!) / (1.5 + far * 0.05); if (free < lit) { lit = free; if (lit <= 0) { lit = 0; break; } }
      step *= 1.24;
    }
    sun[n] = lit;
    // Less light of the sky gets down into a valley or a gully than onto a ridge.
    let around = 0; const cell = ring[j]! * STEP;
    for (let d = 5; d < 15; d += 9) around += ((high[j * I + ((i + d) & (I - 1))]! + high[j * I + ((i - d) & (I - 1))]! + high[Math.min(J - 1, j + d) * I + i]! + high[Math.max(0, j - d) * I + i]!) / 4 - here) * (d === 5 ? 0.05 : 0.022); const open = 0.86 - around / cell; sky[n] = open < 0.22 ? 0.22 : open > 1 ? 1 : open;
  } };
  for (let q = 0; q < across; q++) row(q);
  return { sun, sky };
}

/** What of the land can be seen from the course, with the light that reaches it. */
function shape(range: Range) {
  const { turn = 0, wide: WIDE = 175 } = range, toSun = (range.sun ?? SUNLIGHT).clone().applyAxisAngle(new Vector3(0, 1, 0), -turn), { high, fine } = relief(range), { sun, sky } = daylight(high, toSun.toArray()), count = I * J, place = new Int32Array(count).fill(-1), from = new Int32Array(count), FOOT = 1.5; let used = 0;
  const X = new Float32Array(count), Z = new Float32Array(count); for (let j = 0, n = 0; j < J; j++) for (let i = 0; i < I; i++, n++) { X[n] = cos[i]! * ring[j]!; Z[n] = sin[i]! * ring[j]!; }
  // Nobody comes further than this from the middle of the course, or higher: faces that look away from all of that are left out.
  const UP = 40, SPAN = I / PARTS, corners = new Uint32Array(SPAN * J * 6), indices: Uint32Array[] = [], boxes: Box3[] = []; let many = 0;
  const seen = (a: number, b: number, c: number) => {
    const ax = X[a]!, ay = high[a]! - FOOT, az = Z[a]!, ux = X[b]! - ax, uy = high[b]! - FOOT - ay, uz = Z[b]! - az, vx = X[c]! - ax, vy = high[c]! - FOOT - ay, vz = Z[c]! - az, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (WIDE * Math.sqrt(nx * nx + nz * nz) + ny * UP - nx * ax - ny * ay - nz * az <= 0) return;
    if (place[a]! < 0) { place[a] = used; from[used++] = a; } if (place[b]! < 0) { place[b] = used; from[used++] = b; } if (place[c]! < 0) { place[c] = used; from[used++] = c; }
    corners[many++] = place[a]!; corners[many++] = place[b]!; corners[many++] = place[c]!;
  };
  const row = (part: number, j: number) => {
    for (let i = part * SPAN; i < (part + 1) * SPAN; i++) {
      const a = j * I + i, b = j * I + ((i + 1) & (I - 1)), c = a + I, d = b + I, p = high[a]!, q = high[b]!, r = high[c]!, s = high[d]!; if (p < FOOT && q < FOOT && r < FOOT && s < FOOT) continue;
      // Cut across the way that bends least, so ridges stay sharp and are not cut into teeth.
      if (Math.abs(p - s) < Math.abs(q - r)) { seen(a, b, d); seen(a, d, c); } else { seen(a, b, c); seen(b, d, c); }
    }
  };
  for (let part = 0; part < PARTS; part++) {
    many = 0; for (let j = 0; j < J - 1; j++) row(part, j);
    if (!many) continue;
    // The corners are shared by all parts, so each part measures only its own.
    const box = new Box3(), { min, max } = box;
    for (let k = 0; k < many; k++) { const n = from[corners[k]!]!, x = X[n]!, y = high[n]! - FOOT, z = Z[n]!; if (x < min.x) min.x = x; if (x > max.x) max.x = x; if (y < min.y) min.y = y; if (y > max.y) max.y = y; if (z < min.z) min.z = z; if (z > max.z) max.z = z; }
    indices.push(corners.slice(0, many)); boxes.push(box);
  }
  const spots = new Float32Array(used * 3), normals = new Float32Array(used * 3), light = new Uint8Array(used * 4), spot = new Float32Array(used * 2), half = I / 2, across = J / 2;
  // The picture is counted around from where the ranges are open to the sea, so that no face has both its end and its beginning.
  const sea = Math.round((range.open ?? Math.atan2(SUNLIGHT.z, SUNLIGHT.x)) / STEP) & (I - 1);
  const corner3 = (start: number, end: number) => { for (let k = start; k < end; k++) {
    const n = from[k]!, i = n & (I - 1), j = (n - i) / I, r = ring[j]!, cell = r * STEP, here = high[n]!, c = cos[i]!, s = sin[i]!, row = j * I, o = k * 3, q = k * 4;
    const e = row + ((i + 1) & (I - 1)), w = row + ((i - 1) & (I - 1)), e2 = row + ((i + 3) & (I - 1)), w2 = row + ((i - 3) & (I - 1)), up = Math.min(J - 1, j + 1) * I + i, low = Math.max(0, j - 1) * I + i, up2 = Math.min(J - 1, j + 3) * I + i, low2 = Math.max(0, j - 3) * I + i;
    // Measured over three rows, so a rib that lies across the grid gets even light.
    const ue = up - i + ((i + 1) & (I - 1)), uw = up - i + ((i - 1) & (I - 1)), de = low - i + ((i + 1) & (I - 1)), dw = low - i + ((i - 1) & (I - 1));
    const out = (high[up]! * 2 + high[ue]! + high[uw]! - high[low]! * 2 - high[de]! - high[dw]!) / 8, along = (high[e]! * 2 + high[ue]! + high[de]! - high[w]! * 2 - high[uw]! - high[dw]!) / 8, nx = -(out * c - along * s), nz = -(out * s + along * c), long = Math.sqrt(nx * nx + cell * cell + nz * nz);
    spot[k * 2] = (sea + ((i - sea) & (I - 1)) + 0.25) / I; spot[k * 2 + 1] = (j + 0.25) / J;
    spots[o] = X[n]!; spots[o + 1] = here - FOOT; spots[o + 2] = Z[n]!; normals[o] = nx / long; normals[o + 1] = cell / long; normals[o + 2] = nz / long;
    // How steep the land is around here in the large, and whether this is a hollow or a rib: snow fills the one and is blown from the other.
    const out2 = (high[up2]! - high[low2]!) / 6, along2 = (high[e2]! - high[w2]!) / 6, hollow = 0.5 + (((high[e2]! + high[w2]! + high[up2]! + high[low2]!) / 4 - here) / cell) * 0.32;
    const a = i >> 1, b = i & 1 ? (a + 1) & (half - 1) : a, f = (j >> 1) * half, g = (j & 1 ? Math.min(across - 1, (j >> 1) + 1) : j >> 1) * half;
    light[q] = 63.75 * (sun[f + a]! + sun[f + b]! + sun[g + a]! + sun[g + b]!); light[q + 1] = 63.75 * (sky[f + a]! + sky[f + b]! + sky[g + a]! + sky[g + b]!);
    light[q + 2] = hollow <= 0 ? 0 : hollow >= 1 ? 255 : hollow * 255; light[q + 3] = (255 * cell) / Math.sqrt(out2 * out2 + along2 * along2 + cell * cell);
  } };
  for (let k = 0; k < used; k += 512) corner3(k, Math.min(used, k + 512));
  const position = new BufferAttribute(spots, 3), normal = new BufferAttribute(normals, 3), lit = new BufferAttribute(light, 4, true), where = new BufferAttribute(spot, 2);
  return { picture: painted(fine), parts: indices.map((index, k) => {
    const g = new BufferGeometry(); g.setAttribute('position', position); g.setAttribute('normal', normal); g.setAttribute('light', lit); g.setAttribute('uv', where); g.setIndex(new BufferAttribute(index, 1));
    g.boundingBox = boxes[k]!; g.boundingSphere = g.boundingBox.getBoundingSphere(new Sphere()); return g;
  }) };
}

type Vec3 = Node<'vec3'>;
/** Sunlight that the other mountains hold back. It lies in the geometry, as the shadow map only covers the boats. */
class Lit extends PhysicalLightingModel {
  override direct(data: Parameters<PhysicalLightingModel['direct']>[0], builder: Parameters<PhysicalLightingModel['direct']>[1]) {
    let held = varying(attribute<'vec4'>('light', 'vec4')).x as Node<'float'>; // The last pass then darkens the air in the shadow of the same clouds.
    if (passOf(builder.renderer as WebGPURenderer)?.rays) held = held.mul(sunThrough(positionWorld as Vec3));
    super.direct({ ...data, lightColor: (data.lightColor as Vec3).mul(held) }, builder);
  }
}
class Rock extends MeshStandardNodeMaterial { override setupLightingModel() { return new Lit(); } }

/** What lies on the land of such a picture at a place `at` of it: colour, which way it faces, and how much of the light of the sky it gets. `wide`: which way the land faces in the large. `light`: how much of the sun and the sky it sees. `size`, `pale`, `heath`: as for `mountainSurface`. */
export function mountainLook(land: DataTexture, at: Node<'vec2'>, wide: Node<'vec3'>, light: Node<'vec4'>, sun: Node<'vec3'>, size = 1, pale = vec3(0.135, 0.11, 0.09), heath: { readonly top: number } | null = null) {
  const spot = positionLocal.div(size), map = clouds(), here = texture(land, at).toVar();
  const nx = here.r.mul(2).sub(1.004), nz = here.g.mul(2).sub(1.004), faces = vec3(nx, max(nx.mul(nx).add(nz.mul(nz)).oneMinus(), 0.01).sqrt(), nz).toVar();
  // Seen from the side: x or z runs along the face, whichever it faces less.
  const side = smoothstep(0.35, 0.65, abs(wide.x).div(abs(wide.x).add(abs(wide.z)).add(1e-4))).toVar();
  // Counted on the land itself, so a game that draws it larger does not see the breaks repeat.
  const large = texture(map, spot.xz.mul(0.0021)).b.toVar(), patch = texture(map, spot.xz.mul(0.023)).toVar(), up = spot.y.mul(0.031).add(large);
  const upright = mix(texture(map, vec2(spot.x.mul(0.043), up)), texture(map, vec2(spot.z.mul(0.043).add(0.37), up)), side);
  // Where thawed ground lies nearly flat, the picture of a wall would be drawn out to streaks.
  const broken = (heath ? mix(upright, mix(texture(map, spot.xz.mul(0.043)), texture(map, vec2(spot.x.mul(0.8).add(spot.z.mul(0.6)), spot.z.mul(0.8).sub(spot.x.mul(0.6))).mul(0.0137)), 0.62), smoothstep(0.55, 0.85, faces.y)) : upright).toVar();
  // One kind of rock covers a whole mountainside.
  const kind = mix(vec3(0.05, 0.054, 0.062), pale, smoothstep(0.4, 0.6, large));
  const bare = kind.mul(here.a.mul(1.9).add(0.1)).mul(broken.b.mul(1.1).add(broken.a.mul(-0.35)).add(0.5)), grown = heath && smoothstep(0.78, 0.93, faces.y.add(patch.b.sub(0.5).mul(0.2)).add(large.sub(0.5).mul(0.12))).mul(smoothstep(heath.top + 60, heath.top - 130, positionWorld.y.add(patch.b.sub(0.5).mul(160)).add(large.sub(0.5).mul(200))));
  // Heath on what is not too steep: brown, rusty and dull green, thinning out between the stones towards its upper end.
  const rock = heath ? mix(bare, mix(mix(vec3(0.082, 0.068, 0.031), vec3(0.11, 0.058, 0.027), smoothstep(0.42, 0.6, large)), vec3(0.068, 0.078, 0.032), smoothstep(0.5, 0.66, patch.b)).mul(here.a.mul(0.9).add(0.45)).mul(patch.b.add(0.5)), grown!.mul(0.88)) : bare;
  // The picture knows where the snow lies; its edge is torn where the rock is.
  const lies = here.b.sub(0.5).add(broken.b.sub(0.5).mul(0.3)).add(patch.b.sub(0.5).mul(0.22)).toVar(), cover = max(smoothstep(-0.02, 0.05, lies), smoothstep(-0.25, 0, lies).mul(0.14)).toVar();
  // In the shade snow has the colour of the sky.
  const colour = mix(rock, mix(vec3(0.62, 0.73, 0.87), vec3(0.83, 0.86, 0.89), light.x.mul(smoothstep(-0.1, 0.4, dot(wide, sun)))), cover);
  // Relief finer than the picture; on a face it is along and up.
  const lean = (t: Node<'vec4'>) => t.rg.mul(2).sub(1.004), rough = lean(broken), dune = lean(patch);
  return { colour, ao: light.y.mul(light.y).mul(0.45).add(light.y.mul(0.55)), normal: normalize(faces.sub(mix(vec3(rough.x.mul(side.oneMinus()), rough.y.mul(0.8), rough.x.mul(side)).mul(0.6), vec3(dune.x, 0, dune.y).mul(0.14), cover))) };
}
/** Rock and snow as the picture of this land has them, with breaks in the rock and a torn edge of the snow that are finer than it, and the air in between. The shape needs `light`: sun, sky, and two more that it does not read. `size`: how much larger than those of this file the mountains are drawn; `pale`: the lighter of the two kinds of rock. Five samples; anything finer shows as a pattern from afar. */
export function mountainSurface(land: DataTexture, from?: Vector3, air = 1, size = 1, pale = vec3(0.135, 0.11, 0.09), heath: { /** Where it ends, in metres. */ readonly top: number } | null = null) {
  // Another game has a sun of its own; here it is that of the course.
  const sun = from ? vec3(from.x, from.y, from.z) : NOW.sun;
  const m = new Rock({ metalness: 0 }); m.name = 'mountain'; m.fog = false;
  const light = varying(attribute<'vec4'>('light', 'vec4')).toVar(), look = mountainLook(land, uv(), normalize(normalWorldGeometry).toVar(), light, sun as Node<'vec3'>, size, pale, heath);
  m.colorNode = look.colour; m.roughnessNode = float(0.92); m.aoNode = look.ao; m.normalNode = transformNormalToView(look.normal);
  m.outputNode = vec4(inMountainAir(sun as Node<'vec3'>, air), 1);
  return m;
}
/** The colour that a material has worked out, seen through the air that lies over the mountains: for what stands among them far away. Such a material takes no part in the other fog.
 * The air takes the colour of the sky low in the same direction, and is thickest down at the sea, so the foot fades out behind the pack ice.
 * It is thicker than over the course: the mountains stand for others that are much further away. */
export function inMountainAir(sun: Node<'vec3'>, air = 1): Node<'vec3'> {
  const way = positionWorld.sub(cameraPosition).toVar(), far = length(way).toVar(), thick = far.mul(mix(0.0018 * air, 0.00098 * air, smoothstep(0, 85, positionWorld.y)));
  return shownBy(mix(output.rgb, horizonLight(dot(way.div(far), sun), NOW.horizon, NOW.glow), hidden(thick)), NOW.exposure) as Node<'vec3'>;
}

let made: ReturnType<typeof shape> | null = null;
/** The mountains, made once and used by every course. With a `range` of its own another game has them in its own light. */
export function mountains(range?: Range) { const all = new Group(), { parts, picture } = range ? shape(range) : made ??= shape({}), m = mountainSurface(picture, range?.sun, range?.air); all.name = 'mountains'; all.rotation.y = range?.turn ?? 0; for (const g of parts) all.add(new Mesh(g, m)); return all; }
