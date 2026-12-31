/** What stands on the quays and shores of the harbour, and the jetties. Each thing looks along +z and stands on the ground, or floats, at a height of 0. `n` counts things of a kind, so no two need to be alike. */
import { Matrix4, type BufferGeometry, type Vector3 } from 'three';
import { bar, block, chance, dim, faces, GALV, IRON, Kit, lathe, letters, mix, OLD, ring, rod, shade, sheet, slab, solid, TAR, tint, v } from '../../../../arctic-engine/built/kit.ts';
import { DRY, tub, pot, coil, barrel, SHORE } from '../../../../arctic-engine/built/gear.ts';
import { bollard } from './quays.ts';
import type { Thing } from './harbour-plan.ts';
import { boat, trawler } from './vessels.ts';

type Four = readonly [Vector3, Vector3, Vector3, Vector3];
/** A freight container of twenty feet, along z, with its doors towards +z. */
function container(colour: number, n: number, snow: boolean) {
  const kit = new Kit(), random = chance(n + 11), W = 1.22, H = 2.59, L = 3.03, dark = shade(colour, 0.72), list: Four[] = [];
  // Folded plates, set back between the rails.
  const fold = (many: number, long: number, put: (a: number, out: number, y: number) => Vector3, y0: number, y1: number) => { const p = long / many, out = 0.042; for (let k = 0; k < many; k++) { const x = -long / 2 + k * p; for (const [a, b, c, d] of [[0, 0, 0.3, 0], [0.3, 0, 0.5, out], [0.5, out, 0.8, out], [0.8, out, 1, 0]] as const) list.push([put(x + a * p, b, y0), put(x + c * p, d, y0), put(x + c * p, d, y1), put(x + a * p, b, y1)]); } };
  for (const s of [1, -1]) fold(20, 5.8, (a, out, y) => v(s * (W - 0.055 + out), y, -s * a), 0.16, H - 0.1); fold(8, 2.2, (a, out, y) => v(-a, y, -(L - 0.06 + out)), 0.16, H - 0.12); kit.add('paint', dim(faces(list, colour), (x, _, z) => (Math.abs(x) < W - 0.03 && Math.abs(z) < L - 0.04 ? 0.8 : 1.04)));
  kit.add('paint', slab(W * 2 - 0.1, 0.04, L * 2 - 0.1, 0, H - 0.05, 0, colour), slab(W * 2 - 0.1, 0.05, L * 2 - 0.1, 0, 0.14, 0, dark));
  for (const s of [1, -1]) {
    kit.add('paint', slab(0.07, 0.16, 5.8, s * (W - 0.035), 0.09, 0, dark), slab(0.07, 0.1, 5.8, s * (W - 0.035), H - 0.06, 0, shade(colour, 0.92))); for (const z of [-1, 1]) kit.add('plain', slab(0.012, 0.1, 0.34, s * W, 0.09, z, 0x121415));
    for (const e of [1, -1]) { kit.add('paint', slab(0.15, H - 0.2, 0.15, s * (W - 0.075), H / 2, e * (L - 0.075), shade(colour, 0.92))); for (const y of [0.06, H - 0.06]) { kit.add('steel', slab(0.18, 0.13, 0.2, s * (W - 0.086), y, e * (L - 0.096), shade(colour, 0.6))); kit.add('plain', slab(0.012, 0.06, 0.09, s * (W + 0.002), y, e * (L - 0.1), 0x0f1112), slab(0.08, 0.06, 0.012, s * (W - 0.09), y, e * (L + 0.002), 0x0f1112)); } }
    kit.add('paint', slab(2.2, 0.14, 0.12, 0, 0.09, s * (L - 0.07), dark), slab(2.2, 0.12, 0.12, 0, H - 0.07, s * (L - 0.07), shade(colour, 0.92)));
    // One leaf of the door: panel, rubber, bars with their guides and handles, hinges.
    kit.add('paint', slab(1.03, 2.24, 0.05, s * 0.53, 1.31, L - 0.06, colour)); for (const y of [0.55, 1.06, 1.57, 2.08]) kit.add('paint', slab(0.94, 0.17, 0.02, s * 0.53, y, L - 0.03, shade(colour, 1.05))); kit.add('plain', slab(0.02, 2.24, 0.03, s * 0.014, 1.31, L - 0.03, 0x151718), slab(1.06, 0.02, 0.03, s * 0.53, 2.44, L - 0.03, 0x151718));
    for (const x of [0.24, 0.8]) { kit.add('steel', rod(0.021, v(s * x, 0.12, L + 0.012), v(s * x, H - 0.09, L + 0.012), 0xa6acad, 6)); for (const y of [0.2, 0.8, 1.75, 2.38]) kit.add('steel', slab(0.12, 0.06, 0.05, s * x, y, L, 0x8d9395)); kit.add('steel', slab(0.36, 0.035, 0.025, s * (x + 0.13), x < 0.5 ? 1.12 : 1.28, L + 0.035, 0xa6acad)); } for (const y of [0.4, 0.95, 1.6, 2.2]) kit.add('steel', slab(0.09, 0.12, 0.05, s * 1.08, y, L - 0.02, shade(colour, 0.7)));
  }
  // Numbers on doors, sides and back.
  const code = 'ICRU' + '-' + String(100000 + Math.floor(random() * 899999)), white = colour === 0xc4c5bf ? 0x33424d : 0xd6d4ca;
  kit.add('plain', letters(code, 0.12, white, (u, w) => v(0.56 + u * 0.72, 2.16 + w, L + 0.004), 0.2)); for (const s of [1, -1]) kit.add('plain', letters(code, 0.15, white, (u, w) => v(s * (W - 0.008), 2.16 + w, -s * (1.75 + u)), 0.2));
  if (n % 3 !== 1) { const name = ['NORLINE', 'ARCTIC', 'POLAR SEA'][n % 5 % 3]!; for (const s of [1, -1]) kit.add('plain', letters(name, 0.62, white, (u, w) => v(s * (W - 0.008), 1.05 + w, -s * (u - 0.5)), 0.2)); }
  if (snow) kit.snow(0, H - 0.03, 0, 2.36, 5.98, 0.17, n);
  return kit.root(DRY, n * 11);
}
/** Oxide red, blue, green, grey and ochre as they come. */
const PAINTS = [0x7b2f25, 0x2b4a6e, 0x35574a, 0xc4c5bf, 0xa9562a, 0x66302a, 0x3f6480, 0x8a7a48, 0x545c60] as const;
function stack(n: number) {
  const kit = new Kit(), colours = [[0, 3, 1, 4], [5, 6, 8, 0], [2, 0, 3, 1], [1, 5, 7, 6]][n % 4]!, ends = [[1, -1, 1, -1], [-1, 1, -1, 1], [1, 1, -1, 1], [-1, -1, 1, 1]][n % 4]!;
  [[-1.29, 0], [1.29, 0], [-1.29, 1], [1.29, 1]].forEach(([x, up], k) => { const c = container(PAINTS[colours[k]!]!, n * 4 + k, up === 1); for (const list of c.parts.values()) for (const g of list) g.rotateY(ends[k]! > 0 ? 0 : Math.PI).translate(x! + (up ? 0.03 * Math.sin(n * 3 + k) : 0), 0.06 + up! * 2.6, 0.07 * Math.sin(n * 5 + k * 2)); kit.join(c); });
  for (const x of [-2.2, -0.4, 0.4, 2.2]) kit.add('timber', slab(0.24, 0.3, 5.6, x, -0.08, 0, TAR)); return kit.root(DRY);
}

/** Boards on piles: `wide` along x and from z0 to z1, with the deck near two metres above the sea. */
function deck(kit: Kit, wide: number, z0: number, z1: number, seed: number) {
  const random = chance(seed), n = Math.round((z1 - z0) / 0.23), p = (z1 - z0) / n;
  for (let k = 0; k < n; k++) kit.add('timber', slab(wide + (random() - 0.5) * 0.12, 0.075, p - 0.018, (random() - 0.5) * 0.05, 1.765 + random() * 0.012, z0 + (k + 0.5) * p, shade(OLD, 0.78 + random() * 0.4)));
  const across = Math.max(2, Math.round(wide / 3)), along = Math.max(2, Math.round((z1 - z0) / 3)), X = (i: number) => (i / (across - 1) - 0.5) * (wide - 0.5), Z = (j: number) => z0 + 0.35 + (j / (along - 1)) * (z1 - z0 - 0.7);
  for (let i = 0; i < across; i++) kit.add('timber', slab(0.2, 0.26, z1 - z0 - 0.1, X(i), 1.6, (z0 + z1) / 2, shade(TAR, 1.1)));
  for (let j = 0; j < along; j++) {
    kit.add('timber', slab(wide - 0.1, 0.24, 0.2, 0, 1.35, Z(j), shade(TAR, 0.95)));
    for (let i = 0; i < across; i++) { const x = X(i), c = shade(TAR, 0.8 + random() * 0.4), lean = (random() - 0.5) * 0.08; kit.add('timber', rod(0.17, v(x + lean, -3, Z(j)), v(x, 1.5, Z(j)), c, 9, 0.145)); for (const y of [1.34]) kit.add('steel', rod(0.03, v(x - 0.2, y, Z(j) + 0.11), v(x - 0.2, y, Z(j) + 0.13), IRON, 6, 0.03, true)); kit.add('ice', collar(x + lean * 0.3, Z(j), 0.17, 0.2 + random() * 0.18, j * 3 + i)); }
    if (j % 2 === 0) for (let i = 1; i < across; i++) kit.add('timber', bar(0.07, 0.17, v(X(i - 1), 0.25, Z(j) + 0.17), v(X(i), 1.3, Z(j) + 0.17), shade(TAR, 0.9)), bar(0.07, 0.17, v(X(i), 0.25, Z(j) - 0.17), v(X(i - 1), 1.3, Z(j) - 0.17), shade(TAR, 0.9)));
  }
  // Low beams along both edges keep things on it.
  for (const s of [1, -1]) kit.add('timber', slab(0.14, 0.14, z1 - z0 - 0.4, s * (wide / 2 - 0.12), 1.9, (z0 + z1) / 2, shade(OLD, 0.75)));
}
/** Ice that the waves left around a pile. */
const collar = (x: number, z: number, r: number, high: number, seed: number) => sheet((u, w) => { const a = u * Math.PI * 2, k = 0.8 + 0.25 * Math.sin(a * 2 + seed) + 0.18 * Math.sin(a * 5 + seed * 2), q = w * Math.PI * 0.6; return v(x + Math.cos(a) * (r - 0.02 + 0.2 * k * Math.sin(q)), -0.3 + (high * k + 0.3) * Math.max(0, Math.cos(q)) ** 0.7, z + Math.sin(a) * (r - 0.02 + 0.2 * k * Math.sin(q))); }, 11, 4, 0xffffff);
function jetty(n: number) {
  const kit = new Kit(), random = chance(n + 40); deck(kit, 4, -12.2, 7, n + 1); deck(kit, 12.6, 7, 12.3, n + 5);
  for (const x of [-5.4, -1.9, 1.9, 5.4]) kit.add('steel', slab(0.4, 0.03, 0.34, x, 1.82, 11.75, IRON), ...[-0.1, 0.1].map((d) => rod(0.055, v(x + d, 1.82, 11.75), v(x + d, 2.18, 11.75), 0x2b3033, 9, 0.065, true)));
  // Tall piles at the corners, tyres and upright timber along the head, a ladder.
  for (const x of [-6.12, 6.12]) { kit.add('timber', rod(0.19, v(x, -3, 12.05), v(x, 3.4, 12.05), TAR, 10, 0.165)); kit.add('steel', rod(0.18, v(x, 2.95, 12.05), v(x, 3.05, 12.05), GALV, 10)); kit.snow(x, 3.4, 12.05, 0.34, 0.34, 0.17, n); kit.add('ice', collar(x, 12.05, 0.19, 0.38, x)); }
  kit.add('timber', slab(12.2, 0.28, 0.12, 0, 1.55, 12.3, shade(TAR, 0.9))); for (let x = -5; x <= 5; x += 2.5) if (x) { kit.add('timber', slab(0.24, 2.2, 0.18, x, 0.72, 12.4, shade(0x55473a, 0.85 + random() * 0.35))); kit.tyres([v(x + 1.2, 0.85, 12.46)], 0, 0.33, 0.45); }
  kit.ladder(v(0, -1, 12.42), v(0, 2.5, 12.42), v(0.46, 0, 0), 0x7d7a72); for (const s of [1, -1]) kit.tyres([v(s * 6.4, 0.9, 9.6)], Math.PI / 2, 0.33, 0.4);
  // A lamp, tubs, pots and rope, all behind the head.
  kit.add('timber', rod(0.09, v(-1.7, 1.7, 6.6), v(-1.7, 5.2, 6.6), OLD, 8, 0.07)); kit.add('paint', rod(0.03, v(-1.7, 5.05, 6.6), v(-1.1, 5.25, 6.9), 0x3a4144, 5), lathe([[0.2, 0], [0.17, 0.08], [0.05, 0.16], [0, 0.18]], 12, 0x3a4144, -1.1, 5.12, 6.9)); kit.add('plain', rod(0.07, v(-1.1, 5.04, 6.9), v(-1.1, 5.14, 6.9), 0xf3e3b5, 8, 0.07, true));
  tub(kit, 4.1, 1.81, 8, 0x2d5f7d, 0.1); tub(kit, 4.1, 2.36, 8.05, 0xb9552a, 0.25); tub(kit, 2.9, 1.81, 7.9, 0xc9c7bb, -0.1); pot(kit, -4.4, 1.81, 8.1, 0.2); pot(kit, -3.5, 1.81, 8, -0.1); pot(kit, -4, 2.27, 8.05, 0.1); coil(kit, 0.9, 1.81, 9.4, 0.36);
  for (const [x, z, w, d] of [[1, -8, 1.5, 3.2], [-1.1, -3, 1.3, 2.6], [-4.9, 10, 1.7, 1.4], [3.6, 10.3, 2.2, 1.3], [0.7, 2.6, 1.5, 2.2]] as const) kit.snow(x, 1.79, z, w, d, 0.1, x + n); return kit.root();
}
function pier() {
  const kit = new Kit(), random = chance(77);
  // The deck in cast lengths on cross beams and piles.
  for (let n = 0; n < 5; n++) kit.add('concrete', block(9.5, 0.62, 5.97, 0, 1.6, -11.8 + n * 6, shade(0x7f7e77, 0.92 + random() * 0.14), 0.05)); for (const s of [1, -1]) for (let n = 0; n < 5; n++) { kit.add('concrete', block(0.32, 0.2, 5.4, s * 4.55, 1.99, -11.8 + n * 6, 0x8b8a83, 0.04)); if (n) kit.add('steel', rod(0.06, v(s * 4.7, 1.5, -14.5 + n * 6), v(s * 4.86, 1.48, -14.5 + n * 6), IRON, 8)); }
  kit.add('concrete', block(9.3, 0.2, 0.32, 0, 1.99, 15, 0x8b8a83, 0.04));
  for (let n = 0; n < 9; n++) {
    const z = -14 + n * 3.6; kit.add('concrete', block(9.1, 0.62, 0.8, 0, 1.02, z, 0x706f69, 0.05)); for (const x of n % 2 ? [-4, 4] : [-4, 0, 4]) { kit.add('concrete', rod(0.38, v(x, -5, z), v(x, 0.8, z), 0x6a6963, 14, 0.38), rod(0.46, v(x, 0.55, z), v(x, 0.75, z), 0x706f69, 14, 0.46, true)); kit.add('ice', collar(x, z, 0.38, 0.2 + random() * 0.16, n + x)); }
    if (n % 2) for (const s of [1, -1]) { kit.add('timber', block(0.2, 2.1, 0.32, s * 4.85, 0.85, z, shade(TAR, 0.85 + random() * 0.3), 0.03)); kit.tyres([v(s * 4.92, 0.95, z + 1.7)], Math.PI / 2, 0.36, 0.55); }
  }
  for (const x of [-3.6, -1.2, 1.2, 3.6]) { kit.add('timber', block(0.32, 2.1, 0.2, x, 0.85, 15.24, shade(TAR, 0.85 + random() * 0.3), 0.03)); if (Math.abs(x) > 2) kit.tyres([v(x * 0.66, 0.95, 15.3)], 0, 0.36, 0.55); }
  kit.ladder(v(-4.86, -1, 11.6), v(-4.86, 2.7, 11.6), v(0, 0, 0.46), 0x7d7a72); for (const s of [1, -1]) for (const z of [14.2, 7.4, -1]) bollard(kit, s * 4.1, z, 1.91);
  kit.root();
  // The crane: a column with a ladder, a house that turns with cab and counterweight, a jib of lattice, wires and a hook.
  const crane = new Kit(), z = 9, Y = 0xb98a22, DIM = shade(Y, 0.8), p = (...g: BufferGeometry[]) => crane.add('paint', ...g), a = v(0.35, 7.1, z + 0.6), b = v(3, 10.3, 13.4), out = b.clone().sub(a).normalize(), across = v(out.z, 0, -out.x).normalize(), up = out.clone().cross(across).normalize();
  crane.add('concrete', block(2.2, 0.35, 2.2, 0, 2.05, z, 0x9c9b94, 0.05)); p(lathe([[0.75, 0], [0.75, 0.06], [0.5, 0.1], [0.47, 3.4], [0.62, 3.55], [0.62, 3.75], [0, 3.75]], 18, Y, 0, 2.22, z)); for (let k = 0; k < 8; k++) { const q = k * 0.785; crane.add('steel', rod(0.035, v(Math.cos(q) * 0.64, 2.28, z + Math.sin(q) * 0.64), v(Math.cos(q) * 0.64, 2.36, z + Math.sin(q) * 0.64), GALV, 6, 0.035, true)); }
  crane.add('steel', lathe([[0.7, 0], [0.7, 0.14], [0, 0.14]], 20, IRON, 0, 5.97, z)); crane.ladder(v(-0.62, 2.3, z), v(-0.62, 6.1, z), v(0, 0, 0.4), 0xa8adad); const side = (x: number) => v(x, 0, 0).applyAxisAngle(v(0, 1, 0), Math.atan2(out.x, out.z)), turn = Math.atan2(out.x, out.z);
  p(block(1.5, 0.9, 1.9, 0, 6.58, z, Y, 0.05, [0, turn, 0]), block(1.6, 0.85, 0.55, -Math.sin(turn) * 1.15, 6.62, z - Math.cos(turn) * 1.15, 0x4a5052, 0.05, [0, turn, 0])); for (let k = 0; k < 5; k++) crane.add('plain', slab(0.02, 0.05, 0.6, side(-0.76).x, 6.4 + k * 0.1, z + side(-0.76).z, 0x33383a, [0, turn, 0]));
  { const c = side(1.12).add(v(Math.sin(turn) * 0.35, 6.1, z + Math.cos(turn) * 0.35)), o = [[0.42, -0.55], [-0.36, -0.55], [-0.36, 0.5], [0.42, 0.5]] as const, t = [[0.42, -0.55], [-0.36, -0.55], [-0.36, 0.68], [0.42, 0.68]] as const, cab = new Kit(); cab.add('paint', solid(o, 0, o, 0.7, 0xd4d1c4), solid(o, 0.7, t, 1.5, 0xd4d1c4), solid(t.map(([x, d]) => [x * 1.08, d * 1.06] as const), 1.5, t.map(([x, d]) => [x * 1.08, d * 1.06] as const), 1.57, Y)); cab.windows([v(-0.36, 0.3, 0.45), v(0.42, 0.3, 0.45), v(0.42, 1.46, 0.67), v(-0.36, 1.46, 0.67)], 1, 0.1); cab.windows([v(0.42, 0.75, 0.55), v(0.42, 0.75, -0.5), v(0.42, 1.44, -0.5), v(0.42, 1.44, 0.62)], 2, 0.1); for (const l of cab.parts.values()) for (const g of l) { g.rotateY(turn); g.translate(c.x, c.y, c.z); } crane.join(cab); crane.snow(c.x, 7.68, c.z, 0.7, 0.9, 0.1, 3); }
  const long = a.distanceTo(b), node = (k: number, x: number, y: number) => { const w = mix(0.36, 0.14, Math.max(0, k * 1.6 - 0.6)) * (k < 0.12 ? 0.75 : 1); return a.clone().addScaledVector(out, long * k).addScaledVector(across, x * w).addScaledVector(up, y * w); };
  for (const x of [1, -1]) for (const y of [1, -1]) for (let k = 0; k < 8; k++) p(rod(0.045, node(k / 8, x, y), node((k + 1) / 8, x, y), Y, 6)); for (let k = 0; k <= 8; k++) { const t = k / 8, e = k % 2 ? 1 : -1; for (const x of [1, -1]) { p(rod(0.025, node(t, x, -1), node(t, x, 1), DIM, 5), rod(0.025, node(t, -1, x), node(t, 1, x), DIM, 5)); if (k < 8) p(rod(0.022, node(t, x, e), node(t + 0.125, x, -e), DIM, 5), rod(0.022, node(t, e, x), node(t + 0.125, -e, x), DIM, 5)); } }
  const topAt = v(-Math.sin(turn) * 0.5, 8.7, z - Math.cos(turn) * 0.5); for (const x of [1, -1]) { const s = side(x * 0.45); p(rod(0.06, v(s.x + Math.sin(turn) * 0.4, 7, z + s.z + Math.cos(turn) * 0.4), topAt.clone().add(side(x * 0.15)), Y, 7), rod(0.05, v(s.x - Math.sin(turn) * 0.9, 7, z + s.z - Math.cos(turn) * 0.9), topAt.clone().add(side(x * 0.15)), Y, 7)); crane.add('steel', rod(0.016, topAt.clone().add(side(x * 0.12)), node(1, x, 1), 0x1f2224, 4)); }
  crane.add('steel', rod(0.2, b.clone().addScaledVector(across, -0.07), b.clone().addScaledVector(across, 0.07), IRON, 14, 0.2, true)); const h = b.clone().addScaledVector(out, 0.16); for (const s of [1, -1]) crane.add('steel', rod(0.013, h.clone().add(v(s * 0.05, 0, 0)), v(h.x + s * 0.05, 5.5, h.z), 0x1f2224, 4)); crane.add('paint', block(0.22, 0.42, 0.3, h.x, 5.3, h.z, Y, 0.04)); crane.add('steel', ring(0.13, 0.035, IRON, 12, 6).translate(h.x, 4.88, h.z), rod(0.03, v(h.x, 4.98, h.z), v(h.x, 5.1, h.z), IRON, 6));
  crane.snow(-Math.sin(turn) * 0.35, 7.03, z - Math.cos(turn) * 0.4, 1.1, 1.2, 0.1, 6); kit.join(crane.root(DRY));
  const gear = new Kit(); tub(gear, -2.9, 1.91, 4.4, 0x2d5f7d, 0.15); tub(gear, -2.85, 2.46, 4.35, 0x2d5f7d, 0.05); tub(gear, -2.9, 1.91, 3.2, 0xc9c7bb, 0); for (const [x, d, c] of [[3.2, 3, 0x2d5f7d], [3.3, 2.3, 0x8c3324], [2.6, 2.5, 0x2d5f7d]] as const) barrel(gear, x, 1.91, d, c); coil(gear, 2.6, 1.91, 12.6, 0.4); for (const [x, d, w, l] of [[-1, -10, 4, 5], [2, -4.6, 3.4, 4], [-3, 0, 2, 3.4], [-2.6, 12.4, 2.4, 3], [3.2, 5.8, 1.8, 2.4]] as const) gear.snow(x, 1.91, d, w, l, 0.13, x + d); kit.join(gear.root(DRY)); return kit;
}

function buoy() {
  const kit = new Kit(), YEL = 0xc08a1c, BLK = 0x1d2123, a = (n: number, r: number, y: number) => v(Math.cos(n * Math.PI / 2 + 0.78) * r, y, Math.sin(n * Math.PI / 2 + 0.78) * r);
  // All of it is painted steel, as each buoy moves on its own and should take one call.
  kit.add('hull', lathe([[0.9, -0.7], [1.3, -0.4], [1.36, -0.32], [1.36, 0.3], [1.3, 0.42], [1.05, 0.56], [0.55, 0.62], [0, 0.62]], 28, YEL), lathe([[1.36, 0.08], [1.42, 0.1], [1.42, 0.2], [1.36, 0.22]], 28, BLK)); for (let n = 0; n < 4; n++) kit.add('hull', ring(0.12, 0.035, BLK, 10, 6).translate(0, 0.62, 0).applyMatrix4(turned(n * Math.PI / 2 + 0.2, 1.02)));
  for (let n = 0; n < 4; n++) { kit.add('hull', rod(0.045, a(n, 0.82, 0.56), a(n, 0.34, 3.15), YEL, 7)); for (const [y, r] of [[1.35, 0.68], [2.2, 0.51]] as const) kit.add('hull', rod(0.026, a(n, r, y), a(n + 1, r, y), YEL, 5)); kit.add('hull', rod(0.02, a(n, 0.68, 1.35), a(n + 1, 0.51, 2.2), YEL, 5), rod(0.02, a(n, 0.51, 2.2), a(n + 1, 0.36, 3.1), YEL, 5)); }
  kit.add('hull', lathe([[0, 0], [0.48, 0], [0.48, 0.05], [0, 0.05]], 18, BLK, 0, 3.13, 0), lathe([[0.17, 0], [0.17, 0.1], [0.13, 0.12], [0.13, 0.36], [0.16, 0.38], [0.05, 0.46], [0, 0.46]], 14, 0xd8d6cc, 0, 3.18, 0), rod(0.03, v(0, 3.6, 0), v(0, 5.45, 0), BLK, 6)); for (const y of [3.85, 4.68]) kit.add('hull', lathe([[0, 0], [0.4, 0], [0.4, 0.02], [0.03, 0.7], [0, 0.7]], 18, BLK, 0, y, 0));
  for (const s of [1, -1]) kit.add('hull', slab(0.46, 0.4, 0.03, 0, 2.6, s * 0.4, 0x18222c, [-s * 0.45, 0, 0]));
  // Ice on the side where the spray comes from.
  const lump = tint(sheet((u, w) => { const q = u * 2.6 - 0.4, k = 0.6 + 0.4 * Math.sin(q * 5) * Math.sin(w * 7); return v(Math.cos(q) * (1.39 + 0.07 * k * Math.sin(w * Math.PI)), 0.5 - w * (0.35 + 0.3 * k), Math.sin(q) * (1.39 + 0.07 * k * Math.sin(w * Math.PI))); }, 18, 4, 0xd9e6ec, false), 0xd9e6ec); kit.add('hull', lump); return kit.root();
}
/** Out from the middle by `r`, in the direction `a`. */
const turned = (a: number, r: number) => new Matrix4().makeRotationY(a).multiply(new Matrix4().makeTranslation(r, 0, 0));

function tank() {
  const kit = new Kit(), r = 6, h = 7.6, WHITE = 0xb5b8b2, a = (t: number, q: number, y: number) => v(Math.cos(t) * q, y, Math.sin(t) * q);
  kit.add('concrete', lathe([[r + 0.55, -0.9], [r + 0.55, 0.22], [r + 0.48, 0.3], [0, 0.3]], 48, 0x918f87));
  // Four rings of plate, each a little inside the one below, with the seams of the weld staggered.
  for (let n = 0; n < 4; n++) { const y = 0.3 + n * h / 4, q = r - n * 0.012; kit.add('paint', lathe([[q + 0.02, y], [q + 0.02, y + 0.035], [q, y + 0.045], [q, y + h / 4]], 64, n === 2 ? shade(WHITE, 0.99) : WHITE)); for (let k = 0; k < 9; k++) { const t = (k + (n % 2) / 2) / 9 * Math.PI * 2; kit.add('paint', bar(0.035, 0.012, a(t, q + 0.004, y + 0.04), a(t, q + 0.004, y + h / 4), shade(WHITE, 0.88))); } }
  kit.add('paint', lathe([[r + 0.004, 5.45], [r + 0.004, 6.1]], 64, 0x2d4f77), lathe([[r, h + 0.24], [r + 0.13, h + 0.24], [r + 0.13, h + 0.34], [r, h + 0.36]], 64, WHITE), lathe([[r, h + 0.3], [0, h + 1.05]], 48, shade(WHITE, 0.95))); kit.add('plain', sheet((u, w) => { const q = 5.85 * w, t = u * Math.PI * 2; return v(Math.cos(t) * q * (1 + 0.03 * Math.sin(t * 7)), h + 1.06 - 0.75 * q / r + 0.14 * (1 - w ** 8) * (0.8 + 0.3 * Math.sin(t * 3 + q)), Math.sin(t) * q * (1 + 0.03 * Math.sin(t * 7))); }, 40, 6, 0xe4ecf2, true));
  kit.add('plain', letters('GASOLJE', 0.95, 0x2d4f77, (u, w) => a(2.1 - u / r, r + 0.02, 3.6 + w), 0.2));
  // Stairs along the wall, and a rail around the roof.
  const many = 32, t0 = 1.05, t1 = 3.45, at = (k: number, q: number, y = 0) => a(mix(t0, t1, k / many) - 2.4, q, 0.3 + (h * k) / many + y); for (let k = 0; k < many; k++) { const p = at(k + 0.5, r + 0.4), t = mix(t0, t1, (k + 0.5) / many) - 2.4; kit.add('steel', slab(0.72, 0.035, 0.27, p.x, p.y + 0.1, p.z, 0x9aa1a3, [0, -t, 0])); if (k % 4 === 0) kit.add('paint', rod(0.022, at(k, r + 0.76), at(k, r + 0.76, 1), 0xc3a13b, 5), rod(0.03, at(k, r), at(k, r + 0.76), GALV, 5)); for (const [q, y, w] of [[r + 0.76, 0, 0.05], [r + 0.04, 0, 0.05], [r + 0.76, 1, 0.024], [r + 0.76, 0.5, 0.016]] as const) kit.add('paint', w > 0.04 ? bar(0.03, 0.17, at(k, q, y + 0.05), at(k + 1, q, y + 0.05), GALV) : rod(w, at(k, q, y), at(k + 1, q, y), 0xc3a13b, 5)); }
  const rim = Array.from({ length: 33 }, (_, k) => a((k / 32) * Math.PI * 2, r - 0.05, h + 0.34)); kit.rail(rim, 1, 0xc3c6c2, 'steel', 1.4);
  // Manhole, valves and pipes that go to the quay.
  kit.add('paint', rod(0.36, a(1.9, r - 0.05, 1.1), a(1.9, r + 0.2, 1.1), WHITE, 16, 0.36), rod(0.44, a(1.9, r + 0.16, 1.1), a(1.9, r + 0.22, 1.1), shade(WHITE, 0.85), 16, 0.44, true)); for (const x of [-1.2, -0.7]) { kit.add('paint', rod(0.09, v(x, 0.75, 5.7), v(x, 0.75, 6.55), 0x7d8587, 9), rod(0.09, v(x, 0.75, 6.55), v(x, 0.2, 6.55), 0x7d8587, 9), rod(0.09, v(x, 0.2, 6.5), v(x, 0.2, 7.9), 0x7d8587, 9), rod(0.16, v(x, 0.75, 6.12), v(x, 0.75, 6.24), 0x8c3324, 10, 0.16, true)); kit.add('paint', ring(0.15, 0.018, 0xa3281c, 12, 5).rotateX(Math.PI / 2).translate(x, 1.08, 6.18), rod(0.018, v(x, 0.8, 6.18), v(x, 1.08, 6.18), GALV, 5)); } return kit.root(DRY);
}
function tanks() {
  const kit = new Kit(), WHITE = 0xb5b8b2; kit.add('concrete', block(3.4, 0.7, 6.8, 0, 0, 0, 0x918f87, 0.05));
  for (const z of [-1.7, 1.7]) {
    const g = lathe([[0, 0], [1.28, 0], [1.3, 0.05], [1.3, 1.6], [1.312, 1.61], [1.312, 1.65], [1.3, 1.66], [1.3, 3.1], [1.2, 3.35], [0.8, 3.52], [0.3, 3.6], [0, 3.61]], 32, WHITE, 0, 0.34, z); kit.add('paint', g, lathe([[1.305, 0], [1.305, 0.35]], 32, z > 0 ? 0x8c3324 : 0x35574a, 0, 2.7, z)); kit.snow(0, 3.78, z, 1.9, 1.9, 0.2, z);
    // A ladder in its cage.
    const x = 1.42; kit.ladder(v(x, 0.4, z), v(x, 4.7, z), v(0, 0, 0.4), 0x9aa1a3); const r = (y: number, t: number) => v(x + 0.6 * Math.sin(t), y, z - 0.33 * Math.cos(t)); for (let n = 0; n < 4; n++) for (let k = 0; k < 6; k++) kit.add('paint', rod(0.014, r(2.4 + n * 0.72, (k / 6) * Math.PI), r(2.4 + n * 0.72, ((k + 1) / 6) * Math.PI), 0xc3a13b, 4)); for (const t of [0.4, 1.1, 2.04, 2.74]) kit.add('paint', rod(0.011, r(2.4, t), r(4.56, t), 0xc3a13b, 4)); kit.add('steel', rod(0.06, v(0, 3.9, z), v(0, 4.35, z), GALV, 8), lathe([[0.13, 0], [0.13, 0.06], [0, 0.12]], 10, GALV, 0, 4.33, z));
    kit.add('paint', rod(0.06, v(-0.5, 0.7, z + 0.9), v(-1.55, 0.7, z), 0x7d8587, 8), rod(0.1, v(-1.38, 0.7, z), v(-1.5, 0.7, z), 0x8c3324, 9, 0.1, true));
  }
  kit.add('paint', rod(0.06, v(-1.55, 0.7, -2.4), v(-1.55, 0.7, 2.9), 0x7d8587, 8), rod(0.06, v(-1.55, 0.7, 2.9), v(-1.55, 0.2, 3.35), 0x7d8587, 8)); return kit.root(DRY, 40);
}
export interface Made { kit: Kit; /** Where ropes leave a ship, on the side of +x. */ lines?: readonly Vector3[] }
/** What each thing is made of. Houses are elsewhere. */
export const GEAR: Partial<Record<Thing, (n: number) => Made>> = {
  containers: (n) => ({ kit: stack(n) }), container: (n) => ({ kit: container(PAINTS[n ? 4 : 1]!, 40 + n, true) }), tank: () => ({ kit: tank() }), tanks: () => ({ kit: tanks() }), mast: (n) => ({ kit: SHORE.mast(n) }), rack: (n) => ({ kit: SHORE.rack(n) }), skiff: (n) => ({ kit: SHORE.skiff(n) }), crates: (n) => ({ kit: SHORE.crates(n) }), flag: (n) => ({ kit: SHORE.flag(n) }), snowmobile: (n) => ({ kit: SHORE.snowmobile(n) }),
  jetty: (n) => ({ kit: jetty(n) }), pier: () => ({ kit: pier() }), buoy: () => ({ kit: buoy() }), trawler, boat: (n) => boat(n, [0x27506b, 0x7c2b22, 0xcfccc0, 0x2f5a48][n % 4]!, [0xcfccc0, 0xcfccc0, 0x27506b, 0xc08a1c][n % 4]!, ['SKARV', 'HAVBRIS', 'NORDSTI', 'TERNA'][n % 4]!),
};
