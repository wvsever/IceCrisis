/**
 * The game's own icebreaker: 104 metres long and 21 wide, with the outline that the rules know. The bow looks along +z, starboard is -x and the sea stands at y = 0.
 * Its lamps are not here but in SHIP_LAMPS of passage-plan.ts, as a test build shows another ship with the same ones.
 */
import { SphereGeometry, type BufferGeometry, type Vector3 } from 'three';
import { bar, block, chance, faces, GALV, IRON, Kit, letters, mix, ring, rod, rope, shade, sheet, sides, slab, smooth, solid, tint, v, type Plan } from '../../../../arctic-engine/built/kit.ts';
import { lightUp } from './lamp-bodies.ts';
import { hullOf, mirrored, radar, shell, strake, type Lines } from './vessels.ts';

const RED = 0x8e2413, WHITE = 0xcdd0cb, BLACK = 0x191b1d, YELLOW = 0xb98a2c, DECK = 0x3c4a45, ORANGE = 0xc4511f, GREY = 0x858c8c, FRAME = 0x34393b;
/** Metres behind the bow, as shipbuilders count, to z. */
const Z = (m: number) => 52 - m;
/** A house from `a` to `b` metres behind the bow: the front is cut by `nose` lengthwise and `cut` sideways. Walls in turn: port bow, port side, back, starboard side, starboard bow, front. */
const outline = (half: number, a: number, b: number, nose: number, cut: number): Plan => mirrored([[half, Z(b)], [half, Z(a) - nose], [half - cut, Z(a)]]);
const grown = (p: Plan, by: number): Plan => p.map(([x, z]) => { const m = p.reduce((s, q) => s + q[1], 0) / p.length; return [x + Math.sign(x) * by, z + Math.sign(z - m) * by] as const; });
type Quad = readonly [Vector3, Vector3, Vector3, Vector3];

/** Its parts, and its windows with the light behind them. */
export function icebreaker(): { kit: Kit; glow: BufferGeometry[] } {
  const kit = new Kit(), random = chance(104), glow: BufferGeometry[] = [], flat = 1.3, T = (z: number) => (z + 52) / 104;
  const curve = (stops: readonly (readonly [number, number])[]) => (m: number) => { let k = 1; while (k < stops.length - 1 && stops[k]![0] < m) k++; const [a, p] = stops[k - 1]!, [b, q] = stops[k]!; return mix(p, q, smooth(a, b, Math.max(a, Math.min(b, m)))); };
  const rail = curve([[0, 13], [18, 10.5], [40, 8.95], [76, 8.5], [104, 8.65]]), floor = curve([[0, 11.2], [18, 9], [40, 7.6], [76, 7.2], [104, 7.4]]), m = (t: number) => 104 * (1 - t);
  const l: Lines = {
    stern: [-50.3, -52], bow: [43.2, 52], deep: 4,
    wide: (t) => 10.45 * (t > 0.67 ? Math.sqrt(Math.max(0, 1 - ((t - 0.67) / 0.33) ** 2.5)) : t < 0.22 ? 0.86 + 0.14 * Math.sin((t / 0.22) * Math.PI / 2) : 1) + 0.04,
    low: (t) => 10.2 * (t > 0.64 ? Math.max(0, 1 - ((t - 0.64) / 0.36) ** 2.2) ** 0.63 : t < 0.2 ? 0.7 + 0.3 * Math.sin((t / 0.2) * Math.PI / 2) : 1) + 0.04,
    top: (t) => rail(m(t)),
  };
  const hull = hullOf(l, flat), deck = (z: number) => floor(52 - z);
  shell(kit, hull, l, flat, [[0.27, 0x471c16], [1, BLACK], [2, RED]], { inside: WHITE, deck: DECK, cap: WHITE, board: (t) => rail(m(t)) - floor(m(t)), N: 110 });
  // The stern: a flat plate in the bands of the sides, with a watertight door and the name.
  const back = (y: number, s: number) => hull(0, y < flat ? y / flat : 1 + (y - flat) / (l.top(0) - flat), s);
  for (const [a, b, colour] of [[-3, 0.35, 0x471c16], [0.35, flat, BLACK], [flat, 5, RED], [5, l.top(0) - 1.1, RED], [l.top(0) - 1.1, l.top(0), WHITE]] as const) kit.add('hull', ...[0, 1, 2, 3, 4, 5].map((n) => { const e = (k: number, y: number) => back(y, 1).setX(back(y, 1).x * (1 - k / 3)); return faces([[e(n, a), e(n + 1, a), e(n + 1, b), e(n, b)]], colour); }));
  kit.add('hull', block(4.4, 3.1, 0.24, 0, 4.4, -51.72, shade(RED, 0.92), 0.06), ...[-1.2, 0, 1.2].map((x) => slab(0.18, 2.6, 0.12, x, 4.4, -51.87, shade(RED, 0.8)))); for (const x of [-1.2, 1.2]) kit.add('steel', slab(0.4, 0.3, 0.3, x, 6.05, -51.95, IRON));
  kit.add('hull', letters('ISBJORN', 0.85, WHITE, (u, w) => v(-u, 6.55 + w, -52.02))); for (const s of [1, -1]) for (const x of [2.4, 6.6]) kit.add('steel', ring(0.34, 0.1, IRON, 14, 7).scale(1.25, 1, 1).translate(s * x, 7.85, -51.98));
  strake(kit, hull, (t) => 2 - 0.55 / (l.top(t) - flat), 0.01, 0.985, 0.13, 0x6d1c10, 90); strake(kit, hull, (t) => 1 + 0.85 / (l.top(t) - flat), 0.01, 0.85, 0.16, 0x222425, 70);
  const at = (z: number, y: number, s: number, out = 0) => { const p = hull(T(z), y < flat ? y / flat : 1 + (y - flat) / (l.top(T(z)) - flat), s); p.x += s * out; return p; };
  const pane = (q: Quad) => kit.windows(q, 1, 0.02, FRAME);
  for (const s of [1, -1]) {
    // Two rows of portholes, ports that let the water off the deck, outlets with rust below them.
    for (const [y, from, step, many, r] of [[5.2, 24, 2.6, 26, 0.21], [3.4, 29, 5.2, 8, 0.19]] as const) for (let n = 0; n < many; n++) { const p = at(Z(from + n * step), y, s), out = v(s * 0.07, 0, 0); kit.add('hull', rod(r + 0.07, p.clone().sub(out), p.clone().add(out), shade(RED, 1.15), 14, r + 0.05, true)); kit.add('glass', rod(r, p, p.clone().add(out).add(v(s * 0.012, 0, 0)), 0xffffff, 14, r, true)); }
    for (let n = 0; n < 14; n++) { const z = Z(21 + 5.6 * n), p = at(z, deck(z) + 0.2, s, 0.01); kit.add('plain', slab(0.05, 0.36, 1.2, p.x, p.y, p.z, 0x0f1112)); for (const d of [-0.3, 0, 0.3]) kit.add('hull', slab(0.09, 0.36, 0.05, p.x, p.y, p.z + d, RED)); }
    for (const k of [36, 47, 63, 71]) { const p = at(Z(k), 2.7, s, 0.03); kit.add('steel', rod(0.16, p, p.clone().add(v(s * 0.1, 0, 0)), 0x39302c, 10, 0.2, true)); kit.add('plain', sheet((u, w) => at(Z(k) + (u - 0.5) * (0.34 + w * 0.2), 2.55 - w * 1.35, s, 0.012), 1, 4, 0x4a2113, s < 0)); }
    // The ice belt, scoured by the floes: long bare grazes at the height of the ice.
    for (let n = 0; n < 22; n++) { const from = 14 + random() * 72, long = 1.2 + random() * 5, y = 1.5 + random() * 2.6, wide = 0.04 + random() * 0.1; kit.add('steel', sheet((u, w) => at(Z(from + u * long), y + (w - 0.5) * wide * Math.sin(u * Math.PI), s, 0.016), 8, 1, n % 3 ? 0x6b2a1c : 0x8d8a84, s > 0)); }
    // The name in letters as high as a man, and the anchor in its pocket.
    kit.add('hull', letters('ISBJORN', 1.7, WHITE, (u, w) => at(Z(20.6) + (s < 0 ? u : -u), 5.9 + w, s, 0.035)));
    const a = at(Z(9), 8, s), out = v(s * 0.8, -0.2, 0.5).normalize(); kit.add('hull', rod(0.75, a.clone().addScaledVector(out, -0.35), a.clone().addScaledVector(out, 0.12), 0x4c1a12, 18, 0.82, true)); const h = a.clone().addScaledVector(out, 0.28); kit.add('steel', bar(0.24, 0.24, h, h.clone().add(v(0, -2.1, 0)), IRON)); for (const d of [1, -1]) kit.add('steel', bar(0.2, 0.44, h.clone().add(v(0, -2.1, 0)), h.clone().add(v(-s * d * 0.5, -1.35, d * 0.85)), IRON));
    // Frozen spray on the shoulders of the bow.
    kit.add('ice', sheet((u, w) => { const z = Z(1.2 + u * 24), y = rail(52 - z) + 0.06 - w * (0.5 + 1.1 * Math.abs(Math.sin(u * 23 + s)) * (1 - u) + 0.3 * Math.sin(u * 61) ** 2); return at(z, y, s, 0.03 + 0.14 * Math.sin(w * Math.PI) * (1 - u * 0.7)); }, 70, 4, 0xffffff, s > 0));
  }

  // Five tiers of cabins, each with a deck around it, and a stair on both sides.
  const tiers = [[8.7, 30, 71.5, 4.2, 3.2, 14, 6], [8.3, 31.2, 67.5, 3.6, 2.8, 12, 5], [7.6, 32.4, 61, 3, 2.4, 9, 5], [7, 33.4, 50, 2.6, 2.2, 5, 5]] as const, ys = [7.35, 10.45, 13.25, 16.05, 18.85] as const;
  const row = ([a, b, c, d]: Quad, many: number, y: number, from: number, to: number, wide = 0.72, high = 0.86) => { const long = b.distanceTo(a), tall = d.distanceTo(a), p = (u: number, h: number) => a.clone().lerp(b, u / long).lerp(d.clone().lerp(c, u / long), h / tall); for (let n = 0; n < many; n++) { const u = mix(from, long - to, many > 1 ? n / (many - 1) : 0.5); pane([p(u - wide / 2, y), p(u + wide / 2, y), p(u + wide / 2, y + high), p(u - wide / 2, y + high)]); } };
  const door = ([a, b]: Quad, u: number) => { const long = b.distanceTo(a), p = a.clone().lerp(b, u / long), way = b.clone().sub(a).normalize(), n = v(-way.z, 0, way.x), turn = Math.atan2(n.x, n.z); kit.add('paint', block(0.95, 2, 0.1, p.x + n.x * 0.03, p.y + 1.06, p.z + n.z * 0.03, shade(WHITE, 0.9), 0.03, [0, turn, 0]), block(0.76, 1.82, 0.1, p.x + n.x * 0.07, p.y + 1.06, p.z + n.z * 0.07, 0x7a2a17, 0.03, [0, turn, 0])); };
  tiers.forEach(([half, a, b, nose, cut, many, front], n) => {
    const y0 = n ? ys[n]! : 7.2, y1 = ys[n + 1]!, plan = outline(half, a, b, nose, cut), out = [0.95, 1.05, 1.2, 1.5][n]!, edge = outline(half + out, a - 0.7, b + [1, 1.4, 1.6, 3.2][n]!, nose + 0.3, cut + 0.4), y = y1 - y0 - 1.62;
    kit.add('paint', solid(plan, y0 - 0.1, plan, y1 - 0.14, WHITE), solid(edge, y1 - 0.18, edge, y1, WHITE), solid(grown(edge, -0.07), y1, grown(edge, -0.07), y1 + 0.012, DECK));
    const w = sides(plan, y0, plan, y1); row(w[0]!, 2, y, 1.1, 1.1); row(w[4]!, 2, y, 1.1, 1.1); row(w[5]!, front, y, 1, 1); for (const k of [1, 3]) { row(w[k]!, many, y, 2.7, 2.7); door(w[k]!, 1.3); door(w[k]!, b - a - nose - 1.3); } row(w[2]!, 4, y, 3.4, 3.4); door(w[2]!, 1.7); door(w[2]!, half * 2 - 1.7);
    const line = grown(edge, -0.1).map(([x, z]) => v(x, y1, z)); kit.rail([line[2]!, line[1]!, line[0]!, line[5]!, line[4]!, line[3]!, line[2]!], 1.05, GREY, 'paint', 1.7, 2);
    // Knees under the deck, and snow where the wind left it.
    for (const s of [1, -1]) for (let k = a + nose + 1; k < b; k += 2.6) kit.add('paint', bar(0.07, 0.16, v(s * half, y1 - 0.6, Z(k)), v(s * (half + out - 0.1), y1 - 0.24, Z(k)), shade(WHITE, 0.92)));
    kit.snow(0, y1 + 0.012, Z(a) - 0.2, half * 1.5, 0.9, 0.2, n); for (const s of [1, -1]) kit.snow(s * (half + out * 0.5), y1 + 0.012, Z(mix(a, b, 0.4 + n * 0.1)), out * 0.8, 7 - n, 0.14, n + s);
    for (const s of [1, -1]) { kit.add('plain', ring(0.36, 0.085, ORANGE, 18, 7).rotateY(Math.PI / 2).translate(s * (half + 0.12), y0 + 1.55, Z(b) + 4.2)); }
  });
  for (const s of [1, -1]) for (const [x, k0, y0, k1, y1] of [[9, 75.2, 7.3, 72.4, 10.46], [7, 70.9, 10.46, 68.3, 13.26], [7, 64.9, 13.26, 62.3, 16.06], [6.4, 55.4, 16.06, 53, 18.86]] as const) {
    const a = v(s * x, y0, Z(k0)), b = v(s * x, y1, Z(k1)); for (const d of [-0.38, 0.38]) { kit.add('steel', bar(0.05, 0.22, a.clone().add(v(d, 0, 0)), b.clone().add(v(d, 0, 0)), GREY)); kit.rail([a.clone().add(v(d, 0.1, 0)), b.clone().add(v(d, 0.1, 0))], 0.95, GREY, 'steel', 1.4, 1); }
    for (let n = 1; n < 12; n++) { const p = a.clone().lerp(b, n / 12); kit.add('steel', slab(0.74, 0.04, 0.24, p.x, p.y, p.z, GALV)); }
  }

  // The bridge: windows all around that lean out at the top, and wings over the whole width.
  const yb = 18.9, foot = outline(10.3, 33.4, 43.6, 2.6, 5.6), under = grown(foot, 0.5), sill = 1.15, head = 2.45, lean = grown(foot, 0.22), roof = grown(foot, 0.85), top = 22.1;
  kit.add('paint', solid(under, yb - 0.25, under, yb + 0.05, WHITE), solid(foot, yb, foot, yb + sill, WHITE), solid(lean, yb + head, lean, top - 0.2, WHITE), solid(roof, top - 0.22, roof, top, WHITE), solid(grown(roof, -0.08), top, grown(roof, -0.08), top + 0.012, 0x7d8481), solid(grown(foot, -0.35), yb + sill, grown(foot, -0.35), yb + head, 0x24292c));
  sides(foot, yb + sill, lean, yb + head).forEach((q, n) => kit.windows(q, [5, 5, 12, 5, 5, 7][n]!, 0.14, 0x2b3032));
  kit.add('paint', ...sides(grown(foot, 0.012), yb + 0.5, grown(foot, 0.012), yb + 0.72).map((q) => faces([q], RED)));
  { const r = grown(roof, -0.12).map(([x, z]) => v(x, top, z)); kit.rail([r[2]!, r[1]!, r[0]!, r[5]!, r[4]!, r[3]!, r[2]!], 1, GREY, 'paint', 1.8, 2); } kit.snow(4.6, top + 0.012, Z(37), 6, 3, 0.18, 3); kit.snow(-5, top + 0.012, Z(39), 5, 3.4, 0.16, 7);
  // The mast with a lookout, radars and domes.
  const cabin = outline(1.9, 38.2, 42.6, 0.8, 0.8); kit.add('paint', solid(cabin, top, cabin, top + 2.6, WHITE), solid(grown(cabin, 0.5), top + 2.5, grown(cabin, 0.5), top + 2.64, WHITE)); sides(cabin, top + 1.15, cabin, top + 1.85).forEach((q, n) => { if (n !== 2) kit.windows(q, n % 5 ? 2 : 1, 0.2, FRAME); });
  { const r = grown(cabin, 0.42).map(([x, z]) => v(x, top + 2.64, z)); kit.rail([...r, r[0]!], 1, GREY, 'paint', 1.3, 2); }
  const mz = Z(40.6), my = top + 2.6; kit.add('paint', rod(0.5, v(0, my, mz), v(0, my + 11.4, mz), WHITE, 14, 0.24)); for (const s of [1, -1]) kit.add('paint', rod(0.14, v(s * 1.7, my, mz - 1.4), v(s * 0.3, my + 6.6, mz), WHITE, 8, 0.1), rod(0.014, v(s * 9.5, top + 1, Z(43.2)), v(s * 0.2, my + 9.4, mz), 0x222426, 4), rod(0.03, v(s * 2.6, my + 7.6, mz), v(s * 2.6, my + 10, mz), 0xe0dfd8, 5, 0.012));
  for (const [h, w] of [[7.6, 6], [9.2, 4.4], [10.7, 2.4]] as const) kit.add('paint', slab(w, 0.14, 0.2, 0, my + h, mz, WHITE)); for (const [h, w, turn, way] of [[2, 3.6, 0.3, 1], [3.9, 2.8, -0.4, 1], [6, 2, 0.9, -1]] as const) { kit.add('paint', slab(1.2, 0.1, 1.5, 0, my + h, mz + way * 0.9, WHITE), bar(0.1, 0.12, v(0, my + h - 0.8, mz + way * 0.3), v(0, my + h - 0.05, mz + way * 1.4), WHITE)); radar(kit, v(0, my + h + 0.05, mz + way * 1.15), w, turn); }
  const dome = (x: number, y: number, z: number, r: number) => kit.add('paint', rod(r * 0.42, v(x, y, z), v(x, y + 0.9, z), WHITE, 14), tint(new SphereGeometry(r, 24, 16).translate(x, y + 0.75 + r, z), 0xd9dbd6)); dome(6.2, top, mz, 1.35); dome(-6.2, top, mz, 1.1); dome(8.7, top, Z(42), 0.5); dome(-8.7, top, Z(42), 0.5); for (const [x, r] of [[2.1, 0.55], [-2.1, 0.55]] as const) kit.add('paint', tint(new SphereGeometry(r, 16, 11).translate(x, my + 5.6, mz), 0xd9dbd6), slab(Math.abs(x) * 1.2, 0.1, 0.14, x * 0.5, my + 5, mz, WHITE));
  kit.add('steel', rope(v(0, my + 11, mz), v(0, 18.3, Z(3.9)), 1.2, 0.02, 0x202224, 12, 4));

  // Two funnels on their casing, and the houses behind them.
  const casing = outline(3.9, 52.8, 60, 0.01, 0.01), y3 = ys[3]; kit.add('paint', solid(casing, y3, casing, y3 + 3.3, WHITE), solid(grown(casing, 0.15), y3 + 3.2, grown(casing, 0.15), y3 + 3.34, WHITE)); for (const s of [1, -1]) for (let n = 0; n < 9; n++) kit.add('steel', slab(0.1, 0.07, 2.6, s * 3.93, y3 + 0.8 + n * 0.2, Z(57.2), GREY));
  for (const s of [1, -1]) {
    const f = (h: number, k = 1): Plan => { const back = h * 0.1; return Array.from({ length: 20 }, (_, n) => { const a = (n / 20) * Math.PI * 2; return [s * 2.1 + Math.sin(a) * 1.15 * k, Z(56.2) - back + Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.8 * 2.2 * k] as const; }); }, y = y3 + 3.3;
    for (const [a, b, colour] of [[0, 1.7, RED], [1.7, 2.9, WHITE], [2.9, 4.5, RED], [4.5, 5, BLACK]] as const) kit.add('paint', solid(f(a), y + a, f(b), y + b, colour)); kit.add('plain', solid(f(5, 0.88), y + 5, f(5, 0.88), y + 5.02, 0x070707)); for (const d of [-1.1, 0, 1.1]) kit.add('steel', rod(0.26, v(s * 2.1, y + 4.6, Z(56.7) + d), v(s * 2.1, y + 5.6, Z(56.9) + d), 0x2a2523, 12, 0.24));
  }
  const store = outline(6, 61.6, 66, 0.01, 0.01), y2 = ys[2]; kit.add('paint', solid(store, y2, store, y2 + 2.7, WHITE), solid(grown(store, 0.4), y2 + 2.6, grown(store, 0.4), y2 + 2.8, WHITE)); { const w = sides(store, y2, store, y2 + 2.7); row(w[2]!, 4, 1.15, 2.4, 2.4); for (const k of [1, 3]) row(w[k]!, 2, 1.15, 1.2, 1.2); const r = grown(store, 0.32).map(([x, z]) => v(x, y2 + 2.8, z)); kit.rail([r[1]!, r[2]!, r[3]!, r[4]!], 1, GREY, 'paint', 1.6, 2); } kit.snow(0, y2 + 2.8, Z(63.8), 8, 3, 0.2, 9);

  // The hangar with its roller door, and the landing deck over the stern on its frames.
  const hangar = outline(4.6, 68.8, 75.4, 0.01, 0.01), hy = 14.6, land = 11.35; kit.add('paint', solid(hangar, 7.2, hangar, hy, WHITE), solid(grown(hangar, 0.3), hy - 0.02, grown(hangar, 0.3), hy + 0.18, WHITE)); kit.add('paint', slab(6.6, 3.1, 0.1, 0, land + 1.6, Z(75.4) - 0.04, 0x7f8784), ...Array.from({ length: 12 }, (_, n) => slab(6.6, 0.05, 0.05, 0, land + 0.2 + n * 0.25, Z(75.4) - 0.1, 0x6c7472)), ...[1, -1].map((s) => slab(0.24, 3.3, 0.22, s * 3.42, land + 1.65, Z(75.4) - 0.1, YELLOW)), slab(7.1, 0.24, 0.24, 0, land + 3.35, Z(75.4) - 0.1, YELLOW)); kit.snow(0, hy + 0.18, Z(72), 7, 5, 0.22, 4);
  const pad: Plan = mirrored([[7.2, Z(104.4)], [10.35, Z(100)], [10.35, Z(78.6)], [8.4, Z(77)]]); kit.add('paint', solid(pad, land - 0.34, pad, land, GREY), solid(grown(pad, -0.12), land, grown(pad, -0.12), land + 0.012, 0x33403c));
  for (let k = 78.6; k < 103; k += 3.9) for (const s of [1, -1]) { kit.add('paint', rod(0.14, v(s * 8.9, floor(k), Z(k)), v(s * 8.9, land - 0.3, Z(k)), WHITE, 9), rod(0.09, v(s * 8.9, floor(k) + 0.2, Z(k)), v(s * 5.2, land - 0.3, Z(k)), WHITE, 7)); kit.add('paint', slab(19, 0.3, 0.16, 0, land - 0.45, Z(k), shade(WHITE, 0.85))); }
  // The circle, the H, and the net around the edge.
  const flatRing = (r: number, w: number, colour: number, n = 56) => sheet((u, q) => { const a = u * Math.PI * 2; return v(Math.cos(a) * (r + q * w), land + 0.022, Z(90) + Math.sin(a) * (r + q * w)); }, n, 1, colour, true); kit.add('paint', flatRing(7.6, 0.42, 0xd6d8d2), flatRing(3.9, 0.36, 0xc9a22c)); for (const x of [-0.9, 0.9]) kit.add('paint', slab(0.42, 0.02, 3.2, x, land + 0.022, Z(90), 0xd6d8d2)); kit.add('paint', slab(1.6, 0.02, 0.42, 0, land + 0.022, Z(90), 0xd6d8d2)); kit.snow(-5.4, land + 0.012, Z(80.4), 5, 2.4, 0.16, 2); kit.snow(6, land + 0.012, Z(98), 4, 3, 0.1, 6);
  for (let n = 0; n < pad.length; n++) { const [a, b] = pad[n]!, [c, d] = pad[(n + 1) % pad.length]!; if (Math.min(b, d) > Z(78)) continue; const long = Math.hypot(c - a, d - b), nx = (b - d) / long, nz = (c - a) / long, many = Math.max(1, Math.round(long / 1.9)); for (let k = 0; k <= many; k++) { const x = mix(a, c, k / many), z = mix(b, d, k / many); kit.add('steel', bar(0.05, 0.05, v(x, land - 0.1, z), v(x + nx * 1.15, land + 0.12, z + nz * 1.15), GREY)); } for (const o of [0.4, 0.8, 1.15]) kit.add('steel', rod(0.02, v(a + nx * o, land - 0.1 + o * 0.19, b + nz * o), v(c + nx * o, land - 0.1 + o * 0.19, d + nz * o), GREY, 4)); }

  // Boats under their davits, rafts, winches under the landing deck, and three cranes.
  const boat = (x: number, y: number, z: number, long: number) => { const half = long / 2; kit.add('plain', sheet((u, w) => { const a = w * Math.PI * 2, k = Math.sin(mix(0.015, 0.985, u) * Math.PI) ** 0.42; return v(x + Math.cos(a) * 1.35 * k, y + 1.05 + (Math.sin(a) > 0 ? 1.25 : 1.05) * Math.sin(a) * k, z + mix(-half, half, u)); }, 22, 16, ORANGE, true), block(1.5, 0.75, 1.4, x, y + 2.4, z - half * 0.45, ORANGE, 0.12), sheet((u, w) => { const a = -0.1 + w * 0.2, k = Math.sin(mix(0.015, 0.985, u) * Math.PI) ** 0.42; return v(x + Math.cos(a) * 1.38 * k, y + 1.05 + a, z + mix(-half, half, u)); }, 22, 1, 0xd6d3c6, true)); };
  const crane = (x: number, y: number, z: number, tall: number, a: Vector3, r: number) => { const p = v(x, y, z), h = v(x, y + tall, z); kit.add('paint', rod(r, p, h, YELLOW, 16, r * 0.86), block(r * 2.7, r * 2, r * 3, x, y + tall + r * 0.8, z, YELLOW, 0.08), bar(r * 1.05, r * 1.25, h.clone().add(v(0, r * 1.6, 0)), a, YELLOW), rod(r * 0.3, v(x, y + tall * 0.75, z).add(a.clone().sub(h).setY(0).normalize().multiplyScalar(r)), h.clone().lerp(a, 0.4), 0x9aa1a3, 8)); kit.add('steel', rod(0.03, a, a.clone().add(v(0, -1.6, 0)), 0x1f2224, 4), slab(0.3, 0.5, 0.3, a.x, a.y - 1.8, a.z, IRON)); kit.snow(x, y + tall + r * 1.8, z, r * 2.3, r * 2.6, 0.12, x); };
  for (const s of [1, -1]) {
    for (const [k, long] of [[44, 8.6], [55.5, 6.4]] as const) { boat(s * 9.75, ys[2] + 0.5, Z(k), long); for (const d of [-0.33, 0.33]) { const z = Z(k) + d * long; kit.add('paint', rod(0.17, v(s * 8.3, ys[2], z), v(s * 8.3, ys[2] + 3.6, z), WHITE, 9), bar(0.24, 0.3, v(s * 8.2, ys[2] + 3.5, z), v(s * 9.9, ys[2] + 4.3, z), WHITE)); kit.add('steel', rod(0.025, v(s * 9.75, ys[2] + 4.2, z), v(s * 9.75, ys[2] + 2.5, z), 0x202224, 4)); } }
    for (let n = 0; n < 4; n++) kit.add('plain', rod(0.36, v(s * 8.75, ys[1] + 0.55, Z(61.2 + n * 1.7)), v(s * 8.75, ys[1] + 0.55, Z(62.5 + n * 1.7)), 0xd4d5cf, 14, 0.36, true));
    kit.add('paint', block(2.4, 0.5, 1.8, s * 5.4, floor(95.5) + 0.25, Z(95.5), GREY, 0.05)); kit.add('steel', rod(0.6, v(s * 5.4 - 0.9, floor(95.5) + 1, Z(95.5)), v(s * 5.4 + 0.9, floor(95.5) + 1, Z(95.5)), 0x4a4744, 16, 0.6, true)); for (const d of [-1, 1]) kit.add('paint', rod(0.85, v(s * 5.4 + d * 0.95, floor(95.5) + 1, Z(95.5)), v(s * 5.4 + d * 1.03, floor(95.5) + 1, Z(95.5)), 0x55615c, 20, 0.85, true));
    for (const [x, k] of [[3.4, 6.4], [9.1, 27], [8.2, 98.5], [9.2, 77.6]] as const) for (const d of [-0.45, 0.45]) kit.add('steel', rod(0.2, v(s * x, floor(k), Z(k) + d), v(s * x, floor(k) + 0.75, Z(k) + d), IRON, 12, 0.25, true));
    crane(s * 8.1, 7.2, Z(74), s > 0 ? 7.6 : 6.6, v(s * 7.4, s > 0 ? 16.6 : 17.4, Z(s > 0 ? 83 : 87)), 0.62);
  }
  // The foredeck: breakwater, hatch with stores beside it, windlass, foremast.
  crane(0, floor(18.6), Z(18.6), 4.6, v(0.4, 15.4, Z(30)), 0.75); const by = floor(13.4), w0 = v(0, by, Z(12.6)), w1 = v(0, by + 1.4, Z(12.6));
  for (const s of [1, -1]) { const p = v(s * 6, floor(15), Z(15.4)), q = p.clone().add(v(0, 1, 0)), a: Quad = s > 0 ? [p, w0, w1, q] : [w0, p, q, w1]; kit.add('paint', faces([a], RED), faces([[a[1], a[0], a[3], a[2]]], WHITE), bar(0.2, 0.08, w1, q, WHITE)); kit.add('paint', block(2.4, 2.55, 6, s * 5.2, floor(24.4) + 1.35, Z(24.4), s > 0 ? 0x33546b : 0x99998f, 0.04)); kit.snow(s * 5.2, floor(24.4) + 2.63, Z(24.4), 2.2, 5.7, 0.2, s); for (let n = 0; n < 12; n++) kit.add('paint', slab(0.05, 2.2, 0.16, s * 6.42, floor(24.4) + 1.35, Z(21.8 + n * 0.47), s > 0 ? 0x2c4a5f : 0x8c8c83)); }
  kit.add('paint', block(4.6, 1.2, 5.4, 0, floor(24) + 0.5, Z(24.8), 0x56605d, 0.08)); for (const k of [23.3, 24.8, 26.3]) kit.add('paint', slab(4.8, 0.1, 0.18, 0, floor(24) + 1.14, Z(k), 0x4a5350)); kit.snow(0.8, floor(24) + 1.12, Z(24.4), 2.6, 3.4, 0.16, 5);
  for (const s of [1, -1]) { const y = floor(9.2); kit.add('paint', block(1.5, 1.3, 1.6, s * 2, y + 0.65, Z(9.2), 0x55615c, 0.08)); kit.add('steel', rod(0.62, v(s * 2.8, y + 0.9, Z(9.2)), v(s * 3.5, y + 0.9, Z(9.2)), IRON, 16, 0.55, true), bar(0.16, 0.12, v(s * 3.1, y + 1, Z(8.6)), v(s * 4.2, y + 0.05, Z(6.4)), IRON)); }
  const fy = floor(3.6), fz = Z(3.7); kit.add('paint', rod(0.2, v(0, fy, fz), v(0, fy + 7.4, fz - 0.25), WHITE, 12, 0.12), slab(1.2, 0.1, 1.2, 0, fy + 4.9, fz + 0.3, WHITE), rod(0.05, v(-1.2, fy + 6.3, fz - 0.2), v(1.2, fy + 6.3, fz - 0.2), WHITE, 7)); radar(kit, v(0, fy + 4.95, fz + 0.4), 1.6, 0.3); kit.ladder(v(0, fy, fz - 0.34), v(0, fy + 4.8, fz - 0.42), v(0.42, 0, 0));
  for (const [x, k, w, d, h] of [[0, 9.6, 5, 2.4, 0.4], [3.6, 6.6, 1.8, 2.2, 0.3], [-3.4, 6.6, 1.8, 2, 0.3], [2.8, 14.4, 4, 1.8, 0.5], [-2.8, 14.6, 3.6, 1.8, 0.4], [6.6, 18, 2.4, 5, 0.3], [-7, 21, 1.8, 6, 0.28]] as const) kit.snow(x, floor(k) - 0.03, Z(k), w, d, h, x + k);

  // The bridge is dimmed for the lookout; in the cabins below most lamps are on.
  const high = new Kit(), rest = new Kit(); for (const g of kit.parts.get('glass')!) { g.computeBoundingBox(); (g.boundingBox!.max.y > yb ? high : rest).add('glass', g); } kit.parts.delete('glass');
  glow.push(...lightUp(high, random, 1, 0.5, 0xffa75a), ...lightUp(rest, random, 0.72, 0.6)); kit.root(0.001, 0); return { kit, glow };
}
