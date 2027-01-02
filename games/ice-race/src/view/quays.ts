/** The quay walls. They are built along a straight line, x metres along the wall, y up and z out over the water, and then bent along the edge of the channel. */
import { ConeGeometry, Matrix4, type BufferAttribute, type BufferGeometry, type Material, type Texture, type Vector3 } from 'three';
import { block, CEMENT, chance, dim, faces, IRON, Kit, lathe, letters, ring, rod, ROPE, rope, RUBBER, shade, sheet, slab, SNOW, tint, v, YELLOW, OLD, GALV } from '../../../../arctic-engine/built/kit.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';

/** Where the wall stands: a place on it, and the way out over the water. */
export type Edge = (x: number) => { x: number; z: number; ox: number; oz: number };
type Profile = readonly (readonly [z: number, y: number])[];
/** The same section all along, bent every metre: from the foot of the front over the top to the back. */
function run(profile: Profile, from: number, to: number, colour: number, closed = true) {
  const n = Math.max(1, Math.round((to - from) / 1.2)), list: [Vector3, Vector3, Vector3, Vector3][] = [], at = (k: number, p: readonly [number, number]) => v(from + ((to - from) * k) / n, p[1], p[0]);
  for (let e = 1; e < profile.length; e++) for (let k = 0; k < n; k++) list.push([at(k, profile[e - 1]!), at(k + 1, profile[e - 1]!), at(k + 1, profile[e]!), at(k, profile[e]!)]);
  if (closed) for (let e = 2; e < profile.length; e++) { const [a, b, c] = [profile[0]!, profile[e - 1]!, profile[e]!]; list.push([at(0, a), at(0, b), at(0, c), at(0, c)], [at(n, a), at(n, c), at(n, b), at(n, b)]); }
  return faces(list, colour);
}
const TOP = 2, wave = (x: number, seed: number) => 0.5 + 0.22 * Math.sin(x * 0.9 + seed) + 0.17 * Math.sin(x * 2.3 + seed * 2.7) + 0.11 * Math.sin(x * 5.7 + seed * 1.3);

/** Frozen spray on quays and ships. The same material for all of them. */
let frost: Material | null = null;
export const sprayIce = (noise: Texture): Material => frost ??= iceMaterial(noise, { light: 0xd3eef6, deep: 0x6fb4d0, glow: 0.1, snow: 0.6 });

export function bollard(kit: Kit, x: number, z: number, y = TOP) {
  kit.add('steel', block(0.62, 0.05, 0.5, x, y + 0.025, z, IRON, 0.012), lathe([[0.2, 0], [0.15, 0.06], [0.13, 0.26], [0.17, 0.34], [0.25, 0.37], [0.26, 0.42], [0.2, 0.47], [0, 0.49]], 14, 0x2b3033, x, y + 0.05, z));
}

/** `made` is how it was built: panels of cast concrete, or steel sheet piles under a beam of concrete. `clear` says where something may stand on it. */
export function quay(long: number, made: 'panels' | 'piles', seed: number, clear: (x: number, inland: number, room: number) => boolean) {
  const kit = new Kit(), random = chance(seed + 3), bay = made === 'panels' ? 5 : 5.2, bays = Math.round(long / bay), b = long / bays;
  if (made === 'panels') {
    kit.add('concrete', run([[0.04, -1.6], [0.04, 1.62]], 0, long, 0x45443f, false));
    for (let n = 0; n < bays; n++) for (const [y0, y1] of [[-1.6, 0.76], [0.8, 1.62]] as const) kit.add('concrete', dim(run([[0.09, y0], [0.12, y0 + 0.03], [0.12, y1 - 0.4], [0.12, y1 - 0.03], [0.09, y1]], n * b + 0.025, (n + 1) * b - 0.025, shade(CEMENT, 0.86 + random() * 0.18)), (_, y) => (y > 1.5 ? 0.62 : 1)));
    // What the moulds left: plugged holes of their ties, and drains with a stain of ice below.
    for (let n = 0; n < bays; n++) {
      for (const x of [0.62, 1.86, 3.1, 4.34]) for (const y of [0.42, 1.24]) kit.add('concrete', rod(0.032, v(n * b + x, y, 0.115), v(n * b + x, y, 0.124), 0x55544f, 6, 0.032, true));
      if (n % 3 === 1) { const x = n * b + 1.24; kit.add('steel', rod(0.07, v(x, 1.03, 0.1), v(x, 1, 0.27), IRON, 8, 0.07, false)); kit.add('ice', rod(0.03, v(x, 0.98, 0.24), v(x + 0.03, 0.2, 0.2), 0xffffff, 5, 0.085)); }
    }
  } else {
    // One pile after the other: pan, web, pan, with the lock between two piles in the middle of the web.
    const pitch = 1.3, many = Math.round(long / pitch), p = long / many;
    for (let n = 0; n < many; n++) {
      const x = n * p, k = shade(0x5c4d43, 0.82 + random() * 0.32), y0 = -1.6, y1 = 1.55, line = [[0, 0.02], [0.4, 0.02], [0.57, 0.25], [1.06, 0.25], [1.23, 0.02], [p, 0.02]] as const, list: [Vector3, Vector3, Vector3, Vector3][] = [];
      for (let e = 1; e < line.length; e++) { const [a, c] = line[e - 1]!, [d, f] = line[e]!; for (const [lo, hi] of [[y0, 1], [1, y1]] as const) list.push([v(x + a, lo, c), v(x + d, lo, f), v(x + d, hi, f), v(x + a, hi, c)]); } kit.add('steel', dim(faces(list, k), (_, y, z) => (z > 0.1 ? 1.08 : 0.5) * (y > 1.4 ? 0.6 : 1)), slab(0.07, 3.15, 0.05, x + 0.2, -0.02, 0.04, shade(k, 0.8)));
    }
    // A double beam with plates and nuts: here the rods hold on that go back into the ground.
    kit.add('steel', run([[0.24, 1], [0.33, 1], [0.33, 1.16], [0.24, 1.16]], 0, long, 0x574b43), run([[0.24, 0.78], [0.33, 0.78], [0.33, 0.94], [0.24, 0.94]], 0, long, 0x574b43));
    for (let x = 1.4; x < long; x += 2.6) kit.add('steel', block(0.3, 0.34, 0.03, x, 0.97, 0.345, 0x5d4f45, 0.008), rod(0.075, v(x, 0.97, 0.35), v(x, 0.97, 0.41), 0x3b3735, 6, 0.07, true), rod(0.035, v(x, 0.97, 0.4), v(x, 0.97, 0.46), 0x3b3735, 6, 0.035, true));
  }
  // The coping, in lengths with a joint between them and a steel corner along the front.
  const low = made === 'panels' ? 1.62 : 1.42;
  for (let n = 0; n < bays; n++) kit.add('concrete', run([[0.12, low], [0.27, low], [0.3, low + 0.03], [0.3, TOP - 0.04], [0.26, TOP], [-1.75, TOP], [-1.75, 1.2]], n * b + 0.015, (n + 1) * b - 0.015, shade(0x9a9992, 0.92 + random() * 0.13)));
  kit.add('steel', run([[0.306, TOP - 0.11], [0.306, TOP - 0.036], [0.262, TOP + 0.007], [0.17, TOP + 0.007]], 0, long, 0x5b4c42, false));
  // A corner stone at both ends, down to the sea bed.
  for (const x of [0.2, long - 0.2]) kit.add('concrete', block(0.8, 3.72, 2.2, x, 0.21, -0.76, 0x8a8983, 0.05));

  const fender = made === 'panels' ? (x: number, n: number) => {
    // Squared timber on every joint, no two worn alike, with beams or a tyre in the bay after it.
    const t = shade(0x55473a, 0.85 + random() * 0.35), up = 1.72 - random() * 0.12; kit.add('timber', block(0.29, up + 0.9, 0.3, x, (up - 0.9) / 2, 0.29, t, 0.035, [0, 0, (random() - 0.5) * 0.02]));
    for (const y of [0.35, 1.4]) kit.add('steel', slab(0.33, 0.07, 0.02, x, y, 0.447, 0x4a4039), rod(0.03, v(x, y, 0.445), v(x, y, 0.475), 0x37322f, 6, 0.03, true));
    if (n % 3 !== 2) for (const y of [0.55, 1.3]) kit.add('timber', block(b - 0.33, 0.19, 0.15, x + b / 2, y, 0.21, shade(t, 0.9 + random() * 0.3), 0.025));
    else for (const d of [0.32, 0.68]) kit.tyres([v(x + b * d, 0.72 + random() * 0.2, 0.32)], 0, 0.37, 0.55);
  } : (x: number, n: number) => {
    // Black rubber on a steel plate, and tyres on chains in between.
    kit.add('steel', slab(0.42, 1.36, 0.04, x, 0.72, 0.26, 0x4c443e)); kit.add('plain', sheet((u, w) => v(x + 0.17 * Math.cos(w * Math.PI), 0.08 + u * 1.28, 0.28 + 0.19 * Math.sin(w * Math.PI) ** 0.7), 1, 8, RUBBER));
    for (const [y, turn] of [[0.08, 0], [1.36, 1]] as const) kit.add('plain', faces(Array.from({ length: 6 }, (_, k) => { const p = (k: number) => v(x + 0.17 * Math.cos((k / 6) * Math.PI), y, 0.28 + 0.19 * Math.sin((k / 6) * Math.PI) ** 0.7), o = v(x, y, 0.28); return turn ? [o, p(k + 1), p(k), p(k)] : [o, p(k), p(k + 1), p(k + 1)]; }), 0x222526));
    if (n % 2) kit.tyres([v(x + b * 0.45, 0.62 + random() * 0.25, 0.37)], 0, 0.36, 0.65); if (n % 4 === 3) kit.tyres([v(x + b * 0.65, 0.66, 0.37)], 0, 0.36, 0.65);
  };
  for (let n = 0; n < bays; n++) fender(n * b + (made === 'panels' ? 0.02 : 1.1), n);

  // The edge that keeps a truck from rolling into the sea: beams on blocks, with room for the ropes at every bollard.
  const kerb = made === 'panels' ? OLD : YELLOW, stuff = made === 'panels' ? 'timber' : 'paint';
  for (let n = 0; n < bays; n++) {
    const x = n * b, moored = n % 2 === 0, from = x + (moored ? 0.95 : 0.12), to = x + b - (n % 2 ? 0.95 : 0.12), way = n % 5 === 3;
    for (const [a, c] of way ? [[from, x + 2.15], [x + 3.05, to]] as const : [[from, to]] as const) if (c - a > 0.4) { kit.add(stuff, block(c - a, 0.17, 0.19, (a + c) / 2, TOP + 0.165, 0.08, shade(kerb, 0.86 + random() * 0.22), 0.02)); for (const p of [a + 0.25, c - 0.25]) kit.add('timber', slab(0.3, 0.09, 0.17, p, TOP + 0.04, 0.08, 0x4c4238)); }
    if (moored) {
      bollard(kit, x, -0.28);
      if (n % 4 === 2) for (let k = 0; k < 3; k++) kit.add('plain', ring(0.155 + (k % 2) * 0.012, 0.024, shade(ROPE, 0.9 + k * 0.07), 12, 5).rotateX(Math.PI / 2).translate(x, TOP + 0.13 + k * 0.047, -0.28));
      if (n % 8 === 2) { const c = v(x + 0.9, TOP, -0.75); for (let k = 0; k < 4; k++) kit.add('plain', ring(0.36 - k * 0.055, 0.032, shade(ROPE, 0.85 + (k % 3) * 0.1), 16, 5).rotateX(Math.PI / 2).translate(c.x, c.y + 0.03 + (k % 2) * 0.05, c.z)); }
      // A ring under it for small boats, some with an end of rope that froze stiff.
      if (made === 'panels' || n % 4 === 0) { const y = 1.48, z = made === 'panels' ? 0.16 : 0.3; kit.add('steel', slab(0.2, 0.2, 0.03, x + 1.1, y + 0.03, z - 0.02, 0x453c36), ring(0.11, 0.018, 0x4d443d, 12, 5).rotateX(0.25).translate(x + 1.1, y - 0.08, z + 0.045)); if (n % 6 === 4) kit.add('plain', rope(v(x + 1.1, y - 0.17, z + 0.05), v(x + 1.16, 0.15, z + 0.04), 0, 0.018, 0x7f7250, 3)); }
    }
    if (way) {
      // A ladder down to the water, with yellow hoops to hold on to.
      const c = x + 2.6; kit.ladder(v(c, -0.9, 0.36), v(c, 1.96, 0.36), v(0.46, 0, 0), 0x7d7a72); for (const k of [-0.23, 0.23]) { const q = [v(c + k, 1.94, 0.36), v(c + k, 2.55, 0.33), v(c + k, 2.86, 0.12), v(c + k, 2.86, -0.22), v(c + k, 2.55, -0.42), v(c + k, 2, -0.44)]; for (let e = 1; e < q.length; e++) kit.add('plain', rod(0.027, q[e - 1]!, q[e]!, 0xd2a21f, 6)); for (const y of [0.5, 1.5]) kit.add('steel', slab(0.04, 0.05, 0.28, c + k, y, 0.22, 0x5a5048)); }
    }
    if (n % 6 === 2 && made === 'panels') kit.add('plain', letters('K' + (n / 2 + 3), 0.42, 0xc9c8c0, (u, w) => v(x + b / 2 + u, 0.92 + w, 0.123), 0.2));
  }

  // Lamps, and rings to throw to whoever fell in.
  for (let x = 9; x < long - 5; x += 31) if (long > 100 && clear(x, 1.35, 1.6)) {
    const z = -1.35; kit.add('concrete', block(0.55, 0.5, 0.55, x, TOP + 0.12, z, 0x94938c, 0.04)); kit.add('paint', slab(0.34, 0.03, 0.34, x, TOP + 0.39, z, GALV), rod(0.085, v(x, TOP + 0.4, z), v(x, 8.3, z), 0x8f979a, 8, 0.05), rod(0.032, v(x, 8.25, z), v(x, 8.55, z + 1.25), 0x8f979a, 6), rod(0.026, v(x, 7.7, z), v(x, 8.42, z + 0.75), 0x8f979a, 5), slab(0.16, 0.26, 0.1, x, 3.3, z + 0.1, 0x6d7578)); kit.add('paint', block(0.26, 0.09, 0.62, x, 8.54, z + 1.42, 0x555d61, 0.03)); kit.add('glass', slab(0.18, 0.02, 0.42, x, 8.485, z + 1.44, 0xffffff)); kit.snow(x, 8.585, z + 1.42, 0.26, 0.6, 0.05, x);
  }
  for (let x = 22; x < long - 5; x += 47) if (clear(x, 0.8, 1.2)) {
    const z = -0.8; kit.add('paint', rod(0.04, v(x, TOP, z), v(x, 3.35, z), 0xb9bdba, 7), slab(0.74, 0.82, 0.05, x, 3.15, z + 0.02, 0xc9c8c0)); kit.add('plain', ring(0.27, 0.07, 0xc8451f, 18, 7).translate(x, 3.13, z + 0.12)); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.78; kit.add('plain', slab(0.17, 0.12, 0.155, x + Math.cos(a) * 0.27, 3.13 + Math.sin(a) * 0.27, z + 0.12, 0xe6e4dc, [0, 0, a])); } kit.snow(x, 3.56, z + 0.02, 0.76, 0.16, 0.07, x);
  }

  // Snow that the plough left behind the edge. It runs out over the ground.
  kit.add('plain', sheet((u, w) => { const x = 0.3 + u * (long - 0.6), front = -0.28 - 0.62 * wave(x * 0.8, seed), z = front + (-2.5 - front) * w; return v(x, TOP + 0.005 + (0.05 + 0.24 * wave(x * 1.3, seed + 5)) * Math.sin(Math.min(1, w * 1.25) * Math.PI) ** 0.8 - 0.75 * Math.max(0, w - 0.72) / 0.28, z); }, Math.round(long / 0.6), 6, SNOW));
  for (let x = 1; x < long - 1; x += 2.1) if (random() < 0.55) kit.snow(x, TOP + 0.25, 0.08, 0.8 + random() * 1.1, 0.18, 0.035, x);

  // Spray freezes along the water into a foot of ice, and hangs from the coping.
  kit.add('ice', sheet((u, w) => { const x = u * long, k = Math.max(0, wave(x * 0.55, seed + 2) * 1.5 - 0.35), high = 0.05 + 0.33 * k * (0.7 + 0.6 * wave(x * 1.9, seed)), a = w * Math.PI * 0.62; return v(x, -0.32 + (high + 0.32) * Math.max(0, Math.cos(a)) ** 0.7, 0.1 + (0.2 + 0.2 * Math.min(1, k)) * Math.sin(a) ** 0.8); }, Math.round(long / 0.45), 4, 0xffffff, true));
  for (let x = 0.3; x < long - 0.4; x += 0.13 + random() * 0.32) {
    if (wave(x * 0.45, seed + 9) < 0.5) { x += 0.8; continue; }
    const l = 0.07 + random() ** 2.4 * 0.5, r = 0.012 + l * 0.055; kit.add('ice', tint(new ConeGeometry(r, l, 5, 1, true).rotateX(Math.PI).translate(x, low + 0.01 - l / 2, 0.24 + random() * 0.03), 0xffffff));
  }
  return kit.root();
}

/** Bends what `quay` built along the edge. */
export function bent(kit: Kit, edge: Edge) {
  const n = v(0, 0, 0);
  for (const list of kit.parts.values()) for (const g of list) {
    const p = g.attributes.position as BufferAttribute, m = g.attributes.normal as BufferAttribute;
    for (let k = 0; k < p.count; k++) { const e = edge(p.getX(k)), z = p.getZ(k); p.setXYZ(k, e.x + e.ox * z, p.getY(k), e.z + e.oz * z); n.fromBufferAttribute(m, k); m.setXYZ(k, e.oz * n.x + e.ox * n.z, n.y, -e.ox * n.x + e.oz * n.z); }
  }
  return kit;
}

/** The frame over the start, on both quays: legs with footings, a lattice beam, and what an evening race needs. The banner hangs from it at nine metres. */
export function gantry() {
  const kit = new Kit(), RED = 0x9c2f22, DEEP = 0x86281d, at = v, paint = (...g: BufferGeometry[]) => kit.add('paint', ...g);
  for (const k of [-1, 1]) {
    for (const x of [17.2, 18.8]) for (const z of [-0.8, 0.8]) {
      const X = k * x; paint(rod(0.15, at(X, 2.5, z), at(X, 10.4, z), RED, 12), slab(0.5, 0.05, 0.5, X, 2.5, z, 0x5f6568)); for (const [a, b, t] of [[0.2, 0, 0], [-0.2, 0, 0], [0, 0.2, 1], [0, -0.2, 1]] as const) paint(slab(t ? 0.03 : 0.16, 0.3, t ? 0.16 : 0.03, X + a, 2.67, z + b, RED));
      for (const a of [-0.19, 0.19]) for (const b of [-0.19, 0.19]) kit.add('steel', rod(0.022, at(X + a, 2.52, z + b), at(X + a, 2.6, z + b), GALV, 6, 0.022, true)); paint(rod(0.21, at(X, 6.45, z), at(X, 6.49, z), RED, 12, 0.21, true), rod(0.21, at(X, 6.51, z), at(X, 6.55, z), RED, 12, 0.21, true));
    }
    kit.add('concrete', block(2.5, 1.5, 2.6, k * 18, 1.72, 0, 0x96958e, 0.07)); kit.snow(k * 18, 2.47, 0, 1.2, 1.2, 0.14, k);
    // Cross bars and diagonals, with a plate at every meeting.
    for (const z of [-0.8, 0.8]) for (let n = 0; n < 4; n++) { const y = 2.75 + n * 1.85, turn = n % 2 ? 1 : -1, a = at(k * (18 + 0.8 * turn), y, z), b = at(k * (18 - 0.8 * turn), y + 1.85, z); paint(rod(0.055, a, b, DEEP, 7), rod(0.05, at(k * 17.2, y, z), at(k * 18.8, y, z), DEEP, 7)); for (const p of [a, b]) paint(slab(0.32, 0.36, 0.025, p.x + (k * 18 - p.x) * 0.2, p.y, z, RED)); }
    for (const x of [17.2, 18.8]) for (let n = 0; n < 4; n++) { const y = 2.75 + n * 1.85, t = n % 2 ? 1 : -1; paint(rod(0.05, at(k * x, y, 0.8 * t), at(k * x, y + 1.85, -0.8 * t), DEEP, 7), rod(0.045, at(k * x, y, -0.8), at(k * x, y, 0.8), DEEP, 7)); }
    // Knees where the beam rests.
    for (const z of [-0.8, 0.8]) { paint(rod(0.075, at(k * 17.2, 7.6, z), at(k * 15.67, 9, z), RED, 8)); for (const y of [9, 10.4]) for (const x of [17.2, 18.8]) paint(slab(0.46, 0.34, 0.028, k * x, y, z + Math.sign(z) * 0.12, RED)); }
  }
  for (const y of [9, 10.4]) for (const z of [-0.8, 0.8]) { paint(slab(38, 0.2, 0.2, 0, y, z, RED)); for (const x of [-6.27, 6.27]) paint(slab(0.06, 0.34, 0.34, x, y, z, DEEP), slab(0.5, 0.03, 0.12, x, y + 0.13, z, DEEP)); }
  for (let n = 0; n <= 24; n++) {
    const x = -18.8 + n * 1.567, up = n % 2 ? 10.4 : 9; for (const z of [-0.8, 0.8]) { if (n < 24) paint(rod(0.05, at(x, up, z), at(x + 1.567, 19.4 - up, z), DEEP, 7)); paint(slab(0.44, 0.24, 0.024, Math.max(-18.7, Math.min(18.7, x)), up + (up > 10 ? -0.17 : 0.17), z, RED)); }
    if (n % 2 === 0) paint(rod(0.04, at(x, 9, -0.8), at(x, 9, 0.8), DEEP, 6), rod(0.04, at(x, 10.4, -0.8), at(x, 10.4, 0.8), DEEP, 6)); if (n < 24 && n % 2) paint(rod(0.032, at(x, 9, -0.8), at(x + 1.567, 9, 0.8), DEEP, 6));
  }
  // A gangway inside the beam, with its cables, and lamps that look down at the water.
  kit.add('steel', slab(36, 0.04, 0.55, 0, 9.14, 0, 0x6f7678)); kit.add('steel', slab(37, 0.07, 0.16, 0, 9.22, 0.5, GALV)); for (let k = 0; k < 3; k++) kit.add('plain', rod(0.02, at(-18.4, 9.28, 0.45 + k * 0.05), at(18.4, 9.28, 0.45 + k * 0.05), 0x1a1c1e, 4));
  for (const z of [-0.8, 0.8]) for (let n = 0; n < 8; n++) kit.snow(-16.5 + n * 4.7 + (n % 3) * 0.3, 10.5, z, 2.4 + (n % 3) * 0.9, 0.21, 0.06, n + z);
  for (const z of [-1, 1]) for (const x of [-14.5, -8.6, 8.6, 14.5]) {
    kit.add('steel', slab(0.05, 0.3, 0.05, x - 0.24, 8.78, z * 0.98, IRON), slab(0.05, 0.3, 0.05, x + 0.24, 8.78, z * 0.98, IRON)); const lamp = [slab(0.46, 0.34, 0.16, 0, 0, 0, 0x2c3134), ...[-0.15, 0, 0.15].map((k) => slab(0.03, 0.3, 0.06, k, 0, -0.1, 0x2c3134))], face = slab(0.4, 0.28, 0.02, 0, 0, 0.085, 0xe9e4d2), m = new Matrix4().makeRotationX(0.75).premultiply(new Matrix4().makeRotationY(z < 0 ? Math.PI : 0)).setPosition(x, 8.6, z * 1.02);
    for (const g of [...lamp, face]) g.applyMatrix4(m); kit.add('paint', lamp); kit.add('plain', face); kit.add('plain', rope(at(x + 0.1, 8.72, z), at(x + 0.5, 9.2, z * 0.6), 0.12, 0.012, 0x1a1c1e, 4, 4));
  }
  // The way up on the left leg, and the box with the switches.
  kit.ladder(at(-19.05, 2.4, 0), at(-19.05, 10.6, 0), at(0, 0, 0.42), 0x9aa1a3); for (let n = 0; n < 7; n++) { const y = 4.4 + n * 0.9, r = (a: number) => at(-19.05 - 0.62 * Math.sin(a), y, -0.34 * Math.cos(a)); for (let k = 0; k < 6; k++) kit.add('steel', rod(0.014, r((k / 6) * Math.PI), r(((k + 1) / 6) * Math.PI), 0x9aa1a3, 4)); } for (const a of [0.5, 1.57, 2.64]) kit.add('steel', rod(0.012, at(-19.05 - 0.62 * Math.sin(a), 4.4, -0.34 * Math.cos(a)), at(-19.05 - 0.62 * Math.sin(a), 9.8, -0.34 * Math.cos(a)), 0x9aa1a3, 4));
  paint(block(0.3, 0.9, 0.7, 17, 3.9, 0, 0x7f898b, 0.02)); kit.add('steel', slab(0.05, 5, 0.2, 17.02, 6.8, 0.1, GALV)); for (let k = 0; k < 2; k++) kit.add('plain', rod(0.02, at(16.98, 4.3, 0.06 + k * 0.07), at(16.98, 9.2, 0.06 + k * 0.07), 0x1a1c1e, 4));
  return kit.root(0, 0);
}
