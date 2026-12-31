/**
 * The mountains around a course: ranges cut by water and ice, with ridges, spurs, gullies and flat tops, and the material that lies on them.
 * They stand for walls of a thousand metres that are some kilometres away; here everything is about an eighth of that size, and as much nearer.
 */
import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, Sphere, Vector3, type Texture } from 'three';
import { MeshStandardNodeMaterial, PhysicalLightingModel, type Node } from 'three/webgpu';
import { abs, attribute, cameraPosition, cameraViewMatrix, dot, exp, float, length, max, mix, normalize, normalView, normalWorldGeometry, output, positionWorld, pow, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { shownOf } from './film.ts';
import { slopeOf } from './noise.ts';

/** Where the sun stands; the same as in the light of the world. The open sea lies below it. */
const SUN = [-0.55, 0.42, -0.5] as const;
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
const radius = (j: number, step = STEP) => NEAR * Math.exp(j * step);

/** The directions and rings of the grid. */
const cos = Float32Array.from({ length: I }, (_, i) => Math.cos(i * STEP)), sin = Float32Array.from({ length: I }, (_, i) => Math.sin(i * STEP)), ring = Float32Array.from({ length: J }, (_, j) => radius(j));

/** Heights of the land before water has run over it, and how much of it is mountain. */
function plain(wide: number, long: number) {
  const step = (Math.PI * 2) / wide, high = new Float32Array(wide * long), lift = new Float32Array(wide * long), toSun = Math.atan2(SUN[2], SUN[0]);
  for (let i = 0; i < wide; i++) {
    const a = i * step, c = Math.cos(a), s = Math.sin(a), off = Math.abs(Math.atan2(Math.sin(a - toSun), Math.cos(a - toSun))), open = smooth(0.42, 1.05, off);
    if (open <= 0) continue;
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
  }
  return { high, lift };
}

/**
 * Lets the land rise while rivers and glaciers cut into it, and rock that is too steep falls down. Every place drains to its lowest neighbour;
 * the more land drains through a place, the deeper it is cut. That is what joins ridges to each other and valleys to each other.
 */
function erode(high: Float32Array, lift: Float32Array, wide: number, long: number, rounds: number, rise: number, cut: number, steep: (height: number, n: number) => number) {
  const count = wide * long, step = (Math.PI * 2) / wide, to = new Int32Array(count), run = new Float32Array(count), water = new Float32Array(count), size = Float32Array.from({ length: long }, (_, j) => radius(j, step) * step);
  let live = 0; const land = new Int32Array(count); for (let n = wide; n < count - wide; n++) if (lift[n]! > 0) land[live++] = n;
  const SHELVES = 4096, first = new Int32Array(SHELVES + 1), on = new Int16Array(live), order = new Int32Array(live), side = Math.SQRT1_2;
  for (let round = 0; round < rounds; round++) {
    let top = 1;
    for (let k = 0; k < live; k++) {
      const n = land[k]!, j = Math.floor(n / wide), i = n - j * wide, here = high[n]!, west = i ? -1 : wide - 1, east = i < wide - 1 ? 1 : 1 - wide;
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
    // From high to low, sorted onto shelves.
    first.fill(0); const scale = (SHELVES - 2) / top;
    for (let k = 0; k < live; k++) first[(on[k] = SHELVES - 1 - Math.max(0, Math.floor(high[land[k]!]! * scale))) + 1]!++;
    for (let k = 0; k < SHELVES; k++) first[k + 1]! += first[k]!;
    for (let k = 0; k < live; k++) order[first[on[k]!]!++] = land[k]!;
    for (let k = 0; k < live; k++) { const n = order[k]!; if (to[n] !== n) water[to[n]!]! += water[n]!; }
    for (let k = live - 1; k >= 0; k--) {
      const n = order[k]!, m = to[n]!, up = high[n]! + rise * lift[n]!; if (m === n) { high[n] = up; continue; }
      const f = cut * Math.sqrt(water[n]!) / run[n]!, low = high[m]!; high[n] = Math.min((up + f * low) / (1 + f), low + steep(low, n) * run[n]!);
    }
  }
}

const mean = (of: Float32Array, a: number, b: number, c: number, d: number) => (of[a]! + of[b]! + of[c]! + of[d]!) / 4;
/** Hard beds and soft ones, from low to high: how steep each can stand. Their thickness differs, or a mountain looks like a pile of planks. */
const BEDS = [1.9, 1.9, 0.75, 1.6, 0.9, 1.9, 1.9, 1.9, 0.7, 1.3, 1.9, 0.8, 1.9, 1.9, 1.1, 0.7, 1.9, 1.5, 0.8, 1.9, 1.9, 1.9, 0.75, 1.9];
/** The land as it stands now: its heights. */
export function relief() {
  const half = I / 2, across = J / 2 + 1, coarse = plain(half, across);
  erode(coarse.high, coarse.lift, half, across, 12, 14.5, 0.12, (h) => 0.5 + 0.85 * smooth(5, 60, h));
  // Some of the land was a plain before the ice came: there the tops are cut off level and wide, under a cap of snow.
  for (let j = 0, n = 0; j < across; j++) for (let i = 0; i < half; i++, n++) if (coarse.high[n]! > 40) {
    const r = radius(j, STEP * 2), a = i * STEP * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, top = 118 + 150 * roll(x * 0.0032 + 5, z * 0.0032 + 2, 41) + 14 * roll(x * 0.014, z * 0.014, 42), over = coarse.high[n]! - top;
    if (over > 0) coarse.high[n] = top + 14 * (1 - Math.exp(-over / 40));
  }
  // The dip of the beds, and where they show: both change slowly, so the coarse grid is enough for them.
  const slant = new Float32Array(half * across), clear = new Float32Array(half * across);
  for (let j = 0, n = 0; j < across; j++) for (let i = 0; i < half; i++, n++) if (coarse.lift[n]! > 0) {
    const r = radius(j, STEP * 2), a = i * STEP * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
    slant[n] = 4 * roll(x * 0.005, z * 0.005, 21) + 0.9 * roll(x * 0.035, z * 0.035, 22); clear[n] = smooth(-0.3, 0.25, roll(x * 0.0045 + 7, z * 0.0045, 23));
  }
  // The large valleys are there. Now again with every other place in between, for the spurs, gullies and beds of rock.
  const high = new Float32Array(I * J), lift = new Float32Array(I * J), dip = new Float32Array(I * J), layered = new Float32Array(I * J);
  for (let j = 0, n = 0; j < J; j++) for (let i = 0; i < I; i++, n++) {
    const a = (i >> 1) + (j >> 1) * half, b = ((i + 1) >> 1) % half + (j >> 1) * half, c = (i >> 1) + ((j + 1) >> 1) * half, d = ((i + 1) >> 1) % half + ((j + 1) >> 1) * half;
    const up = mean(coarse.lift, a, b, c, d); if (up <= 0) continue;
    const r = ring[j]!, x = cos[i]! * r, z = sin[i]! * r;
    lift[n] = up; dip[n] = mean(slant, a, b, c, d); layered[n] = mean(clear, a, b, c, d);
    high[n] = mean(coarse.high, a, b, c, d) + up * (7 * roll(x * 0.05, z * 0.05, 14) + 3 * roll(x * 0.13, z * 0.13, 15));
  }
  erode(high, lift, I, J, 3, 8, 0.13, (h, n) => { const bed = BEDS[Math.max(0, Math.floor(h * 0.13 + dip[n]!)) % BEDS.length]!; return (0.42 + 0.5 * smooth(6, 45, h)) * (1.45 + (bed - 1.45) * (0.15 + 0.65 * layered[n]!)); });
  return high;
}

/** What of the land can be seen from the course, with the light that reaches it. */
function shape() {
  const high = relief(), count = I * J, at = (i: number, j: number) => high[Math.max(0, Math.min(J - 1, j)) * I + (i & (I - 1))]!;
  const place = new Int32Array(count).fill(-1), from: number[] = [], parts = Array.from({ length: PARTS }, (): number[] => []), FOOT = 1.5;
  const X = new Float32Array(count), Z = new Float32Array(count); for (let j = 0, n = 0; j < J; j++) for (let i = 0; i < I; i++, n++) { X[n] = cos[i]! * ring[j]!; Z[n] = sin[i]! * ring[j]!; }
  // Nobody comes further than this from the middle of the course, or higher: faces that look away from all of that are left out.
  const WIDE = 175, UP = 40, put = (n: number) => { if (place[n]! < 0) { place[n] = from.length; from.push(n); } return place[n]!; };
  const seen = (a: number, b: number, c: number) => {
    const ax = X[a]!, ay = high[a]! - FOOT, az = Z[a]!, bx = X[b]!, by = high[b]! - FOOT, bz = Z[b]!, cx = X[c]!, cy = high[c]! - FOOT, cz = Z[c]!;
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (WIDE * Math.hypot(nx, nz) + ny * UP - nx * ax - ny * ay - nz * az > 0) parts[Math.floor(((a % I) * PARTS) / I)]!.push(put(a), put(b), put(c));
  };
  for (let j = 0; j < J - 1; j++) for (let i = 0; i < I; i++) {
    const a = j * I + i, b = j * I + ((i + 1) & (I - 1)), c = a + I, d = b + I; if (high[a]! < FOOT && high[b]! < FOOT && high[c]! < FOOT && high[d]! < FOOT) continue;
    // Cut across the way that bends least, so ridges stay sharp and are not cut into teeth.
    if (Math.abs(high[a]! - high[d]!) < Math.abs(high[b]! - high[c]!)) { seen(a, b, d); seen(a, d, c); } else { seen(a, b, c); seen(b, d, c); }
  }
  const spots = new Float32Array(from.length * 3), normals = new Float32Array(from.length * 3), light = new Uint8Array(from.length * 4), flat = Math.hypot(SUN[0], SUN[2]), sx = SUN[0] / flat, sz = SUN[2] / flat, climb = SUN[1] / flat;
  from.forEach((n, k) => {
    const i = n % I, j = (n - i) / I, r = ring[j]!, cell = r * STEP, here = high[n]!, out = (at(i, j + 1) - at(i, j - 1)) / 2, along = (at(i + 1, j) - at(i - 1, j)) / 2, c = cos[i]!, s = sin[i]!;
    const o = k * 3, q = k * 4; spots[o] = c * r; spots[o + 1] = here - FOOT; spots[o + 2] = s * r;
    const nx = -(out * c - along * s), nz = -(out * s + along * c), long = Math.hypot(nx, cell, nz); normals[o] = nx / long; normals[o + 1] = cell / long; normals[o + 2] = nz / long;
    // Shadows of other mountains: follow the way to the sun over the grid.
    let sun = 1, u = i, v = j, far = 0, step = 1.2;
    for (let hop = 0; hop < 20 && sun > 0; hop++, step *= 1.18) {
      const e = Math.round(u) & (I - 1), size = ring[Math.min(J - 1, Math.max(0, Math.round(v)))]! * STEP;
      u += (sz * cos[e]! - sx * sin[e]!) * step; v += (sx * cos[e]! + sz * sin[e]!) * step; far += step * size; if (v < 0 || v >= J - 1) break;
      sun = Math.min(sun, 0.5 + (here + far * climb - at(Math.round(u), Math.round(v))) / (1.5 + far * 0.05));
    }
    // Hollow or ridge, close by and in the large: snow lies in the one, and less light of the sky gets into the other.
    const around = (d: number) => (at(i + d, j) + at(i - d, j) + at(i, j + d) + at(i, j - d)) / 4 - here;
    light[q] = 255 * Math.max(0, sun); light[q + 1] = 255 * Math.max(0.25, Math.min(1, 0.92 - (around(9) / cell) * 0.06)); light[q + 2] = 255 * Math.max(0, Math.min(1, 0.5 + (around(2) / cell) * 0.55)); light[q + 3] = 255;
  });
  const position = new BufferAttribute(spots, 3), normal = new BufferAttribute(normals, 3), lit = new BufferAttribute(light, 4, true);
  return parts.filter((index) => index.length).map((index) => {
    const g = new BufferGeometry(), low = new Vector3(Infinity, Infinity, Infinity), up = new Vector3(-Infinity, -Infinity, -Infinity), p = new Vector3();
    g.setAttribute('position', position); g.setAttribute('normal', normal); g.setAttribute('light', lit); g.setIndex(index);
    // The corners are shared by all parts, so each part measures only its own.
    for (const n of index) { p.fromBufferAttribute(position, n); low.min(p); up.max(p); }
    g.boundingBox = new Box3(low, up); g.boundingSphere = g.boundingBox.getBoundingSphere(new Sphere()); return g;
  });
}

type Vec3 = Node<'vec3'>;
/** Sunlight that the other mountains hold back. It lies in the geometry, as the shadow map only covers the boats. */
class Lit extends PhysicalLightingModel {
  override direct(data: Parameters<PhysicalLightingModel['direct']>[0], builder: Parameters<PhysicalLightingModel['direct']>[1]) {
    super.direct({ ...data, lightColor: (data.lightColor as Vec3).mul(varying(attribute<'vec4'>('light', 'vec4')).x) }, builder);
  }
}
class Rock extends MeshStandardNodeMaterial { override setupLightingModel() { return new Lit(); } }

/** Beds of rock, gullies down the fall line, snow where it can lie, and the air in between. Ten samples, all of the slopes of the noise: their wrinkles look like ribs of rock from afar. */
function material(noise: Texture) {
  const m = new Rock({ metalness: 0 }); m.name = 'mountain'; m.fog = false;
  const world = positionWorld, wn = normalize(normalWorldGeometry).toVar(), light = varying(attribute<'vec4'>('light', 'vec4')).toVar(), folds = slopeOf(noise);
  // Seen from the side: x or z runs along the face, whichever it faces less.
  const side = smoothstep(0.35, 0.65, abs(wn.x).div(abs(wn.x).add(abs(wn.z)).add(1e-4))).toVar();
  const large = texture(folds, world.xz.mul(0.0045)).r.toVar(), patch = texture(folds, world.xz.mul(0.037)).r.toVar();
  const face = (map: Texture, along: number, up: number, bend: Node<'float'>) => { const y = world.y.mul(up).add(bend); return mix(texture(map, vec2(world.x.mul(along), y)), texture(map, vec2(world.z.mul(along).add(0.37), y)), side); };
  const beds = face(folds, 0.006, 0.05, large.mul(0.16)).r.toVar(), ribs = face(folds, 0.034, 0.007, patch.mul(0.03)).r.toVar();
  // Dark dolerite and paler, warmer beds; ribs and gullies that run down through them.
  const warm = mix(vec3(0.055, 0.053, 0.054), vec3(0.165, 0.145, 0.126), smoothstep(0.36, 0.62, beds.mul(0.7).add(large.mul(0.3))));
  const rock = warm.mul(ribs.mul(1.5).add(0.3)).mul(light.z.mul(-0.7).add(1.35));
  // Snow lies on ledges, in gullies and on what is not steep; wind and sun take it from ribs and from the side of the sun.
  const lies = wn.y.sub(0.7).add(light.z.sub(0.5).mul(0.55)).add(beds.sub(0.5).mul(0.42)).add(ribs.sub(0.5).mul(-0.42)).add(patch.sub(0.5).mul(0.3)).add(smoothstep(20, 130, world.y).mul(0.06)).sub(dot(wn, vec3(...SUN)).mul(0.05)).toVar();
  const cover = max(smoothstep(-0.035, 0.05, lies), smoothstep(-0.3, 0, lies).mul(0.2)).toVar();
  m.colorNode = mix(rock, vec3(0.8, 0.85, 0.9), cover);
  m.roughnessNode = float(0.92);
  m.aoNode = light.y;
  // Relief finer than the grid. On a face it runs with the ribs and the beds; the slopes of the pictures are along and up.
  const lean = (at: Node<'vec4'>) => at.rg.mul(2).sub(1.004), rib = lean(face(folds, 0.034, 0.007, patch.mul(0.03)) as Node<'vec4'>), bed = lean(face(folds, 0.006, 0.05, large.mul(0.16)) as Node<'vec4'>);
  const across = rib.x.mul(1.1).add(bed.x.mul(0.2)), tilt = vec3(across.mul(side.oneMinus()), bed.y.mul(-0.8), across.mul(side)).mul(mix(1, 0.22, cover)).toVar();
  const v = cameraViewMatrix.mul(vec4(tilt, 0)).xyz.toVar();
  m.normalNode = normalize(normalView.sub(v.sub(normalView.mul(dot(v, normalView)))));
  // The air takes the colour of the sky low in the same direction, and is thickest down at the sea, so the foot fades out behind the pack ice.
  const way = world.sub(cameraPosition).toVar(), far = length(way).toVar(), sun = max(dot(way.div(far), normalize(vec3(...SUN))), 0);
  const sky = vec3(0.5, 0.62, 0.73).add(vec3(1, 0.66, 0.36).mul(pow(sun, 7).mul(0.24))), thick = far.mul(mix(0.0019, 0.00118, smoothstep(0, 95, world.y)));
  m.outputNode = vec4(shownOf(mix(output.rgb as Vec3, sky, exp(thick.mul(thick).negate()).oneMinus()) as Vec3), 1);
  return m;
}

let made: BufferGeometry[] | null = null;
/** The mountains, made once and used by every course. */
export function mountains(noise: Texture) { const all = new Group(), m = material(noise); all.name = 'mountains'; for (const g of made ??= shape()) all.add(new Mesh(g, m)); return all; }
