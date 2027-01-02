/**
 * The ferries that cross the sea beside the road: the kind that carries cars over every Norwegian fjord, with a bow at both ends, a dark blue hull, a white side above it and the
 * wheelhouse in the middle. Built from parts of the engine, after no single ship and with no company's name on it. Its length lies along z.
 */
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { block, lathe, rod, sheet, smooth, tint, v } from '../../../../arctic-engine/built/kit.ts';
import { glazing } from '../../../../arctic-engine/built/glazing.ts';
import { roadOf } from '../../../../arctic-engine/sim/road.ts';
import { flag } from './norway.ts';

/** How many there are. */ export const FERRIES = 3;
/** Half the length and half the width at the height of the deck, in metres. */ export const HALF = 55; const BEAM = 8.6;
/** Metres a second, about fifteen knots. */ const SPEED = 7.8;
/** They keep to the right of the way, by so many metres. */ const RIGHT = 24;
/** The way through the islands: in from the sea, past the high bridge, and out again around the skerries. `tests/atlantic.test.ts` says whether it is free. */
export const WAY = roadOf([[-1800, 4200], [-1100, 2900], [-500, 1900], [-290, 1400], [-275, 900], [-290, 520], [-215, 260], [-165, 90], [-240, -90], [-420, -240], [-700, -420], [-1100, -620], [-1700, -900], [-2400, -1400], [-3000, -2000]]);
/** The same along the fjord of Vallavik, under its bridge. */
export const FJORD = roadOf([[-1500, -700], [-900, -640], [-450, -585], [0, -575], [450, -560], [900, -610], [1500, -720]]);
/** The same along the Geirangerfjord, from before the village to past the Seven Sisters. No such ferry sails there. */
export const GEIRANGER = roadOf([[1010, 1930], [640, 1560], [180, 1180], [-620, 560], [-1300, 200], [-2100, 20], [-2900, 160], [-3500, 800], [-3950, 1500], [-4500, 2250], [-5100, 2900]]);
/** Where a ferry is and the way it heads, one long. */ export interface Ship { x: number; z: number; fx: number; fz: number }

const NAVY = 0x0c2146, WHITE = 0xd9dddd, RUBBER = 0x14171a, RED = 0x6b1d18, GREEN = 0x1f4f3a, ORANGE = 0xb5301a, DARK = 0x10171b, GREY = 0x8b9396, DECK = 3.4, ROOF = 12.2;
const top = (z: number) => 8 + 5 * (1 - (z / HALF) ** 2), band = (z: number) => 4.5 + 2.5 * (1 - (z / HALF) ** 2);
/** Half the width of the hull at a height and a part of its length, -1 to 1, and how long it is there. */
const fuller = (y: number) => smooth(-2, 7.5, y), long = (y: number) => 49 + (HALF - 49) * fuller(y), half = (part: number, y: number) => (7.9 + (BEAM - 7.9) * fuller(y)) * Math.max(0, 1 - Math.abs(part) ** 4.6) ** 0.46;
type Line = number | ((z: number) => number);
const at = (l: Line, z: number) => (typeof l === 'number' ? l : l(z));

/** A tapered house: half its length and width at its foot and at its top. Gives its walls and roof, and panes that lie on the walls. */
function house(y0: number, y1: number, [l0, w0]: readonly [number, number], [l1, w1]: readonly [number, number], colour: number, z = 0, x = 0) {
  const p = (a: number, b: number, h: number) => v(x + b * (w0 + (w1 - w0) * h), y0 + (y1 - y0) * h, z + a * (l0 + (l1 - l0) * h)), faces = [[[-1, 1], [1, 1]], [[1, -1], [-1, -1]], [[1, 1], [1, -1]], [[-1, -1], [-1, 1]]] as const;
  const quad = (q: readonly Vector3[], c: number) => { const g = new BufferGeometry(), n = q[1]!.clone().sub(q[0]!).cross(q[3]!.clone().sub(q[0]!)).normalize(); g.setAttribute('position', new BufferAttribute(new Float32Array(q.flatMap((k) => k.toArray())), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 2, 3].flatMap(() => n.toArray())), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return tint(g, c); };
  const walls = faces.map(([a, b]) => quad([p(b[0], b[1], 0), p(a[0], a[1], 0), p(a[0], a[1], 1), p(b[0], b[1], 1)], colour)); walls.push(quad([p(-1, 1, 1), p(1, 1, 1), p(1, -1, 1), p(-1, -1, 1)], colour));
  /** `face`: 0 and 1 the long sides, 2 and 3 the ends; from and to along and up it, 0 to 1. */
  const pane = (face: number, u0: number, u1: number, h0: number, h1: number, c: number) => { const [a, b] = faces[face]!, k = (u: number, h: number) => p(b[0], b[1], h).lerp(p(a[0], a[1], h), u), q = [k(u0, h0), k(u1, h0), k(u1, h1), k(u0, h1)], n = q[1]!.clone().sub(q[0]!).cross(q[3]!.clone().sub(q[0]!)).normalize().multiplyScalar(0.04); return quad(q.map((e) => e.add(n)), c); };
  return { walls, pane, rim: (h: number) => [p(-1, 1, h), p(1, 1, h), p(1, -1, h), p(-1, -1, h)] };
}

/** All that is painted, and all that is glass. */
export function ferry() {
  const paint: BufferGeometry[] = [], glass: BufferGeometry[] = [], add = (...g: BufferGeometry[]) => { paint.push(...g); };
  /** A strake of the side, between two lines that may rise and fall, `out` metres outside the hull; or only a piece of it. */
  const strake = (low: Line, high: Line, colour: number, out = 0, from = -1, to = 1, steps = 64, rows = 3, inward = false) => [-1, 1].map((s) => sheet((u, w) => {
    const a = from + (to - from) * u, whole = from === -1 && to === 1, part = whole ? Math.sin((a * Math.PI) / 2) : a, z0 = part * HALF, y = at(low, z0) + (at(high, z0) - at(low, z0)) * w; return v(s * (half(part, y) + (Math.abs(part) > 0.999 ? 0 : out)), y, part * (long(y) + (whole ? out : 0)));
  }, steps, rows, colour, (s > 0) !== inward));
  add(...strake(-2, 0.25, RED), ...strake(0.25, band, NAVY, 0, -1, 1, 64, 5), ...strake(band, (z) => top(z) - 0.55, WHITE, 0, -1, 1, 64, 4), ...strake((z) => top(z) - 0.6, top, RUBBER, 0.14), ...strake(2.35, 2.6, RUBBER, 0.12, -0.9, 0.9));
  // Within the side: a white wall, the green deck for the cars, and the rim between the two walls.
  add(...strake(DECK, top, WHITE, -0.7, -1, 1, 64, 2, true)); for (const s of [-1, 1]) add(sheet((u, w) => { const part = Math.sin(((u * 2 - 1) * Math.PI) / 2), y = top(part * HALF), x = half(part, y); return v(s * (x + 0.14 - 0.84 * w), y, part * (HALF - 0.7 * w)); }, 64, 1, RUBBER, s > 0));
  add(sheet((u, w) => { const part = Math.sin(((u * 2 - 1) * Math.PI) / 2); return v((w * 2 - 1) * half(part, DECK) * 0.96, DECK, part * (long(DECK) - 0.4)); }, 64, 1, GREEN));
  for (const e of [-1, 1]) { add(block(7.4, 4.6, 0.4, 0, DECK + 2.1, e * 47.6, GREY, 0.05)); for (const x of [-1.9, 1.9]) add(block(0.14, 0.02, 24, x, DECK + 0.03, e * 32, 0xc9c9bd, 0.005)); }
  // Openings in the white side, with a rail before the dark of the car deck, and the lights of the hull.
  for (const [a, b] of [[-31, -17], [16, 28]] as const) { add(...strake((z) => band(z) + 0.9, (z) => band(z) + 2.9, DARK, 0.05, a / HALF, b / HALF, 10, 1)); for (const h of [1.25, 1.75]) add(...strake((z) => band(z) + h, (z) => band(z) + h + 0.07, WHITE, 0.08, a / HALF, b / HALF, 10, 1)); }
  for (const z of [-3.2, -0.6, 2, 5.2, 11.5]) glass.push(...strake((k) => band(k) + 1.1, (k) => band(k) + 2.2, DARK, 0.05, (z - 0.95) / HALF, (z + 0.95) / HALF, 2, 1));
  for (const e of [-1, 1]) for (let k = 0; k < 7; k++) add(...strake(3, 3.55, k % 3 === 1 ? 0xd8d2b8 : 0xa8854a, 0.05, (e * (26 + k * 2.7) - 0.7) / HALF, (e * (26 + k * 2.7) + 0.7) / HALF, 2, 1));
  // The roof over the cars, dark below at both ends, with its rails.
  add(block(BEAM * 2 - 0.9, 0.5, 58, 0, ROOF, 0, 0x7f8a8c, 0.05)); for (const e of [-1, 1]) add(block(BEAM * 2 - 1.2, 1.1, 0.5, 0, ROOF - 0.5, e * 29, WHITE, 0.05), block(BEAM * 2 - 1.4, ROOF - DECK - 1, 0.1, 0, (ROOF + DECK - 1) / 2, e * 20, DARK, 0.01));
  const rail = (points: readonly Vector3[], high = 1.05) => { for (let k = 0; k + 1 < points.length; k++) { const a = points[k]!, b = points[k + 1]!, n = Math.max(1, Math.round(a.distanceTo(b) / 1.9)); for (const h of [0.5, high]) add(rod(0.035, a.clone().setY(a.y + h), b.clone().setY(b.y + h), WHITE, 4)); for (let i = 0; i <= n; i++) { const p = a.clone().lerp(b, i / n); add(rod(0.03, p, p.clone().setY(p.y + high), WHITE, 4)); } } };
  for (const s of [-1, 1]) rail([v(s * (BEAM - 0.6), ROOF + 0.3, -28.6), v(s * (BEAM - 0.6), ROOF + 0.3, 28.6)], 1.6); for (const e of [-1, 1]) rail([v(-BEAM + 0.6, ROOF + 0.2, e * 28.6), v(BEAM - 0.6, ROOF + 0.2, e * 28.6)], 1.2);
  // The houses: saloon, the sloping one above it, and the wheelhouse with its windows leaning outwards.
  const saloon = house(ROOF + 0.2, 16.1, [13.8, 7.5], [13.5, 7.4], WHITE), upper = house(16.1, 20.3, [10.2, 6.6], [6.6, 5.1], WHITE), sill = house(20.3, 21.1, [5.5, 4.5], [5.5, 4.5], WHITE), bridge = house(21.1, 23.3, [5.5, 4.5], [6.5, 5.3], DARK), eaves = house(23.3, 23.9, [7.5, 6.2], [6.7, 5.5], WHITE);
  add(...saloon.walls, ...upper.walls, ...sill.walls, ...eaves.walls, block(15, 0.12, 15, 0, 23.32, 0, 0xb9c0c0, 0.02)); glass.push(...bridge.walls);
  for (const face of [0, 1]) { for (const u of [0.07, 0.11, 0.3, 0.36, 0.48, 0.58, 0.64, 0.86, 0.91]) glass.push(saloon.pane(face, u, u + 0.026, 0.45, 0.78, DARK)); for (let k = 0; k <= 8; k++) add(bridge.pane(face, Math.min(0.985, k / 8), Math.min(1, k / 8 + 0.015), 0, 1, WHITE)); add(upper.pane(face, 0.46, 0.52, 0.06, 0.55, GREY)); }
  for (const face of [2, 3]) { glass.push(saloon.pane(face, 0.08, 0.92, 0.4, 0.82, DARK)); for (let k = 1; k < 9; k++) add(saloon.pane(face, 0.08 + k * 0.0933 - 0.006, 0.08 + k * 0.0933 + 0.006, 0.4, 0.84, WHITE)); for (let k = 0; k <= 6; k++) add(bridge.pane(face, Math.min(0.985, k / 6), Math.min(1, k / 6 + 0.015), 0, 1, WHITE)); glass.push(upper.pane(face, 0.3, 0.7, 0.3, 0.6, DARK)); }
  add(block(16.2, 0.14, 29, 0, 16.14, 0, 0xaab2b2, 0.03), block(11.4, 0.14, 14.6, 0, 20.36, 0, 0xaab2b2, 0.03));
  for (const [l, w, y] of [[14.3, 7.9, 16.2], [7.2, 5.6, 20.4], [5.6, 4.6, 23.9]] as const) rail([v(-w, y, -l), v(w, y, -l), v(w, y, l), v(-w, y, l), v(-w, y, -l)]);
  // Mast, radars and aerials on the wheelhouse.
  add(...house(23.9, 27, [1.1, 0.9], [0.45, 0.4], WHITE).walls, block(0.2, 0.22, 3.2, 0, 27.3, 0, WHITE, 0.03), block(2.4, 0.18, 0.2, 0, 26.1, 1, WHITE, 0.03), lathe([[0, 0], [0.55, 0.15], [0.62, 0.6], [0.35, 1.05], [0, 1.15]], 12, WHITE, 2.4, 23.9, -2.2)); for (const [x, z] of [[-3, 4], [3, 4.4], [-3.2, -4.6]] as const) add(rod(0.03, v(x, 23.9, z), v(x * 1.08, 30.5, z * 1.1), WHITE, 4));
  // At both ends a lattice mast, a locker, and low funnels beside the open deck.
  for (const e of [-1, 1]) {
    for (const [x, z] of [[-0.35, 0], [0.35, 0], [0, 0.6]] as const) add(rod(0.07, v(x, ROOF, e * (22 + z)), v(x, 26.5, e * (22 + z)), WHITE, 5)); for (let y = ROOF + 0.8; y < 26.4; y += 0.9) add(rod(0.03, v(-0.35, y, e * 22), v(0.35, y + 0.45, e * 22), WHITE, 4), rod(0.03, v(0.35, y, e * 22), v(0, y + 0.45, e * 22.6), WHITE, 4)); add(block(2.6, 0.1, 0.1, 0, 25.4, e * 22, WHITE, 0.02));
    for (const s of [-1, 1]) { add(block(2.2, 2.6, 2.6, s * 6.7, ROOF + 1.5, e * 26, WHITE, 0.06)); for (const z of [33.5, 41.5]) { const y = top(z) - 0.3, x = s * (half(z / HALF, y) - 0.9); add(...house(y, y + 1.9, [0.95, 0.6], [0.8, 0.5], WHITE, e * z, x).walls, ...house(y + 1.9, y + 2.3, [0.82, 0.52], [0.78, 0.48], NAVY, e * z, x).walls, ...house(y + 0.9, y + 1.3, [0.92, 0.6], [0.89, 0.57], NAVY, e * z, x).walls, rod(0.14, v(x, y + 2.2, e * z), v(x, y + 2.9, e * (z - 0.25)), RUBBER, 7)); } }
  }
  // Rafts in their drums, and the rescue boat under its crane.
  for (const s of [-1, 1]) { for (let k = 0; k < 3; k++) { const z = -16.4 + k * 2.1 + (s > 0 ? 0 : 27); add(rod(0.62, v(s * 7.5, ROOF + 1.3, z - 0.95), v(s * 7.5, ROOF + 1.3, z + 0.95), ORANGE, 12, 0.62, true)); } const z = -s * 21.5; add(sheet((u, w) => { const a = (w - 0.5) * Math.PI, n = Math.max(0, 1 - Math.abs(u * 2 - 1) ** 3) ** 0.5; return v(s * 7.1 + Math.sin(a) * 1.05 * n, 14.6 - Math.cos(a) * 0.95 * n + (u * 2 - 1) ** 2 * 0.35, z + (u - 0.5) * 6.2); }, 14, 8, ORANGE, true), block(1.8, 0.1, 4.6, s * 7.1, 14.66, z, 0x3a3f42, 0.02), block(0.8, 1, 0.8, s * 7.1, 15.2, z - 0.6, 0x9da5a6, 0.04)); for (const q of [-0.8, 0.8]) add(rod(0.13, v(s * 5.6, ROOF + 0.2, z + q), v(s * 6.6, 17.3, z), WHITE, 6)); add(rod(0.11, v(s * 6.6, 17.3, z), v(s * 7.5, 17, z), WHITE, 6), rod(0.02, v(s * 7.1, 17.1, z), v(s * 7.1, 15, z), DARK, 4)); }
  // Cars on the deck at both ends.
  const colours = [0x7d8388, 0x22262b, 0xb9bdbd, 0x6d1f1c, 0x24405f, 0xd5d6d2]; for (const e of [-1, 1]) for (let k = 0; k < 10; k++) { const lane = (k % 3) - 1, row = Math.floor(k / 3), x = lane * 3.1, z = e * (23 + row * 5.6 + (lane === 0 ? 0.8 : 0)), c = colours[(k * 5 + (e > 0 ? 2 : 0)) % 6]!; if (row === 3) continue; if (k === 1) { add(block(2.5, 2.9, 7.4, x, DECK + 2.1, z, 0xc8ccc9, 0.08)); continue; } add(block(1.8, 0.75, 4.4, x, DECK + 0.72, z, c, 0.12), ...house(DECK + 1.08, DECK + 1.58, [1.25, 0.82], [0.8, 0.66], DARK, z, x).walls); }
  return { paint: mergeGeometries(paint)!, glass: mergeGeometries(glass)! };
}

export class Ferries {
  readonly root = new Group(); readonly ships: Ship[] = Array.from({ length: FERRIES }, () => ({ x: 0, z: 0, fx: 0, fz: 1 }));
  private readonly way: typeof WAY; private readonly bodies: Group[]; private readonly shapes = ferry(); private readonly skin = new MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }); private readonly panes = glazing('dark'); private readonly cloth = flag();
  constructor(dark: number, way = WAY) {
    this.way = way;
    // At dusk the saloon is lit.
    this.panes.emissive.setHex(0xffc27a); this.panes.emissiveIntensity = 0.04 + 1.1 * dark; const waves = new PlaneGeometry(2.4, 1.75, 12, 1).translate(1.2, 0, 0), p = waves.attributes.position!; for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(p.getX(k) * 3.4) * 0.1 * p.getX(k)); waves.computeVertexNormals();
    this.bodies = this.ships.map(() => { const g = new Group(); g.name = 'ferry'; g.add(new Mesh(this.shapes.paint, this.skin), new Mesh(this.shapes.glass, this.panes)); for (const e of [-1, 1]) { const f = new Mesh(waves, this.cloth); f.position.set(0.4, 24.2, e * 22); f.rotation.y = Math.PI / 2; g.add(f); } this.root.add(g); return g; });
  }
  /** `high`: height of the water at a place. They turn back at the ends of their way, far out at sea, and have a bow there as well. */
  update(time: number, high: (x: number, z: number) => number) {
    const { way: WAY } = this, { length } = WAY; this.ships.forEach((s, n) => {
      const round = (((time * SPEED + [0.36, 1.43, 0.85][n]! * length) % (2 * length)) + 2 * length) % (2 * length), there = round < length, p = WAY.pointAt(there ? round : 2 * length - round), way = there ? 1 : -1, fx = p.tx * way, fz = p.tz * way, x = p.x - fz * RIGHT, z = p.z + fx * RIGHT; Object.assign(s, { x, z, fx, fz });
      // Long as it is, it feels only part of each wave.
      const fore = high(x + fx * 34, z + fz * 34), aft = high(x - fx * 34, z - fz * 34), left = high(x + fz * 7, z - fx * 7), right = high(x - fz * 7, z + fx * 7), b = this.bodies[n]!; b.position.set(x, (fore + aft + left + right) * 0.11, z); b.rotation.set(-Math.atan2((fore - aft) * 0.42, 68), Math.atan2(fx, fz), Math.atan2((left - right) * 0.2, 14), 'YXZ');
    });
  }
  dispose() { this.shapes.paint.dispose(); this.shapes.glass.dispose(); this.skin.dispose(); this.panes.dispose(); this.cloth.dispose(); }
}
