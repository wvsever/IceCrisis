/** The ships that lie in the harbour: a stern trawler and small fishing boats. The bow looks along +z and the sea stands at y = 0. */
import { SphereGeometry, type BufferGeometry, type Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bar, block, chance, faces, GALV, IRON, Kit, lathe, letters, mix, ring, rod, rope, shade, sheet, slab, smooth, sides, solid, tint, v, YELLOW, type Plan, type Stuff } from '../../../../arctic-engine/built/kit.ts';

export interface Lines {
  /** Behind and ahead at the water, and at the height of the rail. */ stern: readonly [number, number]; bow: readonly [number, number];
  /** Half the width at the rail, t from the stern (0) to the bow (1). */ wide(t: number): number; /** And at the water. */ low(t: number): number;
  /** Height of the rail over the sea, and depth of the keel. */ top(t: number): number; deep: number;
}
/** A place on the right side of the hull. Up to `flat` lines run level, above that they follow the rail. */
export const hullOf = (l: Lines, flat: number) => {
  const high = (t: number, k: number) => k <= 1 ? k * flat : flat + (l.top(t) - flat) * (k - 1);
  return (t: number, k: number, side = 1) => {
    const y = high(t, k), h = Math.max(0, y / l.top(t)), under = Math.max(0, -y / l.deep), x = (l.low(t) + (l.wide(t) - l.low(t)) * h ** 1.5) * Math.sqrt(Math.max(0, 1 - under ** 2.2));
    return v(side * x, y, mix(mix(l.stern[0], l.stern[1], h), mix(l.bow[0], l.bow[1], h ** 1.25), t));
  };
};
export type Hull = ReturnType<typeof hullOf>;
/** Shell, bulwark, deck and rail of a hull. `paint` gives the bands from the keel up; the last one goes on to the rail. */
export function shell(kit: Kit, hull: Hull, l: Lines, flat: number, paint: readonly (readonly [number, number])[], o: { inside: number; deck: number; cap: number; board: (t: number) => number; N?: number; deckStuff?: 'timber' | 'hull' }) {
  const N = o.N ?? 44, thick = 0.09;
  for (const s of [1, -1]) {
    let from = -l.deep / flat;
    for (const [to, colour] of paint) { const a = from; kit.add('hull', sheet((u, w) => hull(u, mix(a, to, w), s), N, to > 1.2 ? 5 : 2, colour, s > 0)); from = to; }
    // The bulwark seen from the deck, with ribs, and a cap on it.
    const deckY = (t: number) => l.top(t) - o.board(t), inner = (t: number, w: number, into = thick) => { const p = hull(t, 2 - (1 - w) * o.board(t) / (l.top(t) - flat), s); p.x = s * Math.max(0, Math.abs(p.x) - into); return p; };
    kit.add('hull', sheet((u, w) => inner(mix(0.004, 0.985, u), w), N, 1, o.inside, s < 0));
    kit.add('hull', sheet((u, w) => { const p = hull(u, 2, s), q = (w - 0.42) * 0.24, e = hull(Math.min(1, u + 0.02), 2, s).sub(hull(Math.max(0, u - 0.02), 2, s)).normalize(); return v(p.x + s * -q * e.z * -1, p.y + 0.045 * Math.sin(w * Math.PI) ** 0.4 - 0.01, p.z - q * Math.abs(e.x)); }, N, 5, o.cap, s < 0));
    for (let t = 0.05; t < 0.95; t += 1.15 / (l.bow[1] - l.stern[1])) { const a = inner(t, 0, thick + 0.02), b = inner(t, 0.95, thick + 0.01); a.x -= s * 0.12; kit.add('hull', bar(0.03, 0.09, a, b, shade(o.inside, 0.88))); }
    kit.add(o.deckStuff ?? 'hull', sheet((u, w) => { const t = mix(0.004, 0.985, u), p = inner(t, 0, 0.02); return v(p.x * w, deckY(t) + 0.05 * (1 - w * w), p.z); }, N, 2, o.deck, s > 0));
  }
}
/** A bar along the hull, outside it. */
export const strake = (kit: Kit, hull: Hull, k: (t: number) => number, t0: number, t1: number, r: number, colour: number, N = 30) => { for (const s of [1, -1]) kit.add('hull', sheet((u, w) => { const t = mix(t0, t1, u), p = hull(t, k(t), s), a = (w - 0.5) * Math.PI; return v(p.x + s * r * Math.cos(a), p.y + r * 1.25 * Math.sin(a), p.z); }, N, 5, colour, s > 0)); };
const thing = (g: BufferGeometry, colour: number, x: number, y: number, z: number) => tint(g.translate(x, y, z), colour);
/** Half an outline with positive x, from the back to the front, made whole. It runs from +z to +x. */
export const mirrored = (half: Plan): Plan => [...[...half].reverse(), ...half.map(([x, z]) => [-x, z] as const)];
/** A dome with an antenna in it, a turning radar and so on, on what carries them. */
export function radar(kit: Kit, p: Vector3, wide: number, turn: number) { kit.add('paint', slab(0.3, 0.24, 0.3, p.x, p.y + 0.12, p.z, 0xd8d8d0), block(wide, 0.13, 0.16, p.x, p.y + 0.33, p.z, 0xe2e0d8, 0.04, [0, turn, 0])); }
function drum(kit: Kit, x: number, y: number, z: number, wide: number, R: number, r: number, load: number, frame: number, stuff: 'cable' | 'net') {
  const a = (r: number, x0: number, x1: number, colour: number, sides = 18) => rod(r, v(x0, y, z), v(x1, y, z), colour, sides, r, true);
  for (const k of [-1, 1]) { kit.add('paint', a(R, x + k * wide / 2, x + k * (wide / 2 + 0.05), frame)); for (let n = 0; n < 6; n++) { const q = (n / 6) * Math.PI * 2; kit.add('paint', bar(0.05, 0.07, v(x + k * (wide / 2 + 0.06), y, z), v(x + k * (wide / 2 + 0.06), y + Math.sin(q) * R * 0.92, z + Math.cos(q) * R * 0.92), shade(frame, 0.8))); } kit.add('paint', solid([[x + k * (wide / 2 + 0.2) + 0.07, z - R * 0.8], [x + k * (wide / 2 + 0.2) - 0.07, z - R * 0.8], [x + k * (wide / 2 + 0.2) - 0.07, z + R * 0.8], [x + k * (wide / 2 + 0.2) + 0.07, z + R * 0.8]] as Plan, y - R * 1.15, [[x + k * (wide / 2 + 0.2) + 0.07, z - 0.18], [x + k * (wide / 2 + 0.2) - 0.07, z - 0.18], [x + k * (wide / 2 + 0.2) - 0.07, z + 0.18], [x + k * (wide / 2 + 0.2) + 0.07, z + 0.18]] as Plan, y + 0.16, shade(frame, 0.9))); }
  if (stuff === 'cable') for (let n = 0; n < 7; n++) kit.add('steel', a(r * (n % 2 ? 1 : 0.96), x - wide / 2 + (n * wide) / 7, x - wide / 2 + ((n + 1) * wide) / 7, load, 14));
  else kit.add('plain', sheet((u, w) => { const q = u * Math.PI * 2, k = r * (1 + 0.07 * Math.sin(w * 21 + q) + 0.06 * Math.sin(q * 3 + w * 9)); return v(x + (w - 0.5) * wide, y + Math.sin(q) * k, z + Math.cos(q) * k); }, 22, 14, load));
}
/** A ball with a rope: floats, buoys and fenders. */
const ball = (r: number, colour: number, x: number, y: number, z: number) => thing(new SphereGeometry(r, 12, 9), colour, x, y, z);

/** 42 metres long and 11 wide, with a ramp in the stern to haul the net over. */
export function trawler() {
  const kit = new Kit(), GREEN = 0x1f4a40, CREAM = 0xbdb9a8, RED = 0x7d3527, HOOD = 0x2c5247, random = chance(5), flat = 0.62;
  const zOf = (t: number) => mix(-20.6, 20.9, t), T = (z: number) => (z + 20.6) / 41.5;
  const l: Lines = {
    stern: [-19.8, -20.6], bow: [18.3, 21.05], deep: 3.4,
    wide: (t) => 5.42 * (t > 0.6 ? (1 - ((t - 0.6) / 0.4) ** 2.5) ** 0.82 : t < 0.24 ? 0.62 + 0.38 * Math.sin((t / 0.24) * Math.PI / 2) : 1) + 0.03,
    low: (t) => 5.36 * (t > 0.52 ? (1 - ((t - 0.52) / 0.48) ** 1.75) : t < 0.26 ? 0.6 + 0.4 * Math.sin((t / 0.26) * Math.PI / 2) : 1) + 0.03,
    top: (t) => { const z = zOf(t); return 3.05 + 2.35 * smooth(0.2, 5.2, z) + 1.35 * smooth(7, 22, z) + 0.18 * Math.max(0, (-8 - z) / 12) ** 2; },
  };
  const hull = hullOf(l, flat), board = (t: number) => 1.05 - 0.1 * smooth(0, 6, zOf(t)), deck = (z: number) => l.top(T(z)) - board(T(z));
  shell(kit, hull, l, flat, [[0.06, RED], [1, 0xcfcabb], [2, GREEN]], { inside: 0xb9b8a9, deck: 0x55594f, cap: 0xd6d2c4, board, N: 56 });
  // The stern: a wall on both sides of the ramp, and the ramp up to the deck.
  const gap = 1.55, back = (x: number, y: number) => v(x, y, hull(0, y < flat ? y / flat : 1 + (y - flat) / (l.top(0) - flat)).z), rail = l.top(0), bands = [[-1.6, 0.04, RED], [0.04, flat, 0xcfcabb], [flat, rail, GREEN]] as const;
  for (const s of [1, -1]) {
    for (const [a, b, colour] of bands) kit.add('hull', faces([0, 1, 2, 3].map((n) => { const e = (k: number, y: number) => { const w = hull(0, y < flat ? y / flat : 1 + (y - flat) / (rail - flat)).x; return s * mix(gap, w, k / 4); }; const q = [back(e(n + 1, a), a), back(e(n, a), a), back(e(n, b), b), back(e(n + 1, b), b)] as const; return s > 0 ? q : [q[1], q[0], q[3], q[2]] as const; }), colour));
    // Walls of the ramp.
    kit.add('hull', faces([[v(s * gap, 0.2, -19.88), v(s * gap, 2, -14.2), v(s * gap, 3.05, -14.2), v(s * gap, rail, -20.55)], [v(s * (gap + 0.16), 3.05, -14.2), v(s * (gap + 0.16), 2, -14.2), v(s * (gap + 0.16), 2, -20.5), v(s * (gap + 0.16), rail, -20.55)], [v(s * gap, 3.05, -14.2), v(s * (gap + 0.16), 3.05, -14.2), v(s * (gap + 0.16), rail, -20.55), v(s * gap, rail, -20.55)]].map((q) => (s < 0 ? [q[3], q[2], q[1], q[0]] : q) as unknown as readonly [Vector3, Vector3, Vector3, Vector3]), 0x8f8c7e));
    kit.add('steel', bar(0.34, 0.12, back(s * 2.3, 0.45).add(v(0, 0, -0.04)), back(s * 2.3, 2.75).add(v(0, 0, -0.04)), 0x59473d), block(0.5, 0.16, 0.6, s * 2.4, rail + 0.06, -20.35, 0x59473d, 0.04));
  }
  kit.add('hull', faces([[v(gap, -0.5, -19.78), v(-gap, -0.5, -19.78), v(-gap, 0.3, -19.9), v(gap, 0.3, -19.9)]], 0x5a463c)); kit.add('steel', faces([[v(-gap, 0.3, -19.9), v(-gap, 2.02, -14.2), v(gap, 2.02, -14.2), v(gap, 0.3, -19.9)]], 0x6a564a));
  strake(kit, hull, () => 1.62, 0.015, 0.93, 0.12, 0x4d3c33); strake(kit, hull, () => 1.18, 0.03, 0.86, 0.1, 0x4d3c33);
  // Ports that let the water off the deck, each with its bars; portholes and the anchor forward.
  for (const s of [1, -1]) {
    for (let z = -15; z < 0; z += 2.3) { const t = T(z), p = hull(t, 1.76, s); kit.add('plain', slab(0.05, 0.3, 0.95, p.x, p.y, p.z, 0x14181a)); for (const d of [-0.2, 0.2]) kit.add('hull', slab(0.09, 0.3, 0.05, p.x, p.y, p.z + d, GREEN)); kit.add('hull', slab(0.09, 0.05, 1.05, p.x, p.y + 0.17, p.z, shade(GREEN, 1.2)), slab(0.09, 0.05, 1.05, p.x, p.y - 0.17, p.z, shade(GREEN, 1.2))); }
    for (const z of [6, 7.9, 9.8, 11.7]) { const p = hull(T(z), 1.55, s), q = p.clone().add(v(s * 0.06, 0, z > 9 ? 0.02 : 0)); kit.add('hull', rod(0.2, p, q, 0xc9c5b6, 14, 0.2, true)); kit.add('glass', rod(0.14, p, q.clone().add(v(s * 0.012, 0, 0)), 0xffffff, 14, 0.14, true)); }
    const a = hull(T(17), 1.62, s), n = v(s * 0.75, -0.15, 0.62).normalize(); kit.add('hull', rod(0.34, a.clone().addScaledVector(n, -0.2), a.clone().addScaledVector(n, 0.1), IRON, 12, 0.38, true)); kit.add('steel', bar(0.13, 0.13, a.clone().addScaledVector(n, 0.16).add(v(0, 0.2, 0)), a.clone().addScaledVector(n, 0.2).add(v(0, -0.75, -0.02)), 0x2b2c2d));
    for (const d of [-1, 1]) kit.add('steel', bar(0.1, 0.24, a.clone().addScaledVector(n, 0.22).add(v(0, -0.75, 0)), a.clone().addScaledVector(n, 0.22).add(v(-s * d * 0.32, -0.42, d * 0.42)), 0x2b2c2d));
    // Letters of the port, and the name.
    const wrap = (z: number, k: number) => (u: number, w: number) => { const q = hull(T(z) + (s < 0 ? u : -u) / 41.5, k + w / 5.2, s); q.x += s * 0.03; q.z += 0.02; return q; };
    kit.add('hull', letters('T-42-IR', 0.85, 0xdedace, wrap(12.6, 1.68))); kit.add('hull', letters('NORDLYS', 0.42, 0xdedace, wrap(16.2, 1.86)));
    kit.tyres([-9.5, -4, 1.5, 7].map((z) => { const p = hull(T(z), 1.4, s); return v(p.x + s * 0.02, p.y - 0.25, p.z); }), Math.PI / 2, 0.36, 1.3);
    // Trawl doors on the quarter.
    const d = hull(T(-11), 1.62, s).x + s * 0.06; kit.add('paint', block(0.13, 1.75, 2.3, d, 1.95, -12.2, 0x6b3f2c, 0.03)); for (const z of [-13.1, -12.5, -11.9, -11.3]) kit.add('paint', slab(0.09, 1.7, 0.1, d + s * 0.05, 1.95, z, 0x482819)); for (const y of [1.12, 2.8]) kit.add('paint', slab(0.12, 0.1, 2.36, d + s * 0.05, y, -12.2, 0x482819)); kit.add('steel', rod(0.022, v(d, 2.8, -12.2), v(s * 3.7, 8.9, -16.8), 0x222426, 4));
  }
  kit.add('hull', letters('NORDLYS', 0.3, 0xdedace, (u, w) => v(-u - 2.42, 2.62 + w, -20.63)));

  // Accommodation, the deck above it and the wheelhouse with windows that lean out at the top.
  const y1 = 7.05, house = mirrored([[4.1, 1.7], [4.1, 11.4], [2.9, 13.1]]); kit.add('paint', solid(house, 1.9, house, y1, CREAM));
  const edge = mirrored([[4.75, 0.6], [4.85, 11.7], [3.4, 14]]); kit.add('paint', solid(edge, y1, edge, y1 + 0.13, 0xc6c2b2)); kit.add('paint', solid(edge.map(([x, z]) => [x * 0.995, z * 0.995] as const), y1 + 0.13, edge.map(([x, z]) => [x * 0.995, z * 0.995] as const), y1 + 0.135, 0x4f5a55));
  const rim = edge.map(([x, z]) => v(x * 0.97, y1 + 0.13, z * 0.975 + 0.05)); kit.rail([rim[3]!, rim[4]!, rim[5]!], 1, 0xd6d3c6); kit.rail([rim[2]!, rim[1]!, rim[0]!], 1, 0xd6d3c6); kit.rail([rim[2]!, rim[3]!], 1, 0xd6d3c6); kit.rail([rim[5]!, rim[0]!], 1, 0xd6d3c6);
  const y2 = 8.35, y3 = 9.42, y4 = 10.05, foot = mirrored([[3.35, 4.6], [3.35, 10.9], [2.1, 12.4]]), sill = foot, head = mirrored([[3.52, 4.45], [3.55, 11.05], [2.2, 12.86]]); kit.add('paint', solid(foot, y1 + 0.1, sill, y2, CREAM), solid(sill, y2, head, y3, CREAM), solid(head, y3, head, y4, CREAM));
  const roof = mirrored([[3.85, 4], [3.9, 11.4], [2.5, 13.35]]); kit.add('paint', solid(roof, y4, roof, y4 + 0.14, 0xc6c2b2)); kit.add('paint', solid(sill.map(([x, z]) => [x * 1.02, z * 1.008] as const), y2 - 0.14, sill.map(([x, z]) => [x * 1.02, z * 1.008] as const), y2 - 0.07, GREEN));
  sides(sill, y2 + 0.03, head, y3 - 0.03).forEach((q, n) => kit.windows(q, [1, 4, 3, 4, 1, 3][n]!, 0.13)); // The outline begins at the corner in front.
  for (const s of [1, -1]) {
    const face = (x: number, y: number, z: number, w: number, h: number) => [v(x, y, z + s * w / 2), v(x, y, z - s * w / 2), v(x, y + h, z - s * w / 2), v(x, y + h, z + s * w / 2)] as const;
    for (const z of [5.9, 7.9, 9.9]) kit.windows(face(s * 4.1, 5.95, z, 0.72, 0.56), 1, 0.02); kit.windows(face(s * 4.1, 3.1, 2.6, 0.5, 0.5), 1, 0.02);
    // A door with handles, a lifebuoy, stairs up the back, and a raft in its drum.
    kit.add('paint', block(0.06, 1.85, 0.8, s * 4.12, y1 - 1.55, 3.4, 0xb9b8aa, 0.02)); for (const y of [0.4, 1.1]) kit.add('steel', slab(0.05, 0.04, 0.22, s * 4.17, y1 - 2.3 + y, 3.1, IRON)); kit.add('plain', ring(0.29, 0.07, 0xc8451f, 16, 6).rotateY(Math.PI / 2).translate(s * 4.17, 6.25, 4.6));
    kit.add('paint', rod(0.36, v(s * 4.25, y1 + 0.6, 2.3), v(s * 4.25, y1 + 0.6, 3.5), 0xe4e2da, 14, 0.36, true)); for (const z of [2.6, 3.2]) kit.add('steel', slab(0.7, 0.3, 0.06, s * 4.25, y1 + 0.28, z, IRON)); kit.add('paint', slab(0.16, 0.22, 0.2, s * 3.75, y4 + 0.24, 12.1, 0x2c3134));
    // Funnels.
    const fx = s * 2.85, fz = 2.7; kit.add('paint', lathe([[0.72, 0], [0.7, 0.9], [0.62, 2.5]], 18, CREAM, fx, y1 + 0.1, fz), lathe([[0.64, 0], [0.61, 0.75]], 18, HOOD, fx, y1 + 2.5, fz), lathe([[0.64, 0], [0.64, 0.07], [0.5, 0.07]], 18, 0x1c1f20, fx, y1 + 3.2, fz), rod(0.17, v(fx, y1 + 2.9, fz), v(fx, y1 + 3.95, fz - 0.12), 0x1c1f20, 10, 0.17), rod(0.09, v(fx + 0.25, y1 + 2.9, fz + 0.2), v(fx + 0.25, y1 + 3.6, fz + 0.15), 0x1c1f20, 8)); for (let n = 0; n < 5; n++) kit.add('plain', slab(0.5, 0.05, 0.05, fx, y1 + 1.2 + n * 0.12, fz - 0.7, 0x2b2f30));
  }
  // The wall towards the working deck: ports, ribs, a floodlight ledge and a pipe.
  kit.windows([v(2.5, 5.55, 1.7), v(-2.5, 5.55, 1.7), v(-2.5, 6.15, 1.7), v(2.5, 6.15, 1.7)], 4, 0.45); for (const x of [-3.95, -0.3, 0.5, 3.95]) kit.add('paint', slab(0.07, 5, 0.06, x, 4.5, 1.67, shade(CREAM, 0.9))); kit.add('paint', slab(8.2, 0.09, 0.1, 0, 4.75, 1.66, HOOD), rod(0.06, v(2.9, 2, 1.6), v(2.9, 7, 1.6), shade(CREAM, 0.85), 7));
  kit.windows([v(-1.2, 5.6, 13.1), v(1.2, 5.6, 13.1), v(1.2, 6.2, 13.1), v(-1.2, 6.2, 13.1)], 2, 0.3); kit.add('paint', block(0.85, 1.95, 0.06, -1.2, 3.1, 1.68, 0x7f8a84, 0.02), block(0.85, 1.95, 0.06, 1.6, 3.1, 1.68, 0x7f8a84, 0.02)); kit.ladder(v(-3.3, 2, 1), v(-3.3, y1 + 1, 1), v(0.5, 0, 0), 0xc9c5b6, 'paint');
  // On the roof: rail, mast with radars and lamps, domes, whips and stays.
  const top = roof.map(([x, z]) => v(x * 0.95, y4 + 0.14, z * 0.97 + 0.1)); kit.rail([top[2]!, top[3]!, top[4]!], 0.9, 0xd6d3c6); kit.rail([top[2]!, top[1]!], 0.9, 0xd6d3c6); kit.snow(0.4, y4 + 0.14, 9.6, 5.6, 4.6, 0.12, 3); kit.snow(0, y1 + 0.135, 2.6, 3.9, 2.6, 0.12, 7);
  const m = (x: number, y: number, z = 6.4) => v(x, y, z); for (const s of [1, -1]) kit.add('paint', rod(0.09, m(s * 0.75, y4, 5.9), m(s * 0.22, 15.2), CREAM, 8, 0.06), rod(0.07, m(s * 0.2, y4, 7.4), m(s * 0.1, 13), CREAM, 7)); for (let y = 10.8; y < 15; y += 0.75) { const w = mix(0.75, 0.22, (y - y4) / 5.15); kit.add('paint', rod(0.035, m(-w, y, mix(5.9, 6.4, (y - y4) / 5.15)), m(w, y, mix(5.9, 6.4, (y - y4) / 5.15)), CREAM, 5)); }
  kit.add('paint', slab(2.6, 0.09, 0.14, 0, 13.4, 6.4, CREAM), slab(1.7, 0.08, 0.12, 0, 14.6, 6.4, CREAM), slab(0.9, 0.06, 0.9, 0, 12.1, 7, CREAM), slab(0.7, 0.06, 0.7, 0, 13.45, 6.8, CREAM), rod(0.05, m(0, 15.1), m(0, 16.3), 0x3a3f41, 6, 0.03)); radar(kit, m(0, 12.13, 7.05), 2.1, 0.35); radar(kit, m(0, 13.48, 6.85), 1.3, -0.5); for (const x of [-1.2, 1.2]) kit.add('plain', slab(0.17, 0.24, 0.17, x, 13.57, 6.4, x > 0 ? 0x2f7a4a : 0xb0301f)); kit.add('plain', slab(0.17, 0.24, 0.17, 0, 14.76, 6.4, 0xeee7c8));
  for (const [x, z, r] of [[2.4, 6, 0.42], [-2.5, 8.3, 0.3]] as const) kit.add('paint', rod(0.07, v(x, y4, z), v(x, y4 + 0.55, z), CREAM, 8), thing(new SphereGeometry(r, 14, 10), 0xe9e7df, x, y4 + 0.6 + r * 0.8, z)); for (const [x, z, h] of [[3.2, 5, 3.6], [-3.2, 5, 4.4], [-1.7, 5, 2.6], [1.6, 5.1, 3]] as const) kit.add('paint', rod(0.018, v(x, y4, z), v(x, y4 + h, z), 0xdcdad2, 4, 0.008));
  kit.add('steel', rope(m(0, 15, 6.4), v(0, 6.6, 20.6), 0.2, 0.018, 0x202224, 6, 4)); for (const s of [1, -1]) kit.add('steel', rod(0.016, m(0, 14.6), v(s * 4.6, y1 + 0.2, 1.1), 0x202224, 4), rod(0.018, m(0, 14.8), v(s * 2.3, 8.55, -0.9), 0x202224, 4));

  // The gantries: legs of box section, a beam with blocks, braces, ladders and wires.
  const box = (w: number, a: Vector3, b: Vector3, d = w * 0.8) => kit.add('paint', bar(w, d, a, b, YELLOW));
  for (const s of [1, -1]) {
    box(0.62, v(s * 3.55, 1.9, -17.1), v(s * 3.2, 9.6, -17.9), 0.55); box(0.34, v(s * 3.6, 2, -12.6), v(s * 3.32, 7.5, -17.5)); kit.add('paint', slab(0.75, 0.75, 0.05, s * 3.02, 9.15, -17.53, shade(YELLOW, 0.9)), slab(1, 0.08, 1, s * 3.55, 2.06, -17.1, shade(YELLOW, 0.8))); kit.ladder(v(s * 3.95, 2.1, -17), v(s * 3.6, 9.9, -17.85), v(0, 0, 0.42), 0x9aa1a3);
    box(0.42, v(s * 3.75, 1.9, -1.2), v(s * 3.55, 8.6, -1.2), 0.42); box(0.2, v(s * 3.6, 7, -1.2), v(s * 2.6, 8.5, -1.2)); kit.ladder(v(s * 3.98, 2.1, -1.2), v(s * 3.8, 8.7, -1.2), v(0, 0, 0.4), 0x9aa1a3); kit.add('steel', rod(0.05, v(s * 3.4, 9.5, -17.6), v(s * 3.5, 8.6, -1.3), 0x8b9396, 6));
    kit.add('steel', rod(0.018, v(s * 1.5, 9.1, -17.8), v(s * 1.3, 2.7, -4.4), 0x222426, 4)); for (const x of [1.5]) { kit.add('steel', slab(0.1, 0.4, 0.1, s * x, 9.12, -17.9, IRON), rod(0.29, v(s * x - 0.08, 8.72, -17.9), v(s * x + 0.08, 8.72, -17.9), 0x5a5f61, 14, 0.29, true)); }
    drum(kit, s * 1.7, 2.75, -4.6, 1.7, 0.72, 0.5, 0x4a4744, HOOD, 'cable');
    kit.add('steel', slab(0.4, 0.2, 0.3, s * 1.4, 9.55, -1.05, 0x2c3134)); kit.add('plain', slab(0.34, 0.14, 0.02, s * 1.4, 9.55, -1.21, 0xe9e4d2));
  }
  kit.add('paint', block(7.2, 0.72, 0.66, 0, 9.85, -17.92, YELLOW, 0.05), block(7.7, 0.46, 0.46, 0, 8.8, -1.2, YELLOW, 0.04)); kit.snow(0, 10.21, -17.92, 6.9, 0.6, 0.12, 2); kit.snow(0, 9.03, -1.2, 7.4, 0.42, 0.09, 4); kit.add('steel', rod(0.24, v(-0.08, 8.95, -17.9), v(0.08, 8.95, -17.9), 0x5a5f61, 14, 0.24, true));
  drum(kit, 0, 3.15, -9.2, 3.5, 1.15, 0.95, 0x2f6a4a, 0x66706e, 'net'); for (let n = 0; n < 9; n++) kit.add('plain', ball(0.15, 0xc46a1c, -1.4 + n * 0.35 + random() * 0.1, 4.05 + random() * 0.12, -9.1 - random() * 0.5));
  // A small crane, a hatch, tubs, and the heap of net aft of the winches.
  kit.add('paint', rod(0.22, v(3.4, 1.9, -6.8), v(3.4, 4.6, -6.8), YELLOW, 10), block(0.5, 0.5, 0.6, 3.4, 4.7, -6.8, YELLOW, 0.04)); box(0.24, v(3.4, 4.8, -6.8), v(1.9, 6.6, -10.4)); box(0.16, v(1.9, 6.6, -10.4), v(1.2, 5.7, -12.2)); kit.add('steel', rod(0.05, v(3.4, 4.1, -7), v(2.6, 5.7, -8.7), 0x9aa1a3, 6), rod(0.014, v(1.2, 5.7, -12.2), v(1.2, 4.5, -12.2), 0x222426, 4), slab(0.12, 0.3, 0.12, 1.2, 4.4, -12.2, IRON));
  kit.add('hull', block(2.3, 0.5, 2, -2.6, 2.3, -1.6, 0x7e877f, 0.04)); for (const [x, z, colour] of [[-4, -7, 0x2d5f7d], [-4, -5.6, 0xb9552a], [-3.9, -6.3, 0x2d5f7d]] as const) kit.add('plain', block(0.95, 0.62, 0.62, x, 2.35 + (z === -6.3 ? 0.62 : 0), z, colour, 0.06));
  kit.add('plain', sheet((u, w) => { const a = u * Math.PI * 2, r = 1 - w; return v(-2.7 + Math.cos(a) * r * 1.5, 1.98 + 0.75 * Math.sin(w * Math.PI / 2) * (1 + 0.16 * Math.sin(a * 5 + w * 8)), -12.6 + Math.sin(a) * r * 1.4); }, 18, 5, 0x3a6d58, true));
  // The foredeck: windlass, bitts, a rail and a boat on its davit.
  const fy = deck(16); kit.add('paint', block(1.5, 0.75, 0.8, 0, deck(15) + 0.4, 15, 0x66706e, 0.05)); for (const s of [1, -1]) kit.add('steel', rod(0.32, v(s * 0.8, deck(15) + 0.55, 15), v(s * 1.15, deck(15) + 0.55, 15), 0x3f4447, 12, 0.3, true), rod(0.12, v(s * 1.3, fy, 16.8), v(s * 1.3, fy + 0.6, 16.8), IRON, 10, 0.12, true)); kit.snow(0, deck(14.3), 14.6, 3.6, 1.3, 0.12, 8);
  kit.add('plain', sheet((u, w) => { const a = w * Math.PI, k = Math.sin(Math.min(1, u * 1.4) * Math.PI / 2 * 0.98 + 0.03) ** 0.6; return v(-5 + Math.cos(a) * 0.62 * k, 9 - 0.62 * Math.sin(a) * k - 0.02, 7.6 - u * 3.4); }, 10, 8, 0xc4511f), ring(0.5, 0.16, 0xc4511f, 16, 7).scale(1, 3, 1).rotateX(Math.PI / 2).translate(-5, 9.02, 5.6)); kit.add('paint', rod(0.09, v(-4.5, y1, 6.8), v(-4.5, 10, 6.8), 0xc9c5b6, 7), rod(0.07, v(-4.5, 10, 6.8), v(-5, 10.35, 5.7), 0xc9c5b6, 6)); kit.add('steel', rod(0.012, v(-5, 10.35, 5.7), v(-5, 9.2, 5.6), 0x202224, 4));
  kit.snow(-1.2, 2.02, -14.5, 2.5, 1.4, 0.1, 5);
  return { kit: kit.root(0.001, 0), lines: [v(4.1, 3.5, -19), v(4.9, 3.4, -11), v(3.6, 6.3, 16.6), v(5.1, 5.6, 8)] };
}

/** 12.5 metres long and 5.1 wide. `kind` moves the wheelhouse forward or aft. */
export function boat(kind: number, paint: number, band: number, name: string) {
  const kit = new Kit(), WHITE = 0xc4c1b2, forward = kind % 2 === 1, flat = 0.34, T = (z: number) => (z + 6) / 12.2;
  const l: Lines = {
    stern: [-5.75, -6.05], bow: [5.25, 6.28], deep: 1.2,
    wide: (t) => 2.5 * (t > 0.55 ? (1 - ((t - 0.55) / 0.45) ** 2.3) ** 0.8 : t < 0.3 ? 0.76 + 0.24 * Math.sin((t / 0.3) * Math.PI / 2) : 1) + 0.02,
    low: (t) => 2.36 * (t > 0.45 ? 1 - ((t - 0.45) / 0.55) ** 1.7 : t < 0.3 ? 0.74 + 0.26 * Math.sin((t / 0.3) * Math.PI / 2) : 1) + 0.02,
    top: (t) => 1.28 + 1.15 * smooth(0.42, 1.08, t) + 0.12 * Math.max(0, 0.25 - t) * 4,
  };
  const hull = hullOf(l, flat), board = () => 0.62, deck = (z: number) => l.top(T(z)) - 0.62;
  shell(kit, hull, l, flat, [[0.1, 0x7a2f22], [1, 0x23282a], [1.78, paint], [2, band]], { inside: 0xc8c6ba, deck: 0x7b8078, cap: 0x6d5236, board, N: 30 });
  const rail = l.top(0); kit.add('hull', ...([[-0.6, 0.034, 0x7a2f22], [0.034, flat, 0x23282a], [flat, rail - 0.21, paint], [rail - 0.21, rail, band]] as const).map(([a, b, colour]) => { const p = (y: number, s: number) => { const q = hull(0, y < flat ? y / flat : 1 + (y - flat) / (rail - flat), s); return q; }; return faces([[p(a, 1), p(a, -1), p(b, -1), p(b, 1)]], colour); }));
  strake(kit, hull, () => 1.62, 0.01, 0.97, 0.06, 0x3a2d22, 22); strake(kit, hull, () => 1.2, 0.01, 0.9, 0.045, 0x3a2d22, 22);
  kit.add('hull', letters(name, 0.21, 0xdedace, (u, w) => v(-u, 0.72 + w, -6.03 - 0.1 * w)));
  for (const s of [1, -1]) {
    kit.add('hull', letters(name, 0.34, 0xdedace, (u, w) => { const q = hull(T(3.7) + (s < 0 ? u : -u) / 12.2, 1.3 + w / 1.7, s); q.x += s * 0.02; q.z += 0.015; return q; }));
    kit.tyres([-3.6, -0.6, 2.2].map((z) => { const p = hull(T(z), 1.3, s); return v(p.x + s * 0.06, p.y - 0.08, p.z); }), Math.PI / 2, 0.24, 0.42);
    for (let z = -4.8; z < 2; z += 1.6) { const p = hull(T(z), 1.42, s); kit.add('plain', slab(0.04, 0.11, 0.4, p.x, p.y, p.z, 0x14181a)); }
  }
  // The wheelhouse on its low trunk.
  const c = forward ? 1.9 : -2.6, y0 = deck(c) - 0.1, y1 = y0 + 1.35, y2 = y1 + 0.72, y3 = y2 + 0.2, foot = mirrored([[1.25, c - 1.35], [1.25, c + 0.95], [0.75, c + 1.4]]), head = mirrored([[1.31, c - 1.4], [1.33, c + 1.02], [0.8, c + 1.62]]);
  kit.add('paint', solid(foot, y0, foot, y1, WHITE), solid(foot, y1, head, y2, WHITE), solid(head, y2, head, y3, WHITE)); const roof = mirrored([[1.5, c - 1.7], [1.52, c + 1.15], [0.95, c + 1.9]]); kit.add('paint', solid(roof, y3, roof, y3 + 0.08, band)); kit.snow(0, y3 + 0.08, c - 0.1, 2.5, 2.7, 0.1, kind + 2);
  sides(foot, y1 + 0.02, head, y2 - 0.02).forEach((q, n) => kit.windows(q, [1, 2, 1, 2, 1, 2][n]!, 0.12)); kit.add('paint', slab(2.6, 0.05, 0.03, 0, y1 - 0.12, c - 1.37, band)); for (const s of [1, -1]) kit.add('paint', slab(0.03, 0.05, 2.3, s * 1.262, y1 - 0.12, c - 0.2, band)); kit.add('paint', block(0.7, 1.55, 0.05, 0.35, y0 + 0.86, c - 1.37, 0x8d7a58, 0.015));
  const trunk = forward ? [0.95, c + 2.5, 1.7] as const : [1.05, c + 2.1, 1.5] as const; kit.add('paint', block(trunk[0] * 2, 0.75, trunk[2], 0, deck(trunk[1]) + 0.3, trunk[1], WHITE, 0.06)); kit.snow(0, deck(trunk[1]) + 0.675, trunk[1], trunk[0] * 1.7, trunk[2] * 0.8, 0.07, 4);
  // Mast with radar and lamps, a boom, stays, whips, exhaust.
  const z = c - 1.1, up = y3 + 2.6; kit.add('paint', rod(0.065, v(0, y3, z), v(0, up, z), band, 8, 0.045), slab(1.3, 0.05, 0.08, 0, y3 + 1.75, z, band), rod(0.09, v(-0.9, y3, z + 0.1), v(-0.9, y3 + 0.8, z), 0x2b2f31, 9)); radar(kit, v(0, y3 + 0.95, z + 0.28), 1, 0.4 + kind); kit.add('paint', slab(0.4, 0.05, 0.5, 0, y3 + 0.94, z + 0.22, band)); for (const x of [-0.6, 0.6]) kit.add('plain', slab(0.12, 0.16, 0.12, x, y3 + 1.86, z, x > 0 ? 0x2f7a4a : 0xb0301f), rod(0.011, v(x * 1.9, y3, z + 0.4), v(x * 1.9, y3 + 2.4, z + 0.4), 0xdcdad2, 4)); kit.add('plain', slab(0.12, 0.16, 0.12, 0, up + 0.06, z, 0xeee7c8));
  kit.add('steel', rod(0.012, v(0, up - 0.1, z), v(0, l.top(1), 6.1), 0x202224, 4)); for (const s of [1, -1]) kit.add('steel', rod(0.012, v(0, up - 0.1, z), v(s * hull(T(forward ? -3 : -5.4), 2).x * 0.98, 1.36, forward ? -3 : -5.4), 0x202224, 4), rod(0.012, v(0, up - 0.1, z), v(s * 1.4, y3 + 0.05, c + 0.6), 0x202224, 4));
  // The working deck: hauler, a small crane, tubs with buoys, a net drum.
  const w = forward ? -2.7 : 1.6, dy = deck(w); if (forward) { drum(kit, 0, dy + 0.75, -4.6, 1.9, 0.62, 0.5, 0x2f6a4a, 0x66706e, 'net'); const arch = [v(-1.75, rail - 0.1, -5.5), v(-1.6, 3.1, -5.5), v(1.6, 3.1, -5.5), v(1.75, rail - 0.1, -5.5)]; for (let n = 1; n < 4; n++) kit.add('paint', rod(0.07, arch[n - 1]!, arch[n]!, band, 8)); }
  else kit.add('paint', rod(0.1, v(-1.5, dy, 2.9), v(-1.5, dy + 1.5, 2.9), YELLOW, 8), bar(0.13, 0.15, v(-1.5, dy + 1.45, 2.9), v(0.2, dy + 2.6, 1.7), YELLOW), bar(0.1, 0.1, v(0.2, dy + 2.6, 1.7), v(0.9, dy + 2.1, 1.2), YELLOW));
  kit.add('steel', rod(0.24, v(1.95, dy + 1.02, w + 0.8), v(2.2, dy + 1.02, w + 0.8), 0x8b9396, 14, 0.2, true), slab(0.2, 0.9, 0.2, 1.9, dy + 0.5, w + 0.8, 0x66706e));
  for (const [x, dz, h, colour] of [[-1.1, 0.5, 0, 0x2d5f7d], [-1.1, -0.35, 0, 0xb9552a], [-1.05, 0.1, 0.46, 0x2d5f7d], [0.5, -0.5, 0, 0xd0cdc0]] as const) kit.add('plain', block(0.72, 0.45, 0.6, x, dy + 0.27 + h, w + dz - 0.9, colour, 0.05)); for (const [x, dz, r, colour] of [[0.55, 0.45, 0.24, 0xc4511f], [0.95, 0.15, 0.2, 0xd6a21f], [0.75, 0.75, 0.2, 0xc4511f]] as const) kit.add('plain', ball(r, colour, x, dy + 0.1 + r, w + dz));
  // A rail around the bow, and bitts.
  for (const s of [1, -1]) { const p = [0.68, 0.78, 0.88, 0.955].map((t) => { const q = hull(t, 2, s); q.x *= 0.94; return q; }); kit.rail(p, 0.62, 0xc9c7bc, 'paint', 0.9, 2); kit.add('steel', rod(0.06, v(s * 0.35, deck(4.6), 4.6), v(s * 0.35, deck(4.6) + 0.42, 4.6), IRON, 8, 0.06, true), rod(0.06, v(s * 1.6, deck(-5.2), -5.2), v(s * 1.6, deck(-5.2) + 0.4, -5.2), IRON, 8, 0.06, true)); }
  kit.add('steel', ring(0.14, 0.03, GALV, 10, 5).rotateY(Math.PI / 2).translate(0, l.top(1) + 0.02, 6.1));
  return { kit: kit.root(0.001, kind * 23), lines: [v(1.75, 1.4, -5.1), v(1.35, 2.25, 4.6)] };
}

/** An old steamer, 34 metres long, that the ice has kept: bow towards +z, keel at y = 0. It comes in the parts that its owner paints. */
export function steamer() {
  const kit = new Kit(), stack = new Kit(), W = 2.4, H = 3, RUST = 0x4c3327, DARK = 0x2c2521, WOOD = 0x6b5947, T = (z: number) => (z + 16.4) / 33.6, flat = 0.5;
  const l: Lines = {
    stern: [-14, -16.4], bow: [14.6, 17.4], deep: W,
    wide: (t) => 3.7 * (t < 0.17 ? Math.sqrt(1 - ((0.17 - t) / 0.17) ** 2) ** 0.85 : t > 0.6 ? (1 - ((t - 0.6) / 0.4) ** 2.3) ** 0.85 : 1) + 0.03,
    low: (t) => 3.6 * (t < 0.3 ? Math.sin((t / 0.3) * Math.PI / 2) ** 0.8 : t > 0.55 ? 1 - ((t - 0.55) / 0.45) ** 1.8 : 1) + 0.03,
    top: (t) => H + 0.5 + 1.5 * smooth(0.45, 1.05, t) + 0.55 * smooth(0.3, -0.05, t),
  };
  const hull = hullOf(l, flat), board = () => 0.95, deck = (z: number) => l.top(T(z)) - 0.95;
  shell(kit, hull, l, flat, [[0, RUST], [1, RUST], [2, RUST]], { inside: RUST, deck: 0x5f5040, cap: RUST, board, N: 64, deckStuff: 'timber' });
  // A bar to rub along the quay, and ports in the bulwark.
  strake(kit, hull, () => 1.66, 0.01, 0.985, 0.08, RUST, 40);
  for (const s of [1, -1]) {
    for (let z = -10; z < 9; z += 2.7) { const p = hull(T(z), 1.8, s); kit.add('plain', slab(0.05, 0.24, 0.7, p.x, p.y, p.z, 0x100f0f)); }
    for (const z of [-11.5, -10, -8.5, -7, -5.5, 10.5, 12]) { const p = hull(T(z), 1.5, s), o = v(s * 0.05, 0, 0); kit.add('steel', rod(0.19, p, p.clone().add(o), 0x4a3a2f, 12, 0.19, true)); kit.add('plain', rod(0.13, p, p.clone().add(o).addScaledVector(o, 0.2), 0x0f1213, 12, 0.13, true)); }
    kit.add('steel', letters('POLARIS', 0.55, 0x9b9384, (u, w) => { const q = hull(T(11.6) + (s < 0 ? u : -u) / 33.6, 1.24 + w / 3.6, s); q.x += s * 0.05; q.z += 0.03; return q; }));
    // The anchor still hangs at the bow, on a few links of chain.
    const a = hull(T(15), 1.45, s), n = v(s * 0.8, -0.1, 0.55).normalize(); kit.add('steel', rod(0.26, a.clone().addScaledVector(n, -0.2), a.clone().addScaledVector(n, 0.08), DARK, 12, 0.3, true)); const h = a.clone().addScaledVector(n, 0.16); for (let k = 0; k < 4; k++) kit.add('steel', ring(0.075, 0.022, DARK, 8, 4).scale(0.7, 1, 1).rotateY(k * 1.57).translate(h.x, h.y - 0.06 - k * 0.12, h.z)); kit.add('steel', bar(0.09, 0.09, h.clone().add(v(0, -0.5, 0)), h.clone().add(v(0, -1.5, 0)), DARK), bar(0.07, 0.07, h.clone().add(v(-0.25 * s, -0.62, 0.3)), h.clone().add(v(0.25 * s, -0.62, -0.3)), DARK)); for (const d of [1, -1]) kit.add('steel', bar(0.08, 0.16, h.clone().add(v(0, -1.5, 0)), h.clone().add(v(-0.28 * s * d, -1.12, 0.36 * d)), DARK));
  }
  // A place where the ice pushed the plates in: dark, with the frames of the hull behind torn edges.
  for (const [z0, z1, k0, k1] of [[4.4, 7.3, 1.14, 1.4], [-9.4, -8, 0.8, 1.1]] as const) for (const s of [1, -1]) {
    const at = (u: number, w: number, out: number) => { const e = 0.5 + 0.5 * Math.sin(u * 9 + z0), p = hull(T(mix(z0, z1, u + 0.06 * Math.sin(w * 8))), mix(k0 + 0.06 * e, k1 - 0.09 * Math.sin(u * 13 + 1) ** 2 - 0.12 * Math.abs(u * 2 - 1) ** 3, w), s); p.x += s * out; return p; };
    kit.add('plain', sheet((u, w) => at(u, w, 0.03), 14, 2, 0x0b0b0c, s > 0)); for (const u of [0.16, 0.38, 0.6, 0.83]) kit.add('steel', bar(0.05, 0.05, at(u, 0.02, 0.03), at(u, 0.98, 0.02), 0x54382a)); for (let k = 0; k < 10; k++) kit.add('steel', bar(0.02, 0.09, at(k / 10, 1, 0.03), at((k + 1) / 10, 1, 0.05), 0x5b3c2b), bar(0.02, 0.07, at(k / 10, 0, 0.05), at((k + 1) / 10, 0, 0.03), 0x5b3c2b));
  }
  // The deck house, the boat deck on its pillars, and the bridge.
  const PALE = 0xa9a08c, y0 = 2.4, y1 = 5.05, house = mirrored([[2.45, -10.9], [2.45, -3], [1.7, -2]]); kit.add('paint', solid(house, y0, house, y1, PALE)); const boats = mirrored([[3.1, -11.6], [3.2, -2.6], [2, -1.2]]); kit.add('paint', solid(boats, y1, boats, y1 + 0.13, 0x8d8371));
  const foot = mirrored([[1.85, -5.7], [1.85, -2.7], [1.2, -1.9]]), y2 = y1 + 1.05, y3 = y2 + 0.8, y4 = y3 + 0.35; kit.add('paint', solid(foot, y1 + 0.1, foot, y4, PALE)); const roof = mirrored([[2.25, -6.1], [2.3, -2.4], [1.45, -1.2]]); kit.add('paint', solid(roof, y4, roof, y4 + 0.11, 0x8d8371));
  sides(foot, y2, foot, y3).forEach((q, n) => kit.windows(q, [1, 3, 2, 3, 1, 3][n]!, 0.2, 0x54402f)); kit.snow(0, y4 + 0.11, -3.9, 3.7, 4, 0.2, 2); kit.snow(0, y1 + 0.13, -9.4, 5.2, 3.6, 0.22, 5); kit.snow(0, y1 + 0.13, -1.9, 2.6, 0.9, 0.12, 8);
  for (const s of [1, -1]) {
    const face = (z: number, w: number, y: number, h: number) => [v(s * 2.45, y, z + s * w / 2), v(s * 2.45, y, z - s * w / 2), v(s * 2.45, y + h, z - s * w / 2), v(s * 2.45, y + h, z + s * w / 2)] as const; for (const z of [-10, -7.4, -6, -4.6]) kit.windows(face(z, 0.62, 3.75, 0.55), 1, 0.02, 0x54402f);
    kit.add('plain', slab(0.04, 1.75, 0.75, s * 2.45, 3.45, -8.7, 0x0d0d0e)); kit.add('paint', slab(0.05, 1.75, 0.72, s * 2.75, 3.45, -8.15, 0x7d6a55, [0, s * 0.9, 0])); for (let z = -11; z < -2; z += 2.1) kit.add('steel', rod(0.045, v(s * 3.02, 2.6, z), v(s * 3.05, y1, z), RUST, 6));
    // Rails, bent and with gaps; ice hangs from the edge of the deck.
    kit.rail([v(s * 3.05, y1 + 0.13, -11.4), v(s * 3.1, y1 + 0.13, -7.2)], 0.9, RUST, 'steel', 1.05); kit.rail([v(s * 3.12, y1 + 0.13, -4.6), v(s * 3.12, y1 + 0.13, -2.8)], 0.9, RUST, 'steel', 0.9); kit.add('steel', rod(0.026, v(s * 3.1, y1 + 1.03, -7.2), v(s * 3.45, y1 + 0.35, -6), RUST, 5), rod(0.014, v(s * 3.1, y1 + 0.73, -7.2), v(s * 3.3, y1 + 0.2, -6.4), RUST, 4));
    for (let k = 0; k < 26; k++) { const z = -11.4 + k * 0.34, q = 0.1 + 0.42 * Math.abs(Math.sin(k * 2.17 + s)) ** 3; kit.add('plain', rod(0.004, v(s * 3.12, y1 + 0.02 - q, z), v(s * 3.12, y1 + 0.02, z), 0xcfe3ec, 5, 0.012 + q * 0.06)); }
    // Davits, with one boat left on one of its ropes.
    for (const z of [-9.6, -6.4]) kit.add('steel', rod(0.075, v(s * 2.85, y1, z), v(s * 2.85, y1 + 1.6, z), RUST, 8), rod(0.07, v(s * 2.85, y1 + 1.6, z), v(s * 3.25, y1 + 2.1, z), RUST, 7), rod(0.06, v(s * 3.25, y1 + 2.1, z), v(s * 3.75, y1 + 2.15, z), RUST, 7));
    // Cowls to let air below.
    const cx = s * 1.5, cz = -6.9; kit.add('paint', rod(0.17, v(cx, y1, cz), v(cx, y1 + 1.1, cz), PALE, 12), lathe([[0.17, 0], [0.24, 0.2], [0.36, 0.42], [0.38, 0.44], [0.3, 0.36], [0.05, 0.1]], 14, PALE).rotateX(1.35).translate(cx, y1 + 1.12, cz - 0.14)); kit.add('plain', rod(0.32, v(cx, y1 + 1.215, cz + 0.255), v(cx, y1 + 1.217, cz + 0.265), 0x0d0d0e, 14, 0.32, true));
    for (const z of [9.3, 13.3, -12.8]) kit.add('steel', rod(0.1, v(s * (z > 13 ? 1.2 : 2.3), deck(z), z), v(s * (z > 13 ? 1.2 : 2.3), deck(z) + 0.5, z), DARK, 9, 0.13, true));
  }
  { const g = [sheet((u, w) => { const a = w * Math.PI, k = Math.sin(mix(0.04, 0.96, u) * Math.PI) ** 0.45; return v(Math.cos(a) * 0.75 * k, -0.72 * Math.sin(a) * k, mix(-2, 2, u)); }, 12, 8, 0xa39b88), bar(0.07, 0.07, v(0, -0.73, -1.6), v(0, -0.73, 1.6), 0x5b4636), ...[-0.9, 0, 0.9].map((z) => slab(1.3, 0.04, 0.2, 0, -0.12, z, WOOD))]; for (const e of g) e.rotateX(0.62).rotateY(0.08).translate(3.85, 4.85, -8.05); kit.add('plain', g[0]!); kit.add('timber', g.slice(1)); kit.add('plain', rod(0.02, v(3.75, y1 + 2.15, -9.6), v(3.78, 5.92, -9.45), 0x3a342b, 4), rod(0.02, v(3.75, y1 + 2.15, -6.4), v(3.8, 5.4, -6.35), 0x3a342b, 4)); }
  // The funnel in its bands, with stays, and what stands before it.
  const fun = (h: number) => v(0, y1 + 0.1 + h, -8.2 - h * 0.1), up = -0.1; const pipe = (points: readonly (readonly [number, number])[], colour: number, h: number) => { const p = fun(h); return lathe(points, 22, colour).rotateX(up).translate(p.x, p.y, p.z); };
  stack.add('paint', pipe([[0.95, 0], [0.9, 0.1], [0.86, 2.2]], 0x5d2a20, 0), pipe([[0.87, 0], [0.86, 0.5]], 0x9d9584, 2.2), pipe([[0.86, 0], [0.84, 0.95], [0.92, 0.97], [0.92, 1.06], [0.76, 1.06], [0.74, 0.3]], 0x1f1b1a, 2.7)); for (const h of [0.9, 2.18, 2.72]) stack.add('paint', pipe([[0.86, 0], [0.915, 0.01], [0.915, 0.06], [0.86, 0.07]], 0x3a241c, h)); stack.add('paint', rod(0.07, v(0, y1, -7.2), v(0, y1 + 3.9, -7.55), 0x3a241c, 8)); kit.add('plain', pipe([[0.75, 0], [0, 0]], 0x0a0a0a, 3.3)); for (const [x, z] of [[2.6, -10.6], [-2.6, -10.6], [2.6, -6.2], [-2.6, -6.2]] as const) kit.add('steel', rod(0.013, fun(2.75).add(v(Math.sign(x) * 0.8, 0, 0)), v(x, y1 + 0.13, z), DARK, 4));
  // Forward: hatches under old canvas, a winch, the mast with its derricks, crow's nest and stays, the windlass.
  for (const [z, d] of [[1.6, 2.4], [9.6, 1.8]] as const) { kit.add('steel', block(2.7, 0.75, d, 0, deck(z) + 0.3, z, RUST, 0.04)); kit.add('timber', block(2.5, 0.12, d - 0.15, 0, deck(z) + 0.72, z, WOOD, 0.03)); kit.snow(0, deck(z) + 0.78, z, 2.3, d - 0.3, 0.16, z); }
  const my = deck(5.6), top = v(0, 13.4, 5.6), IRONED = 0x54402f; kit.add('steel', rod(0.21, v(0, my, 5.6), v(0, 10.6, 5.6), IRONED, 11, 0.16), rod(0.1, v(0, 10.3, 5.85), v(0, 13.6, 5.85), WOOD, 8, 0.05), slab(1.9, 0.1, 0.14, 0, 10.4, 5.6, IRONED), rod(0.5, v(0, 8.7, 6.05), v(0, 9.75, 6.05), 0x4a3a2f, 12, 0.56), rod(0.5, v(0, 8.7, 6.05), v(0, 8.72, 6.05), 0x4a3a2f, 12, 0.5, true)); kit.snow(0, 9.1, 6.05, 0.9, 0.9, 0.2, 3);
  for (const [a, b] of [[v(0.35, my + 1.1, 5.2), v(1.7, 7.9, 0.2)], [v(-0.3, my + 1.1, 6), v(-1, 6.6, 11.4)]] as const) kit.add('steel', rod(0.1, a, b, IRONED, 8, 0.07), rod(0.013, b, v(0, 10.3, 5.6), DARK, 4)); kit.add('steel', rod(0.012, v(1.7, 7.9, 0.2), v(1.75, 5.6, 0.25), DARK, 4), slab(0.12, 0.26, 0.1, 1.75, 5.5, 0.25, DARK));
  for (const s of [1, -1]) for (const z of [4.1, 5, 6.4]) { const p = hull(T(z), 1.98, s); p.x *= 0.97; kit.add('steel', rod(0.016, p, v(s * 0.15, 10.4, 5.6), DARK, 4)); } for (let k = 1; k < 13; k++) { const p = hull(T(4.1), 1.98, 1), q = hull(T(5), 1.98, 1), m = v(0.15, 10.4, 5.6); kit.add('plain', rod(0.01, p.clone().lerp(m, k / 14), q.clone().lerp(m, k / 14), 0x3a342b, 3)); }
  kit.add('steel', rope(top, v(0, 5.4, 16.9), 0.15, 0.016, DARK, 6, 4), rope(top, v(0, 10.9, -12.6), 0.9, 0.013, DARK, 10, 4)); kit.add('steel', rod(0.13, v(0, deck(-12.6), -12.6), v(0, 11, -12.6), IRONED, 9, 0.07), block(1.3, 0.6, 0.8, 0, deck(12.2) + 0.33, 12.2, IRONED, 0.05)); for (const s of [1, -1]) kit.add('steel', rod(0.013, v(0, 10.8, -12.6), v(s * 2.4, 3.7, -14.2), DARK, 4), rod(0.27, v(s * 0.7, deck(12.2) + 0.45, 12.2), v(s * 1, deck(12.2) + 0.45, 12.2), DARK, 11, 0.24, true)); drum(kit, 0, deck(3.7) + 0.65, 3.7, 1, 0.42, 0.26, 0x3e3029, IRONED, 'cable');
  // Drifts on the deck, against the side that the wind left alone.
  for (const [x, z, w, d, h] of [[2.3, 3.4, 1.7, 5, 0.5], [-2.2, 7, 1.6, 4, 0.35], [0, 14, 2.4, 3, 0.4], [-0.6, -13.4, 3.6, 2.6, 0.4], [2, -1, 1.8, 1.6, 0.35]] as const) kit.snow(x, deck(z) + 0.02, z, w, d, h, z);
  kit.root(9); stack.root(9); for (const k of [kit, stack]) for (const g of [...k.parts.values()].flat()) g.translate(0, W, 0);
  const all = (k: Kit, ...stuff: Stuff[]) => mergeGeometries(stuff.flatMap((s) => k.parts.get(s) ?? []))!; for (const g of kit.parts.get('glass')!) tint(g, 0x0c1012);
  return { hull: all(kit, 'hull'), pale: all(kit, 'paint'), funnel: all(stack, 'paint'), dark: all(kit, 'steel', 'timber', 'plain', 'glass') };
}
