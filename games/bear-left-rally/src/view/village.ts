/**
 * The houses of a stage where they were measured: red cabins on posts over the water, homes, and halls of the fish trade. Place, size and height are those of the survey; colours, doors and windows are invented.
 * Close to the road the engine builds each with all its boards. Farther off a house is a plain shape with roof, frames and windows. Boats lie at some of the decks, far from the road, and are for the eye only.
 */
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three';
import { attribute, float, floor, fract, fwidth, mix, normalWorldGeometry, positionWorld, smoothstep, texture, vec2 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { settlement, type Plan, type Plot } from '../../../../arctic-engine/built/houses.ts';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';
import { NOISE } from '../../../../arctic-engine/tsl/noise.ts';
import { APRON, type House } from '../sim/found.ts';
import { quayAt } from '../sim/hamnoy.ts';
import type { Stage } from '../sim/stage.ts';

type V = readonly [x: number, y: number, z: number];
/** Metres from the road up to which a house has all its boards, and the largest that the engine builds. */
const CLOSE = 62, LARGE = { w: 17.5, d: 12.5 } as const;
/** Side of the pieces in which the rest is drawn, so that what is out of sight costs nothing. */ const PIECE = 420;
const RED = [0x7c231c, 0x86281f, 0x74201a, 0x7a2119], HOME = [0xd6d4c8, 0xcfd0c9, 0xd9d6cb, 0x7c231c, 0x86281f, 0xa87630, 0x9fa9a6, 0x8d9a8c, 0xd6d4c8, 0x54697a], HALL = [0xcdd0cd, 0xbfc4c3, 0x7c231c, 0xd6d4c8], ROOF = [0x33363a, 0x3d4043, 0x2c2e31, 0x4a3a34], SNOW = 0xe2eaf0, WOOD = 0x5a5046, FRAME = 0xe3e2da;
const some = (n: number, salt: number) => { const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); }, pick = (list: readonly number[], n: number, salt: number) => list[Math.floor(some(n, salt) * list.length)]!;

/** Flat faces, each in one colour. */
export class Faces {
  private readonly at: number[] = []; private readonly colour: number[] = []; private readonly c = new Color();
  add(colour: number, ...p: readonly V[]) { this.c.set(colour); for (let k = 2; k < p.length; k++) for (const q of [p[0]!, p[k - 1]!, p[k]!]) { this.at.push(...q); this.colour.push(this.c.r, this.c.g, this.c.b); } }
  get some() { return this.at.length > 0; }
  shape() { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.at), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(this.colour), 3)); g.computeVertexNormals(); return g; }
}
/** A frame of its own: `a` along, `b` across, `y` up. Faces wind so that they look outwards. */
export const frame = (x: number, z: number, turn: number) => { const c = Math.cos(turn), s = Math.sin(turn); return (a: number, y: number, b: number): V => [x + c * a - s * b, y, z + s * a + c * b]; };
export function box(f: Faces, p: ReturnType<typeof frame>, a0: number, a1: number, y0: number, y1: number, b0: number, b1: number, colour: number, top = colour) {
  f.add(colour, p(a0, y0, b1), p(a1, y0, b1), p(a1, y1, b1), p(a0, y1, b1)); f.add(colour, p(a1, y0, b0), p(a0, y0, b0), p(a0, y1, b0), p(a1, y1, b0)); f.add(colour, p(a1, y0, b1), p(a1, y0, b0), p(a1, y1, b0), p(a1, y1, b1)); f.add(colour, p(a0, y0, b0), p(a0, y0, b1), p(a0, y1, b1), p(a0, y1, b0)); f.add(top, p(a0, y1, b1), p(a1, y1, b1), p(a1, y1, b0), p(a0, y1, b0)); f.add(colour, p(a0, y0, b0), p(a1, y0, b0), p(a1, y0, b1), p(a0, y0, b1));
}
/** Kinds of building in the register: homes, holiday cabins, sheds and boathouses, farms, and those where guests stay or eat. The colours follow photographs of the coast there, in which homes are white and nearly all else is red. */
const COAST = [[110, 159, [0xdedcd2, 0xdedcd2, 0xd9d6cb, 0xd6d4c8, 0x86281f, 0xa87630]], [160, 179, [0x86281f, 0x7c231c, 0xdedcd2, 0x54402f]], [180, 199, [0x86281f, 0x7c231c, 0x74201a, 0x6b625a]], [200, 299, [0x86281f, 0x7c231c, 0xd6d4c8]], [500, 599, [0x86281f, 0xdedcd2, 0x7c231c, 0x86281f]]] as const, TILES = [0x4a4c4e, 0x5a5c5c, 0x6a3a2a, 0x3d4043, 0x7a4632];
const large = (h: House) => h.w > LARGE.w || h.d > LARGE.d, /** The café on Eldhusøya is clad in steel, with grass on its roof. */ cafe = (h: House) => h.kind === 531 && h.far < 60, paint = (h: House, n: number) => (cafe(h) ? 0x868b8d : h.kind ? pick(COAST.find(([a, b]) => h.kind! >= a && h.kind! <= b)?.[2] ?? RED, n, 3) : large(h) ? pick(HALL, n, 1) : h.deck || h.ridge < 9.5 ? (some(n, 2) < 0.84 ? pick(RED, n, 3) : pick(HOME, n, 4)) : pick(HOME, n, 5));

/** Painted wood that has weathered: upright boards on what stands upright, as far off as one can tell them apart, and paler and darker places. */
export function boarded() {
  const m = new MeshStandardNodeMaterial({ roughness: 0.88 }), colour = attribute('color', 'vec3') as unknown as Node<'vec3'>, p = positionWorld, n = normalWorldGeometry, along = p.x.mul(n.z).sub(p.z.mul(n.x)).div(0.15), blur = fwidth(along), gap = smoothstep(0.38, 0.5, fract(along).sub(0.5).abs()).mul(smoothstep(0.6, 0.2, blur)).mul(smoothstep(0.3, 0.1, n.y.abs()));
  const worn = texture(clouds(), vec2(p.x.add(p.z), p.y.mul(0.6)).mul(0.11)).z, board = texture(clouds(), vec2(floor(along).mul(0.137), p.y.mul(0.02))).z; m.colorNode = colour.mul(worn.mul(0.35).add(0.82)).mul(mix(float(1), board.mul(0.3).add(0.85), smoothstep(0.6, 0.2, blur))).mul(gap.mul(0.45).oneMinus()); return m;
}
/** Painted hulls and wheelhouses, smoother than the walls of a house. */
export const varnished = () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.42 });
/** A house as it looks from afar. */
function plain(f: Faces, glass: Faces, h: House, n: number, foot: number, low = foot, snowy = false) {
  const p = frame(h.x, h.z, h.turn), a = h.w / 2, b = h.d / 2, colour = paint(h, n), roof = cafe(h) ? 0x5c5230 : h.kind ? pick(TILES, n, 7) : snowy || some(n, 6) < 0.45 ? SNOW : pick(ROOF, n, 7), { eaves: e, ridge: r } = h, down = h.deck ? 0 : Math.max(2, foot - low + 0.4), over = 0.35, drop = ((r - e) / b) * over;
  if (down) f.add(0x6c6a66, p(-a, foot - down, b), p(a, foot - down, b), p(a, foot + 0.35, b), p(-a, foot + 0.35, b));
  for (const s of [1, -1]) {
    f.add(colour, p(-a * s, foot - (s < 0 ? down : 0), b * s), p(a * s, foot - (s < 0 ? down : 0), b * s), p(a * s, e, b * s), p(-a * s, e, b * s)); f.add(colour, p(a * s, foot - down, b * s), p(a * s, foot - down, -b * s), p(a * s, e, -b * s), p(a * s, r, 0), p(a * s, e, b * s));
    f.add(roof, p(-(a + over) * s, e - drop + 0.16, (b + over) * s), p((a + over) * s, e - drop + 0.16, (b + over) * s), p((a + over) * s, r + 0.16, 0), p(-(a + over) * s, r + 0.16, 0));
    // The edge of the roof, white along the gables.
    f.add(FRAME, p((a + over) * s, e - drop - 0.06, (b + over) * s), p((a + over) * s, e - drop - 0.06, (b + over) * s), p((a + over) * s, r - 0.06, 0), p((a + over) * s, r + 0.17, 0), p((a + over) * s, e - drop + 0.17, (b + over) * s)); f.add(FRAME, p((a + over) * s, r - 0.06, 0), p((a + over) * s, e - drop - 0.06, -(b + over) * s), p((a + over) * s, e - drop + 0.17, -(b + over) * s), p((a + over) * s, r + 0.17, 0));
    f.add(0x2a2c2e, p(-(a + over) * s, e - drop - 0.05, (b + over) * s), p((a + over) * s, e - drop - 0.05, (b + over) * s), p((a + over) * s, e - drop + 0.17, (b + over) * s), p(-(a + over) * s, e - drop + 0.17, (b + over) * s));
  }
  // Windows in rows, one for each storey; halls have few and small ones.
  const hall = large(h), apart = hall ? 5.5 : 2.6, w = hall ? 0.7 : 0.48, high = e - foot, rows = Math.max(1, Math.round((high - 0.4) / 2.7)), lit = (k: number) => (some(n * 31 + k, 8) < 0.5 ? 0xffffff : 0x555555);
  const pane = (on: (u: number, y: number, out: number) => V, u: number, y: number, k: number) => { f.add(FRAME, on(u - w - 0.11, y - 0.66, 0.02), on(u + w + 0.11, y - 0.66, 0.02), on(u + w + 0.11, y + 0.66, 0.02), on(u - w - 0.11, y + 0.66, 0.02)); glass.add(lit(k), on(u - w, y - 0.55, 0.04), on(u + w, y - 0.55, 0.04), on(u + w, y + 0.55, 0.04), on(u - w, y + 0.55, 0.04)); };
  let k = 0; for (let row = 0; row < rows; row++) { const y = foot + 0.4 + Math.min(high - 1.1, 1.45 + row * 2.7); if (y > e - 0.75) continue; for (const s of [1, -1]) { const many = Math.max(1, Math.floor((h.w - 0.8) / apart)), ends = Math.max(1, Math.floor((h.d - 0.8) / (apart * 1.1))); for (let i = 0; i < many; i++) pane((u, y, o) => p(u * s, y, (b + o) * s), ((i + 0.5) / many - 0.5) * (h.w - 0.6), y, k++); for (let i = 0; i < ends; i++) pane((u, y, o) => p((a + o) * s, y, -u * s), ((i + 0.5) / ends - 0.5) * (h.d - 0.6), y, k++); } }
  if (!hall && r - e > 1.5) for (const s of [1, -1]) pane((u, y, o) => p((a + o) * s, y, -u * s), 0, e + 0.45, k++);
  if (!hall) { const q = frame(...([p(a * 0.3, 0, b * 0.15)[0], p(a * 0.3, 0, b * 0.15)[2]] as const), h.turn); box(f, q, -0.3, 0.3, r - 0.9, r + 0.75, -0.3, 0.3, 0x6e5b52, h.kind ? 0x5a4c45 : SNOW); }
}
/** The deck of a house over the water: planks with some snow, beams, and posts down to the rock. */
function deck(f: Faces, h: House, n: number, floor: (x: number, z: number) => number) {
  const p = frame(h.x, h.z, h.turn), a = h.w / 2 + APRON, b = h.d / 2 + APRON, y = h.deck; box(f, p, -a, a, y - 0.16, y, -b, b, WOOD, some(n, 9) < 0.6 ? 0xc5cdd2 : 0x7d756a); for (const s of [-1, 1]) { box(f, p, -a, a, y - 0.46, y - 0.16, s * (b - 0.25) - 0.1, s * (b - 0.25) + 0.1, 0x483f36); }
  const I = Math.max(2, Math.round((2 * a) / 2.5)), J = Math.max(2, Math.round((2 * b) / 2.5)); for (let i = 0; i <= I; i++) for (let j = 0; j <= J; j++) {
    if (i && j && i < I && j < J && (i + j) % 2) continue; const u = -a + 0.15 + ((2 * a - 0.3) * i) / I, v = -b + 0.15 + ((2 * b - 0.3) * j) / J, [x, , z] = p(u, 0, v), low = floor(x, z); if (low > y - 0.3) continue; box(f, p, u - 0.13, u + 0.13, Math.max(low, 0.7) - (low < 0.7 ? 0 : 0.5), y - 0.16, v - 0.13, v + 0.13, 0x62574b); /* Dark with weed where the tide reaches. */ if (low < 0.7) box(f, p, u - 0.14, u + 0.14, low - 0.5, 0.7, v - 0.14, v + 0.14, 0x211d16);
  }
  // Slanting braces on the outer side.
  for (const s of [-1, 1]) for (let i = 0; i + 1 <= I; i += 2) { const u = -a + 0.15 + ((2 * a - 0.3) * i) / I, w = -a + 0.15 + ((2 * a - 0.3) * (i + 1)) / I, v = s * (b - 0.02), [x, , z] = p(u, 0, v); if (floor(x, z) > 0.2) continue; f.add(0x574c41, p(u, 0.5, v), p(u + 0.2, 0.5, v), p(w, y - 0.4, v), p(w - 0.2, y - 0.4, v)); f.add(0x574c41, p(w - 0.2, y - 0.4, v), p(w, y - 0.4, v), p(u + 0.2, 0.5, v), p(u, 0.5, v)); }
}
/** A small fishing boat of wood: white, often with varnished planks below, with a coloured strake, wheelhouse aft, and a mast. */
export function boat(f: Faces, glass: Faces, x: number, z: number, turn: number, n: number) {
  const p = frame(x, z, turn), L = 4.6 + 1.6 * some(n, 11), B = L * 0.3, stripe = pick([0x1f3f63, 0x7c231c, 0x2a5a45, 0x23272b], n, 12), at = (t: number) => { const w = t < 0 ? 1 - 0.28 * t * t : 1 - t ** 2.6; return { a: t * L, b: Math.max(0.02, B * w), top: 0.95 + 0.55 * t * t + (t > 0 ? 0.35 * t : 0) }; }, N = 10;
  for (let k = 0; k < N; k++) { const q = at(-1 + (2 * k) / N), r = at(-1 + (2 * (k + 1)) / N); for (const s of [1, -1]) for (const [l0, l1, w0, w1, c] of [[-0.3, 0.16, 0.62, 0.8, 0x6a2a20], ...(some(n, 14) < 0.6 ? [[0.16, 0.46, 0.8, 0.89, 0x9a5a22], [0.46, 0.72, 0.89, 0.95, 0xdfe0da]] as const : [[0.16, 0.72, 0.8, 0.95, 0xdfe0da]] as const), [0.72, 1, 0.95, 1, stripe]] as const) { const y = (o: typeof q, l: number) => (l < 0.2 ? l : l * o.top), quad: V[] = [p(q.a, y(q, l0), q.b * w0 * s), p(r.a, y(r, l0), r.b * w0 * s), p(r.a, y(r, l1), r.b * w1 * s), p(q.a, y(q, l1), q.b * w1 * s)]; f.add(c, ...(s > 0 ? quad : quad.reverse())); } f.add(0x8a6b48, p(q.a, q.top - 0.25, q.b * 0.96), p(r.a, r.top - 0.25, r.b * 0.96), p(r.a, r.top - 0.25, -r.b * 0.96), p(q.a, q.top - 0.25, -q.b * 0.96)); }
  const back = at(-1); f.add(0xdfe0da, p(back.a, -0.3, -back.b * 0.6), p(back.a, -0.3, back.b * 0.6), p(back.a, back.top, back.b), p(back.a, back.top, -back.b));
  const c = -L * 0.35, w = B * 0.62; box(f, p, c - 1.1, c + 1, 0.7, 2.9, -w, w, 0xe2e2dc); box(f, p, c - 1.3, c + 1.2, 2.9, 3.02, -w - 0.15, w + 0.15, some(n, 13) < 0.5 ? 0xb5561d : 0xd9dad4, SNOW); for (const s of [1, -1]) glass.add(0x777777, p(c - 0.8 * s, 1.95, (w + 0.02) * s), p(c + 0.8 * s, 1.95, (w + 0.02) * s), p(c + 0.8 * s, 2.65, (w + 0.02) * s), p(c - 0.8 * s, 2.65, (w + 0.02) * s)); glass.add(0x777777, p(c + 1.02, 1.95, w * 0.85), p(c + 1.02, 1.95, -w * 0.85), p(c + 1.02, 2.65, -w * 0.85), p(c + 1.02, 2.65, w * 0.85));
  box(f, p, c + 1.3, c + 1.42, 0.7, 6.4, -0.06, 0.06, 0xc9a06a); box(f, p, L * 0.55, L * 0.55 + 0.1, 0.9, 4.2, -0.05, 0.05, 0xc9a06a); box(f, p, c + 1.4, L * 0.35, 3, 3.1, -0.05, 0.05, 0xc9a06a);
}

/** `dark`: how much the windows shine, 0 to 1. */
export function village({ hills, bed, road, land }: Stage, dark: number): Group {
  const root = new Group(), { houses, quays } = hills!.found!, skin = boarded(), hulls = varnished(), panes = new MeshStandardMaterial({ vertexColors: true, color: 0x39444b, roughness: 0.12 }), lamps = new MeshStandardMaterial({ vertexColors: true, color: 0x39444b, roughness: 0.3, emissive: 0xffb45e, emissiveIntensity: 1 }), pieces = new Map<string, [Faces, Faces, Faces]>(), plots: Plot[] = [], decks = houses.filter((h) => h.deck); root.name = 'village';
  const piece = (x: number, z: number) => { const key = `${Math.floor(x / PIECE)},${Math.floor(z / PIECE)}`; let p = pieces.get(key); if (!p) pieces.set(key, p = [new Faces(), new Faces(), new Faces()]); return p; }, floor = (x: number, z: number) => (x > land.x && z > land.z && x < land.x + land.w && z < land.z + land.h ? bed.height(x, z) : hills!.height(x, z));
  /** What a house stands on: its deck, or the ground. */
  const under = (x: number, z: number) => { for (const h of decks) { const c = Math.cos(h.turn), s = Math.sin(h.turn), a = (x - h.x) * c + (z - h.z) * s, b = (z - h.z) * c - (x - h.x) * s; /* So that the snow at the walls lies on the deck and does not run down to the water. */ if (Math.abs(a) < h.w / 2 + 2.6 && Math.abs(b) < h.d / 2 + 2.6) return h.deck - 0.38; } return quays.length ? Math.max(floor(x, z), quayAt(x, z)) : floor(x, z); };
  houses.forEach((h, n) => {
    const [f, glass] = piece(h.x, h.z); if (h.deck) deck(f, h, n, floor);
    const c = Math.cos(h.turn), s = Math.sin(h.turn), corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => under(h.x + (c * a! * h.w - s * b! * h.d) / 2, h.z + (s * a! * h.w + c * b! * h.d) / 2)), own = under(h.x, h.z), base = h.deck ? h.deck : Math.min(Math.max(...corners) + 0.4, own + 1), rise = Math.max(0.9, h.ridge - h.eaves), tall = h.ridge - rise - base;
    if (h.far > CLOSE || cafe(h) || large(h) || tall < 1.9) { plain(f, glass, h, n, h.deck || Math.min(Math.max(...corners), own + 0.6, h.eaves - 1.8), Math.max(-1, Math.min(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => floor(h.x + (c * a! * h.w - s * b! * h.d) / 2, h.z + (s * a! * h.w + c * b! * h.d) / 2)))), hills!.found!.snowy); return; }
    // The door looks away from the road, so the step before it is where no car comes.
    const p = road.pointAt(road.locate(h.x, h.z).s), away = -s * (h.x - p.x) + c * (h.z - p.z) > 0 ? 0 : Math.PI, colour = paint(h, n), what: Plan = { w: h.w, d: h.d, h: tall, rise, colour, porch: 'step', room: 2, side: 2, panes: Math.floor(some(n, 20) * 4) as 0 | 1 | 2 | 3, metal: some(n, 21) < 0.5, roof: pick(h.kind ? TILES : ROOF, n, 7), ...(h.kind ? { snow: 0 } : {}), brick: !h.deck && some(n, 22) < 0.6, lit: some(n, 23) < 0.7 ? 0.17 + 0.5 * dark : 0 };
    plots.push({ what, x: h.x, z: h.z, turn: -h.turn + away, n });
  });
  if (plots.length) root.add(settlement(NOISE, plots, under).root);
  // Boats on the water side of a deck, where it is deep enough and no road near.
  decks.forEach((h, n) => { if (some(n, 30) < 0.25) return; const c = Math.cos(h.turn), s = Math.sin(h.turn); for (const [a, b, along] of [[0, h.d / 2 + 3.6, 0], [0, -h.d / 2 - 3.6, 0], [h.w / 2 + 3.6, 0, 1.57], [-h.w / 2 - 3.6, 0, 1.57]] as const) { const x = h.x + c * a - s * b, z = h.z + s * a + c * b; if ([-5, 0, 5].some((k) => floor(x + Math.cos(h.turn + along) * k, z + Math.sin(h.turn + along) * k) > -1.1) || road.locate(x, z).far < 26 || decks.some((o) => o !== h && Math.hypot(o.x - x, o.z - z) < Math.max(o.w, o.d) / 2 + 5)) continue; const [, glass, f] = piece(x, z); boat(f, glass, x, z, h.turn + along + (some(n, 31) < 0.5 ? Math.PI : 0), n); return; } });
  for (const [f, glass, afloat] of pieces.values()) { for (const [part, look] of [[f, skin], [afloat, hulls]] as const) if (part.some) { const m = new Mesh(part.shape(), look); m.castShadow = m.receiveShadow = true; root.add(m); } if (glass.some) root.add(new Mesh(glass.shape(), dark > 0.5 ? lamps : panes)); }
  lamps.emissiveIntensity = 0.9 * dark; return root;
}
