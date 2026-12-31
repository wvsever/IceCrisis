/** The things that only a snow scooter course has. Each looks along +z and stands on the ground at a height of 0, unless it is built in place. */
import { SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { bar, block, chance, faces, GALV, IRON, Kit, lathe, letters, mix, OLD, ring, rod, ROPE, rope, shade, sheet, slab, SNOW, TAR, tint, v } from '../../../../../arctic-engine/built/kit.ts';
import type { Own } from './plan.ts';

export const ORANGE = 0xf0530f, BLUE = 0x17506f, WHITE = 0xe6e8e4, RED = 0xc01f1a, BAMBOO = 0xb0965c;
const DRY = 9;
export type Height = (x: number, z: number) => number;

/** A hut on runners for fishing through the ice. */
function icehut(n: number) {
  const kit = new Kit(), c = [0x8c2b22, 0x2f6a68, 0xb47d2a, 0x34536e, 0xcfcabb][n % 5]!, W = 1.05, D = 0.95, H = 1.95, y0 = 0.3, random = chance(n + 300), tone = () => shade(c, 0.88 + random() * 0.24);
  for (const s of [1, -1]) kit.add('timber', slab(0.1, 0.16, 2.7, s * 0.8, 0.12, 0, TAR), bar(0.1, 0.12, v(s * 0.8, 0.1, 1.34), v(s * 0.8, 0.32, 1.66), TAR)); kit.add('timber', slab(W * 2, 0.1, D * 2, 0, 0.25, 0, OLD));
  // Walls of upright boards; the front has the door, one side a window.
  for (const [x, z, long, turn] of [[0, -D, W, 0], [W, 0, D, 1], [-W, 0, D, 1], [0, D, W, 0]] as const) { const m = Math.round(long * 2 / 0.19), p = (long * 2) / m; for (let k = 0; k < m; k++) { const a = -long + (k + 0.5) * p; kit.add('paint', slab(turn ? 0.045 : p - 0.012, H - (turn ? 0 : 0.02), turn ? p - 0.012 : 0.045, x + (turn ? 0 : a), y0 + H / 2, z + (turn ? a : 0), tone())); } }
  kit.add('paint', slab(0.72, 1.66, 0.04, -0.2, y0 + 0.86, D + 0.04, shade(c, 0.6))); for (const [x, y, w, h] of [[-0.2, y0 + 1.72, 0.86, 0.08], [-0.6, y0 + 0.86, 0.08, 1.66], [0.2, y0 + 0.86, 0.08, 1.66]] as const) kit.add('paint', slab(w, h, 0.05, x, y, D + 0.05, WHITE)); kit.add('steel', slab(0.03, 0.14, 0.05, 0.08, y0 + 0.9, D + 0.09, GALV));
  for (const s of [1, -1]) { kit.windows([v(s * (W + 0.03), y0 + 0.95, s * 0.3), v(s * (W + 0.03), y0 + 0.95, -s * 0.3), v(s * (W + 0.03), y0 + 1.5, -s * 0.3), v(s * (W + 0.03), y0 + 1.5, s * 0.3)], 1, 0.02, WHITE); }
  // A low gable with felt, snow on both halves, and a pipe that is warm.
  const e = 0.2, top = y0 + H, up = 0.42; for (const s of [1, -1]) { const lean = Math.atan2(up, W + e), long = Math.hypot(W + e, up); kit.add('paint', slab(long, 0.05, D * 2 + 0.36, s * (W + e) / 2, top + up / 2 + 0.03, 0, 0x3b3f42, [0, 0, -s * lean]), block(long * 0.96, 0.15 + random() * 0.07, D * 2 + 0.3, s * (W + e) / 2 * 1.01, top + up / 2 + 0.13, 0, SNOW, 0.07, [0, 0, -s * lean])); }
  for (const s of [1, -1]) kit.add('paint', faces([[v(-s * W, top - 0.02, s * D), v(s * W, top - 0.02, s * D), v(0, top + up * 0.86, s * D), v(0, top + up * 0.86, s * D)]], tone()));
  kit.add('steel', rod(0.06, v(0.55, top - 0.1, -0.45), v(0.55, top + 0.95, -0.45), 0x3a3d3f, 9)); kit.add('steel', lathe([[0.11, 0], [0.11, 0.05], [0, 0.12]], 10, 0x2c2f31, 0.55, top + 0.95, -0.45));
  // A drift against the side away from the sun, and the number that the village gave it.
  kit.snow(-W - 0.18, 0, 0, 0.95, 2.2, 0.4, n); kit.add('plain', letters(String(n + 3), 0.34, WHITE, (u, w) => v(0.66 + u, y0 + 1.4 + w, D + 0.028), 0.2)); return kit.root(DRY, n * 3);
}
function sled(n: number) {
  const kit = new Kit(), W = 0x9a7a4e; for (const s of [1, -1]) { kit.add('timber', slab(0.05, 0.07, 2.5, s * 0.34, 0.06, -0.1, W), bar(0.05, 0.06, v(s * 0.34, 0.06, 1.14), v(s * 0.3, 0.42, 1.55), W)); for (const z of [-1.2, -0.55, 0.1, 0.75]) kit.add('timber', slab(0.05, 0.26, 0.05, s * 0.33, 0.2, z, W)); kit.add('timber', rod(0.022, v(s * 0.32, 0.36, -1.2), v(s * 0.3, 0.98, -1.55), W, 6)); }
  for (let k = 0; k < 5; k++) kit.add('timber', slab(0.12, 0.025, 2.3, -0.29 + k * 0.145, 0.35, -0.15, shade(W, 0.85 + (k % 3) * 0.12))); kit.add('timber', rod(0.024, v(-0.31, 0.98, -1.55), v(0.31, 0.98, -1.55), W, 6), rod(0.026, v(-0.31, 0.42, 1.55), v(0.31, 0.42, 1.55), W, 6));
  if (n % 2) { for (let k = 0; k < 7; k++) kit.add('timber', rod(0.075, v(-0.2 + (k % 4) * 0.14, 0.44 + Math.floor(k / 4) * 0.13, -1.05), v(-0.2 + (k % 4) * 0.14, 0.44 + Math.floor(k / 4) * 0.13, 0.55), shade(0x9a8a70, 0.8 + (k % 3) * 0.15), 7, 0.07, true)); }
  else { kit.add('plain', block(0.56, 0.3, 0.7, 0, 0.53, -0.7, 0x2d5f7d, 0.05), block(0.6, 0.24, 0.9, 0, 0.49, 0.3, 0x8b5b33, 0.1)); for (const z of [-0.5, 0.1, 0.5]) kit.add('plain', slab(0.62, 0.02, 0.04, 0, 0.63, z, ROPE)); } kit.snow(0, n % 2 ? 0.66 : 0.6, 0.2, 0.5, 0.8, 0.05, n); return kit.root(DRY, n * 5);
}
/** Instruments on a mast with stays, and the white box with slats that every weather station has. */
function weather() {
  const kit = new Kit(), H = 6.4; kit.add('steel', rod(0.05, v(-0.6, -0.8, 0), v(-0.6, H, 0), 0xa9b0b3, 8, 0.035), slab(1.5, 0.05, 0.05, -0.6, H - 0.4, 0, 0xa9b0b3), rod(0.02, v(-0.6, H, 0), v(-0.6, H + 0.9, 0), 0xa9b0b3, 5));
  for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.6; kit.add('steel', rope(v(-0.6 + Math.cos(a) * 2, -0.1, Math.sin(a) * 2), v(-0.6, H * 0.8, 0), 0.03, 0.01, 0x2b2f32, 4, 3)); kit.add('timber', rod(0.05, v(-0.6 + Math.cos(a) * 2.05, -0.7, Math.sin(a) * 2.05), v(-0.6 + Math.cos(a) * 1.98, 0.25, Math.sin(a) * 1.98), OLD, 6)); }
  for (const [x, k] of [[-1.3, 0], [0.1, 1]] as const) { kit.add('steel', rod(0.02, v(x, H - 0.4, 0), v(x, H, 0), GALV, 5)); if (k) for (let c = 0; c < 3; c++) { const a = c * 2.094; kit.add('plain', rod(0.01, v(x, H, 0), v(x + Math.cos(a) * 0.2, H, Math.sin(a) * 0.2), IRON, 4), tint(new SphereGeometry(0.06, 8, 6).translate(x + Math.cos(a) * 0.22, H, Math.sin(a) * 0.22), 0x22272a)); } else kit.add('plain', slab(0.02, 0.16, 0.3, x, H + 0.04, -0.18, 0xd8483a), rod(0.012, v(x, H + 0.04, -0.2), v(x, H + 0.04, 0.3), IRON, 4)); }
  for (const x of [0.55, 1.15]) for (const z of [-0.3, 0.3]) kit.add('timber', slab(0.07, 2.1, 0.07, x, 0.35, z, WHITE)); for (let k = 0; k < 6; k++) kit.add('timber', slab(0.8, 0.09, 0.74, 0.85, 1.5 + k * 0.115, 0, k % 2 ? 0xc9ccca : WHITE)); kit.add('timber', slab(0.96, 0.05, 0.9, 0.85, 2.19, 0, WHITE)); kit.snow(0.85, 2.21, 0, 0.9, 0.84, 0.16, 3);
  kit.add('paint', block(0.4, 0.55, 0.2, -0.6, 1.4, 0.14, 0xb9beb9, 0.02), slab(0.75, 0.03, 0.5, -0.6, 2.5, 0.25, 0x15202e, [0.75, 0, 0])); return kit.root(DRY);
}
/** The tower of a small wind generator. What turns is made by `rotor`. */
export const HUB = 9.6;
function wind() { const kit = new Kit(); kit.add('concrete', block(1.5, 1.4, 1.5, 0, -0.45, 0, 0x96958e, 0.05)); kit.add('paint', rod(0.17, v(0, 0.2, 0), v(0, HUB, 0), 0xd3d6d3, 14, 0.09), lathe([[0.3, 0], [0.3, 0.05], [0.18, 0.09]], 14, 0xb4b8b6, 0, 0.25, 0), slab(0.5, 0.7, 0.3, 0, 1.25, 0.24, 0x8c9496)); kit.snow(0, 0.25, 0, 1.4, 1.4, 0.16, 2); return kit.root(DRY); }
/** Three blades and the hub, around z, with the vane and the housing left to stand still. */
export function rotor() {
  const parts: BufferGeometry[] = [lathe([[0, 0.28], [0.1, 0.2], [0.15, 0], [0.13, -0.1]], 12, 0xdcdedb).rotateX(Math.PI / 2)];
  for (let k = 0; k < 3; k++) parts.push(sheet((u, w) => { const r = 0.12 + u * 1.75, c = mix(0.24, 0.07, u), a = mix(0.5, 0.08, u), x = (w - 0.35) * c; return v(x * Math.cos(a), r, x * Math.sin(a) + 0.02 * Math.sin(w * Math.PI)); }, 8, 3, k ? 0xe4e6e3 : 0xe05a20).rotateZ(k * 2.0944)); return parts;
}
export function nacelle() { const kit = new Kit(); kit.add('paint', block(0.26, 0.3, 0.9, 0, HUB + 0.1, -0.35, 0xdcdedb, 0.08), rod(0.03, v(0, HUB + 0.12, -0.7), v(0, HUB + 0.16, -1.9), 0xb4b8b6, 6), slab(0.03, 0.62, 0.7, 0, HUB + 0.25, -2.05, 0xe05a20)); return kit; }
/** Two posts for the boards with names; the antlers of a reindeer hang on them. */
function signpost(n: number) {
  const kit = new Kit(); kit.add('timber', rod(0.085, v(0, -0.9, 0), v(0.02, 3.15, 0), 0x6d573d, 9, 0.07)); kit.snow(0.02, 3.15, 0, 0.2, 0.2, 0.1, n); kit.add('timber', slab(0.16, 0.2, 0.05, 0, 2.86, 0.09, 0x5a4730)); antlers(kit, 0, 2.86, 0.14); return kit.root(DRY, n * 4);
}
/** A pair of antlers on a wall that looks along +z. */
function antlers(kit: Kit, x: number, y: number, z: number, size = 1) {
  const C = 0xb9a88a, p = (s: number, a: number, b: number, c: number) => v(x + s * a * size, y + b * size, z + c * size);
  for (const s of [1, -1]) { const stem = [p(s, 0.05, 0, 0), p(s, 0.22, 0.12, 0.08), p(s, 0.4, 0.34, 0.06), p(s, 0.42, 0.62, 0.12), p(s, 0.3, 0.86, 0.2)]; for (let k = 1; k < stem.length; k++) kit.add('plain', rod((0.026 - k * 0.003) * size, stem[k - 1]!, stem[k]!, C, 6, (0.024 - k * 0.003) * size)); for (const [k, a, b, c] of [[1, 0.2, 0.2, 0.32], [2, 0.56, 0.44, 0.1], [3, 0.58, 0.76, 0.1], [3, 0.5, 0.84, 0.2], [4, 0.38, 1.02, 0.24]] as const) kit.add('plain', rod(0.014 * size, stem[k]!, p(s, a, b, c), C, 5, 0.006 * size)); }
  kit.add('plain', block(0.12 * size, 0.2 * size, 0.06 * size, x, y - 0.05 * size, z, 0xcfc4ae, 0.02 * size));
}
export const TRAILGEAR: Partial<Record<Own, (n: number) => Kit>> = { icehut, sled, weather, wind, signpost };

/** The gate over the start: two towers of aluminium lattice on their own ground, and a beam between them. `low` is the ground at the left leg (+x) and at the right one, `beam` the underside of the beam. */
export function gate(half: number, low: readonly [number, number], beam: number, light: Kit) {
  const kit = new Kit(), C = 0xaeb5b8, r = 0.32, add = (...g: BufferGeometry[]) => light.add('steel', ...g), corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const, top = beam + r * 2;
  for (const [k, s] of [[0, 1], [1, -1]] as const) {
    const y = low[k], X = s * half, n = Math.round((top - y) / 0.8), h = (top - y) / n;
    corners.forEach(([a, b], i) => { const [c, d] = corners[(i + 1) % 4]!; add(rod(0.032, v(X + a * r, y - 0.3, b * r), v(X + a * r, top, b * r), C, 7)); for (let m = 0; m < n; m++) { const p = m % 2; add(rod(0.014, v(X + (p ? a : c) * r, y + m * h, (p ? b : d) * r), v(X + (p ? c : a) * r, y + (m + 1) * h, (p ? d : b) * r), C, 4)); if (m % 2 === 0) add(rod(0.014, v(X + a * r, y + m * h, b * r), v(X + c * r, y + m * h, d * r), C, 4)); } });
    // Blocks of concrete hold the feet, with stays out to two more.
    kit.add('concrete', block(1.9, 0.7, 1.9, X, y + 0.05, 0, 0x96958e, 0.06)); kit.snow(X + s * 0.3, y + 0.4, 0, 1.2, 1.7, 0.16, k + 1);
    for (const z of [3.6, -3.6]) { light.add('steel', rope(v(X + s * r, top - 0.2, Math.sign(z) * r), v(X + s * 2.2, y + 0.45, z), 0.06, 0.012, 0x2b2f32, 6, 4)); kit.add('concrete', block(0.8, 0.9, 0.8, X + s * 2.2, y + 0.05, z, 0x96958e, 0.05)); }
    kit.add('steel', slab(0.9, 0.05, 0.9, X, top + 0.03, 0, 0x8b9396)); kit.snow(X, top + 0.05, 0, 0.8, 0.8, 0.12, k + 5);
  }
  // The sun is half a degree wide: from up here the shadows of tubes this thin are gone before they reach the snow. So the beam, the lattice of the towers and the stays go to `light`, which throws none.
  const n = 38, w = (half * 2 - r * 2) / n; for (const [y, z] of [[beam, r], [beam, -r], [top, r], [top, -r]] as const) light.add('steel', rod(0.032, v(-half + r, y, z), v(half - r, y, z), C, 7));
  for (let k = 0; k < n; k++) { const a = -half + r + k * w, b = a + w, p = k % 2; for (const z of [r, -r]) light.add('steel', rod(0.014, v(a, p ? top : beam, z), v(b, p ? beam : top, z), C, 4)); for (const y of [beam, top]) light.add('steel', rod(0.014, v(a, y, p ? r : -r), v(b, y, p ? -r : r), C, 4)); if (!p) for (const z of [r, -r]) light.add('steel', rod(0.014, v(a, beam, z), v(a, top, z), C, 4)); }
  for (let k = 0; k < 6; k++) light.snow(-11.5 + k * 4.6, top + 0.03, (k % 2 ? 1 : -1) * r, 2.6 + (k % 3), 0.13, 0.05, k); for (let x = -10.4; x <= 10.41; x += 2.6) light.add('plain', rod(0.014, v(x, beam, 0), v(x, beam - 0.2, 0), 0xe9e7dd, 4));
  // Lamps that look down on the line, and two horns.
  for (const x of [-9, -3, 3, 9]) for (const z of [1, -1]) kit.add('paint', block(0.42, 0.3, 0.16, x, beam + 0.1, z * (r + 0.16), 0x23282b, 0.03, [z * 0.5, 0, 0])), kit.add('plain', slab(0.34, 0.22, 0.02, x, beam + 0.075, z * (r + 0.25), 0xf5efdc, [z * 0.5, 0, 0]));
  return kit.root(DRY);
}
/** A fence of laths on wires along the ground, with the drift that it has caught. */
export function fence(ax: number, az: number, bx: number, bz: number, height: Height, seed: number) {
  const kit = new Kit(), long = Math.hypot(bx - ax, bz - az), n = Math.round(long / 0.17), random = chance(seed + 500), turn = Math.atan2(-(bz - az), bx - ax), at = (t: number, y = 0) => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; return v(x, height(x, z) + y, z); };
  for (let k = 0; k <= n; k++) { if (random() < 0.05) continue; const p = at(k / n), high = 1.25 + random() * 0.08; kit.add('timber', slab(0.055, high, 0.014, p.x, p.y + high / 2 + 0.06, p.z, shade(0xa1865d, 0.75 + random() * 0.4), [(random() - 0.5) * 0.06, turn, (random() - 0.5) * 0.09])); }
  const m = Math.max(2, Math.round(long / 2.6)); for (let k = 0; k <= m; k++) { const p = at(k / m); kit.add('timber', rod(0.05, p.clone().add(v(0, -0.7, 0)), p.clone().add(v((random() - 0.5) * 0.12, 1.5, (random() - 0.5) * 0.12)), OLD, 7, 0.042, true)); if (k) for (const y of [0.4, 1.05]) { const q = at((k - 1) / m, y); kit.add('plain', rod(0.007, q, at(k / m, y), 0x3a3d3f, 3)); } } return kit.root(DRY, seed * 7);
}
/** Poles with two arms for the power, and the wires between them, which go to `thin`. */
export function power(line: readonly (readonly [number, number])[], height: Height, thin: Kit) {
  const kit = new Kit(), tops: Vector3[][] = [];
  line.forEach(([x, z], n) => {
    const a = line[Math.max(0, n - 1)]!, b = line[Math.min(line.length - 1, n + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ox = -(b[1] - a[1]) / l, oz = (b[0] - a[0]) / l, y = height(x, z), H = 8.4, turn = Math.atan2(-oz, ox), lean = 0.12 * Math.sin(n * 2.3);
    const pole = new Kit(); pole.add('timber', rod(0.14, v(x, y - 1.2, z), v(x + lean, y + H, z), 0x5d4a38, 10, 0.1, true), slab(1.9, 0.12, 0.1, x + lean, y + H - 0.55, z, 0x54432f, [0, turn, 0]), bar(0.05, 0.05, v(x + lean, y + H - 1.2, z), v(x + lean + ox * 0.6, y + H - 0.6, z + oz * 0.6), IRON), bar(0.05, 0.05, v(x + lean, y + H - 1.2, z), v(x + lean - ox * 0.6, y + H - 0.6, z - oz * 0.6), IRON)); pole.snow(x + lean, y + H, z, 0.24, 0.24, 0.13, n);
    const own = [-0.85, 0.85, 0].map((k) => { const p = v(x + lean + ox * k, y + (k ? H - 0.48 : H + 0.05), z + oz * k); pole.add('plain', lathe([[0.02, 0], [0.05, 0.04], [0.035, 0.08], [0.055, 0.12], [0.03, 0.17], [0, 0.18]], 8, 0x6b7f78, p.x, p.y, p.z)); return p.add(v(0, 0.13, 0)); }); if (n % 3 === 1) pole.add('paint', lathe([[0, 0], [0.28, 0], [0.3, 0.06], [0.3, 0.75], [0.26, 0.86], [0, 0.88]], 14, 0x7f8a8b, x + lean + ox * 0.45, y + H - 2.3, z + oz * 0.45));
    tops.push(own); kit.join(pole.root(DRY, n * 9)); });
  for (let n = 1; n < tops.length; n++) for (let k = 0; k < 3; k++) { const a = tops[n - 1]![k]!, b = tops[n]![k]!; thin.add('plain', rope(a, b, a.distanceTo(b) * 0.028, 0.016, 0x24282b, 10, 3)); }
  return kit;
}
/** A hole in the ice with what one needs beside it. `x`, `y`, `z` is its middle on the ice. */
export function hole(x: number, y: number, z: number, n: number) {
  const kit = new Kit(), random = chance(n + 700), a = random() * 6.3; kit.add('glass', lathe([[0.17, 0], [0, 0.002]], 18, 0x0a1216, x, y + 0.035, z));
  kit.add('plain', sheet((u, w) => { const t = u * Math.PI * 2, r = mix(0.165, 0.62 + 0.13 * Math.sin(t * 3 + n), w); return v(x + Math.cos(t) * r, y - 0.03 + (0.05 + 0.13 * Math.sin(Math.min(1, w * 1.5) * Math.PI)) * (0.8 + 0.3 * Math.sin(t * 5 + n * 2)), z + Math.sin(t) * r); }, 20, 5, 0xd5e2ea, true));
  const p = (r: number, b: number, h: number) => v(x + Math.cos(a + b) * r, y + h, z + Math.sin(a + b) * r); kit.add('timber', rod(0.022, p(0.4, 0, 0), p(0.12, 0, 0.62), 0x9a7a4e, 5), rod(0.012, p(0.12, 0, 0.62), p(-0.06, 0, 0.74), 0x9a7a4e, 4)); kit.add('plain', rod(0.004, p(-0.06, 0, 0.74), v(x, y, z), 0x20262a, 3));
  if (n % 2) kit.add('plain', lathe([[0.13, 0], [0.16, 0.3], [0.15, 0.3], [0.12, 0.03], [0, 0.03]], 14, [0x2d5f7d, 0xb9552a, 0xd8d6cc][n % 3]!, p(0.95, 0.9, 0).x, y + 0.02, p(0.95, 0.9, 0).z)); const s = p(1.0, -0.4, 0); kit.add('timber', slab(0.42, 0.04, 0.32, s.x, y + 0.42, s.z, 0x8b6b42, [0, a, 0])); for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) kit.add('timber', rod(0.016, v(s.x + i * 0.17, y - 0.02, s.z + j * 0.13), v(s.x + i * 0.12, y + 0.42, s.z + j * 0.09), 0x8b6b42, 4));
  return kit.root(DRY, n);
}
/** A pole beside the trail for the line with the fish, with two stays outwards. `out` is the way away from the trail. */
export function hangpole(foot: Vector3, top: Vector3, out: Vector3, thin: Kit) {
  const kit = new Kit(), side = v(-out.z, 0, out.x), up = top.clone().add(v(0, 0.35, 0)), L = up.y - foot.y, at = (h: number) => foot.clone().lerp(up, h / L); kit.add('timber', rod(0.1, foot.clone().add(v(0, -0.9, 0)), up, 0x86694a, 10, 0.065, true));
  // Bands of orange and white, so that the pole is seen before the line is.
  for (let k = 0; k < 4; k++) kit.add('plain', rod(0.107 - k * 0.004, at(L * 0.42 + k * 0.42), at(L * 0.42 + (k + 1) * 0.42), k % 2 ? WHITE : ORANGE, 10, 0.103 - k * 0.004)); kit.add('steel', ring(0.075, 0.016, GALV, 10, 5).translate(top.x, top.y, top.z));
  for (const s of [1, -1]) { const p = foot.clone().addScaledVector(out, 1.9).addScaledVector(side, s * 1.5); thin.add('plain', rope(top, p.clone().add(v(0, 0.15, 0)), 0.05, 0.011, 0xcabf9c, 4, 4)); kit.add('timber', rod(0.045, p.clone().add(v(0, -0.6, 0)), p.clone().add(v(0, 0.3, 0)), OLD, 6, 0.04, true)); } return kit.root(DRY, foot.x);
}
/** A pole that shows the way, 1.7 metres over the snow: a cane with an orange top and two bands that shine. */
export function marker() { const y = (a: number) => v(0, a, 0); return [rod(0.03, y(-0.5), y(1.0), BAMBOO, 7, 0.028), rod(0.034, y(1.0), y(1.72), ORANGE, 7, 0.032, true), rod(0.037, y(1.36), y(1.48), 0xf4f7f8, 7, 0.037), rod(0.031, y(0.42), y(0.46), 0x7d6637, 7, 0.031), rod(0.031, y(0.8), y(0.84), 0x7d6637, 7, 0.031)]; }
/** A flagpole; its flag moves and is made elsewhere. */
export function flagpole() { const kit = new Kit(); kit.add('concrete', block(0.7, 0.8, 0.7, 0, -0.05, 0, 0x96958e, 0.05)); kit.add('paint', rod(0.07, v(0, 0.3, 0), v(0, 8, 0), 0xdfe0db, 10, 0.04)); kit.add('plain', tint(new SphereGeometry(0.09, 10, 8).translate(0, 8.05, 0), 0xc19a3a), rod(0.008, v(0.07, 1.2, 0), v(0.06, 7.9, 0), 0xdad8ce, 4)); kit.snow(0, 0.35, 0, 0.7, 0.7, 0.12, 4); return kit.root(DRY); }
/** What carries the anchors and the hut of the mast where the ground falls away under them. */
export function mastfeet() { const kit = new Kit(); for (let n = 0; n < 3; n++) { const a = (n * Math.PI * 2) / 3 + 0.5; kit.add('concrete', block(0.9, 3, 0.9, Math.cos(a) * 8, -1.55, Math.sin(a) * 5.5, 0x8b8a83, 0.05)); } kit.add('concrete', block(2.9, 3, 3.2, 0, -1.42, 3.4, 0x8b8a83, 0.05), block(2.9, 2.6, 2.9, 0, -1.6, 0, 0x8b8a83, 0.05)); return kit.root(DRY); }
