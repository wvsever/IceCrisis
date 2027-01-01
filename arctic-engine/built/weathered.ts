/**
 * What people built, worn by weather: painted boards, bare timber, painted steel, bare steel, concrete, stone and roofing.
 * It knows nothing of this game: it takes a noise picture and geometry, so other games can use it as it is.
 * Every pixel reads three texture samples, on corrugated roofs four. All lines are measured in pixels first, so they blend into their mean colour far away.
 */
import { BufferAttribute, DataTexture, type BufferGeometry, type Texture } from 'three';
import { MeshStandardNodeMaterial, type Node, type NodeBuilder } from 'three/webgpu';
import {
  abs, attribute, cos, cross, dFdx, dFdy, dot, exp, float, floor, Fn, fract, instanceIndex, length, materialReference, max, min, mix, normalize, normalView, normalWorldGeometry, positionView, positionWorld, property, select, sin, smoothstep, step, texture, varying, vec2, vec3, vec4,
} from 'three/tsl';

export type Wear = 'painted-wood' | 'timber' | 'painted-steel' | 'steel' | 'concrete' | 'masonry' | 'roof';
export interface WearLook {
  /** How worn it is, 0 to 1; 0.5 is a well-kept thing that has stood here for years. */
  age?: number;
  /** Snow on what points up, 0 to 1. */
  snow?: number;
  /** Liquid surface water, 0 to 1. Independent of the baked tidal band. */
  wetness?: number;
  /** Exposed surface hoarfrost, 0 to 1. Snow remains a separate cover. */
  frost?: number;
  /** Stands in or beside the sea: a wet, dark band with weed and salt around the height of the water, y = 0 of `spot`. */
  tidal?: boolean;
  /** Only for `roof`: corrugated sheet instead of felt. */
  sheet?: boolean;
}

/** The largest place and the largest height that the short numbers in `piece` and `span` can hold, in metres. */
const REACH = 256, TOPS = 128;
/** Room to work in, kept from one part to the next. */
let room = 0, first = new Int32Array(0), boss = first, mm = first, table = first;
const frame = { axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], middle: [0, 0, 0], half: [0, 0, 0] };
/**
 * Call this on a part while it still stands at its own origin with its foot at y = 0, before it is turned and moved to its place.
 * It keeps that position in the attribute `spot`, in metres, so the wear stays where it belongs: dirt near the foot, streaks downwards.
 * It also finds the separate pieces of the part, such as the planks of a deck. For each it keeps in `piece` the place from the middle
 * of the piece, longest side first, and a number of its own; and in `span` half of the size and the height of the top.
 * So grain runs along every beam, also a slanting one, and paint and rust know where the edges are.
 * `lift` and `raise` move the marks up from the place of the part and from its top, `along` moves the pattern sideways, so twins differ.
 */
export function rooted<G extends BufferGeometry>(g: G, lift = 0, along = 0, raise = lift): G {
  const at = g.attributes.position!, many = at.count, index = g.index, count = index ? index.count : many, spot = new Float32Array(many * 3), piece = new Float32Array(many * 4), span = new Float32Array(many * 4);
  for (let n = 0; n < many; n++) { spot[n * 3] = at.getX(n); spot[n * 3 + 1] = at.getY(n); spot[n * 3 + 2] = at.getZ(n); }
  if (many > room) { room = Math.max(1024, many * 2); first = new Int32Array(room); boss = new Int32Array(room); mm = new Int32Array(room * 3); let size = 1; while (size < room * 2) size *= 2; table = new Int32Array(size); }
  // Corners in the same place, to a millimetre, are one corner; what triangles join is one piece.
  let size = 64; while (size < many * 2) size *= 2; table.fill(-1, 0, size);
  for (let n = 0; n < many; n++) {
    const x = mm[n * 3] = Math.round(spot[n * 3]! * 1000), y = mm[n * 3 + 1] = Math.round(spot[n * 3 + 1]! * 1000), z = mm[n * 3 + 2] = Math.round(spot[n * 3 + 2]! * 1000);
    let slot = Math.imul(Math.imul(Math.imul(x, 73856093) ^ y, 19349663) ^ z, 83492791); slot = (slot ^ (slot >>> 15)) & (size - 1);
    for (;;) { const k = table[slot]!; if (k < 0) { table[slot] = first[n] = n; break; } if (mm[k * 3] === x && mm[k * 3 + 1] === y && mm[k * 3 + 2] === z) { first[n] = k; break; } slot = (slot + 1) & (size - 1); }
    boss[n] = n;
  }
  const head = (n: number) => { while (boss[n] !== n) n = boss[n] = boss[boss[n]!]!; return n; }, corners = index?.array;
  for (let n = 0; n + 2 < count; n += 3) { const a = head(first[corners ? corners[n]! : n]!); boss[head(first[corners ? corners[n + 1]! : n + 1]!)] = a; boss[head(first[corners ? corners[n + 2]! : n + 2]!)] = a; }
  // All corners of each piece, one after the other.
  const pieces = new Map<number, number[]>(); let last = -1, list: number[] = [];
  for (let n = 0; n < many; n++) { const h = head(first[n]!); if (h !== last) { last = h; const known = pieces.get(h); if (known) list = known; else pieces.set(h, list = []); } list.push(n); }
  for (const list of pieces.values()) {
    const { axes, middle, half } = measure(spot, list); let top = -1e9; for (const n of list) top = Math.max(top, spot[n * 3 + 1]!);
    const v = Math.sin(middle[0]! * 12.9 + middle[1]! * 78.2 + middle[2]! * 37.7 + half[0]! * 53.1) * 43758.5453, seed = Math.floor((v - Math.floor(v)) * 1024);
    for (const n of list) {
      for (let k = 0; k < 3; k++) { const a = axes[k]!; piece[n * 4 + k] = spot[n * 3]! * a[0]! + spot[n * 3 + 1]! * a[1]! + spot[n * 3 + 2]! * a[2]! - middle[k]!; span[n * 4 + k] = Math.max(half[k]!, 1e-3); }
      piece[n * 4 + 3] = seed; span[n * 4 + 3] = top + raise;
    }
  }
  if (lift || along) for (let n = 0; n < many; n++) { spot[n * 3]! += along; spot[n * 3 + 1]! += lift; }
  g.setAttribute('spot', new BufferAttribute(spot, 3)); g.setAttribute('piece', new BufferAttribute(piece, 4)); g.setAttribute('span', new BufferAttribute(span, 4));
  return g;
}
/**
 * Keeps the numbers of a finished shape in 16 bits each, a third less for the graphics card to hold and to read. Call it last, as
 * other shapes cannot be merged with it afterwards. `piece` becomes a share of half the size of its piece, and that a root, so a wire is as exact as a wall.
 */
export function compact<G extends BufferGeometry>(g: G): G {
  const { piece, span, normal, color } = g.attributes, whole = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 32767);
  if (piece && span && !piece.normalized) {
    const from = piece.array, size = span.array, p = new Int16Array(from.length), s = new Int16Array(p.length);
    for (let n = 0; n < p.length; n += 4) {
      // All corners of a piece have the same size, and they follow each other.
      if (n && size[n] === size[n - 4] && size[n + 1] === size[n - 3] && size[n + 2] === size[n - 2] && size[n + 3] === size[n - 1]) s.copyWithin(n, n - 4, n);
      else { for (let k = 0; k < 3; k++) s[n + k] = whole(Math.sqrt(size[n + k]! / REACH)); s[n + 3] = whole(size[n + 3]! / TOPS); }
      for (let k = 0; k < 3; k++) p[n + k] = whole(from[n + k]! / size[n + k]!);
      p[n + 3] = from[n + 3]! * 16;
    }
    g.setAttribute('piece', new BufferAttribute(p, 4, true)); g.setAttribute('span', new BufferAttribute(s, 4, true));
  }
  if (normal?.array instanceof Float32Array) { const from = normal.array, to = new Int16Array(from.length); for (let n = 0; n < to.length; n++) to[n] = whole(from[n]!); g.setAttribute('normal', new BufferAttribute(to, 3, true)); }
  if (color?.array instanceof Float32Array) { const from = color.array, to = new Uint16Array(from.length); let top = 0; for (let n = 0; n < to.length; n++) { const v = from[n]!; if (v > top) top = v; to[n] = v * 65535 + 0.5; } if (top <= 1) g.setAttribute('color', new BufferAttribute(to, color.itemSize, true)); }
  return g;
}
const PLAIN = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** The directions, the middle and half of the size of a piece, longest side first. */
function measure(p: Float32Array, list: readonly number[]) {
  const axes = direction(p, list), low = [1e9, 1e9, 1e9], high = [-1e9, -1e9, -1e9];
  for (let k = 0; k < 3; k++) { const [a, b, c] = axes[k] as [number, number, number]; let l = 1e9, h = -1e9; for (const n of list) { const d = p[n * 3]! * a + p[n * 3 + 1]! * b + p[n * 3 + 2]! * c; if (d < l) l = d; if (d > h) h = d; } low[k] = l; high[k] = h; }
  const order = [0, 1, 2].sort((a, b) => high[b]! - low[b]! - high[a]! + low[a]! || a - b);
  order.forEach((k, n) => { frame.axes[n] = axes[k]!; frame.middle[n] = (low[k]! + high[k]!) / 2; frame.half[n] = (high[k]! - low[k]!) / 2; }); return frame;
}
/** The three directions of a piece: those of the room, but for a long, slanting one its own. */
function direction(p: Float32Array, list: readonly number[]): number[][] {
  // Each corner counts once, however many faces meet in it.
  let mx = 0, my = 0, mz = 0, many = 0, xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0;
  for (const n of list) if (first[n] === n) { mx += p[n * 3]!; my += p[n * 3 + 1]!; mz += p[n * 3 + 2]!; many++; }
  mx /= many; my /= many; mz /= many;
  for (const n of list) if (first[n] === n) { const x = p[n * 3]! - mx, y = p[n * 3 + 1]! - my, z = p[n * 3 + 2]! - mz; xx += x * x; yy += y * y; zz += z * z; xy += x * y; xz += x * z; yz += y * z; }
  const total = xx + yy + zz; if (Math.max(Math.abs(xy), Math.abs(xz), Math.abs(yz)) < total * 1e-7) return PLAIN;
  // The longest way through the corners, found by turning towards it step by step.
  let a = xx >= Math.max(yy, zz) ? [xx, xy, xz] : yy >= zz ? [xy, yy, yz] : [xz, yz, zz], most = 0;
  for (let n = 0; n < 12; n++) { most = Math.hypot(a[0]!, a[1]!, a[2]!) || 1; const [x, y, z] = a.map((v) => v / most) as [number, number, number]; a = [xx * x + xy * y + xz * z, xy * x + yy * y + yz * z, xz * x + yz * y + zz * z]; }
  most = Math.hypot(a[0]!, a[1]!, a[2]!); if (!(most > total * 0.9)) return PLAIN;
  a = a.map((v) => v / most); if (Math.max(...a.map(Math.abs)) > 0.9995) return PLAIN;
  const [x, y, z] = a as [number, number, number], flat = Math.hypot(x, z); if (flat < 1e-3) return PLAIN;
  const b = [z / flat, 0, -x / flat]; return [a, b, [y * b[2]!, z * b[0]! - x * b[2]!, -y * b[0]!]];
}

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>;

/** Steepest slope that the picture can hold, for heights from 0 to 1 over one repeat. */
const STEEP = 20;
const grounds = new WeakMap<Texture, Texture>();
/**
 * A picture of its own, made once: R and G are soft clouds, spread so that a threshold of 0.3 covers just 30 percent, and BA is how R slopes.
 * The noise of a game may hold cracks or squares, which do not belong on boards and walls, so only its way of repeating and its filters are taken.
 */
function ground(noise: Texture): Texture {
  const made = grounds.get(noise); if (made) return made;
  const size = 256, out = new Uint8Array(size * size * 4), all = size * size, soft = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  /** Adds one layer of a net of `period` by `period`, with slopes at its corners, so there are neither squares nor creases. */
  const net = (sum: Float64Array, period: number, high: number, s: number) => {
    const cos = new Float64Array(period * period), sin = new Float64Array(period * period);
    for (let j = 0, n = 0; j < period; j++) for (let i = 0; i < period; i++, n++) { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453, a = (v - Math.floor(v)) * 2 * Math.PI; cos[n] = Math.cos(a); sin[n] = Math.sin(a); }
    for (let y = 0, n = 0; y < size; y++) {
      const q = (y / size) * period, j = Math.floor(q), b = q - j, v = soft(b), low = j * period, up = ((j + 1) % period) * period;
      for (let x = 0; x < size; x++, n++) {
        const p = (x / size) * period, i = Math.floor(p), a = p - i, u = soft(a), i1 = (i + 1) % period, A = low + i, B = low + i1, C = up + i, D = up + i1;
        sum[n]! += high * (((cos[A]! * a + sin[A]! * b) * (1 - u) + (cos[B]! * (a - 1) + sin[B]! * b) * u) * (1 - v) + ((cos[C]! * a + sin[C]! * (b - 1)) * (1 - u) + (cos[D]! * (a - 1) + sin[D]! * (b - 1)) * u) * v);
      }
    }
  };
  const clouds = (first: number, fade: number, s: number) => {
    const sum = new Float64Array(all), bins = new Uint32Array(4097); let low = 1e9, high = -1e9;
    for (let p = first, a = 1, o = s; p <= 64; p *= 2, a *= fade, o++) net(sum, p, a, o);
    const v = Float32Array.from(sum); for (const h of v) { low = Math.min(low, h); high = Math.max(high, h); }
    const bin = (h: number) => ((h - low) / (high - low)) * 4095.99; for (const h of v) bins[Math.floor(bin(h)) + 1]!++;
    for (let n = 1; n < bins.length; n++) bins[n]! += bins[n - 1]!;
    return v.map((h) => { const b = bin(h), n = Math.floor(b); return (bins[n]! + (bins[n + 1]! - bins[n]!) * (b - n)) / v.length; });
  };
  const r = clouds(4, 0.58, 1), g = clouds(5, 0.7, 21), last = size - 1, tilt = (d: number) => 128 + Math.round(Math.max(-1, Math.min(1, (d * size) / 2 / STEEP)) * 127);
  for (let y = 0, n = 0; y < size; y++) for (let x = 0; x < size; x++, n++) {
    const row = y * size; out[n * 4] = r[n]! * 255; out[n * 4 + 1] = g[n]! * 255;
    out[n * 4 + 2] = tilt(r[row + ((x + 1) & last)]! - r[row + ((x - 1) & last)]!); out[n * 4 + 3] = tilt(r[((y + 1) & last) * size + x]! - r[((y - 1) & last) * size + x]!);
  }
  const t = new DataTexture(out, size, size); t.wrapS = noise.wrapS; t.wrapT = noise.wrapT; t.magFilter = noise.magFilter; t.minFilter = noise.minFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; grounds.set(noise, t); return t;
}

const own = (name: string) => materialReference(`userData.weathered.${name}`, 'float') as unknown as Float;
const hash = (v: Node<'float'>) => fract(sin(v.mul(127.1).add(3.7)).mul(43758.5453));
/** How much of a pixel, `wide` metres, lies on a line of `thick` metres that comes back every `every` metres, starting at c = 0. */
const lines = (c: Float, every: number, thick: number, wide: Float) => {
  const w = max(wide, 1e-4), upTo = (v: Float) => { const n = v.div(every); return floor(n).mul(thick).add(min(fract(n).mul(every), thick)); };
  return upTo(c.add(w.mul(0.5))).sub(upTo(c.sub(w.mul(0.5)))).div(w).clamp(0, 1);
};
const over = (a: number, b: number, v: Node<'float'>) => smoothstep(a, b, v);
const under = (a: number, b: number, v: Node<'float'>) => smoothstep(a, b, v).oneMinus();
/** Whether a detail of this size, in metres, can still be told apart. */
const seen = (size: number, wide: Float) => under(0.3, 0.8, wide.div(size));

/** What `rooted` found, in metres, also when `compact` has been at it. */
const found = (short: boolean) => {
  const piece = varying(attribute<'vec4'>('piece', 'vec4')), span = varying(attribute<'vec4'>('span', 'vec4')); if (!short) return { q: piece, size: span };
  const size = vec4(span.xyz.mul(span.xyz).mul(REACH), span.w.mul(TOPS)).toVar(); return { q: vec4(piece.xyz.mul(size.xyz), piece.w.mul(32767 / 16)), size };
};

/** The nodes of one kind of wear. All materials of that kind use the same ones, and so the same program. */
function surface(noise: Texture, wear: Wear, tidal: boolean, sheet: boolean) {
  const picture = ground(noise), age = own('age'), snowy = own('snow'), wetness = own('wetness'), frost = own('frost');
  // The colour is worked out first and leaves these for the rest.
  const rough = property('float', 'wearRough'), metal = property('float', 'wearMetal'), lean = property('vec2', 'wearLean');

  const colorNode = Fn((builder: NodeBuilder) => {
    const geometry = (builder as unknown as { geometry: BufferGeometry }).geometry, known = geometry.hasAttribute('piece') && geometry.hasAttribute('span');
    const marks = known ? found(geometry.attributes.piece!.normalized) : { q: vec4(attribute<'vec3'>('spot', 'vec3'), 0), size: vec4(1e3, 1e3, 1e3, 1e3) };
    const spot = varying(attribute<'vec3'>('spot', 'vec3')).toVar(), paint = varying(attribute<'vec3'>('color', 'vec3')).toVar();
    const q = marks.q.toVar(), size = marks.size.toVar();
    /** The way a surface faces in its own room, whatever has been done to the part since: from how the position changes on the screen. */
    const facing = (dx: Vec3, dy: Vec3) => { const n = cross(dx, dy); return abs(n.div(max(length(n), 1e-20))); };

    // Level and upright place on the surface, in metres, and how both change from pixel to pixel.
    const sx = dFdx(spot).toVar(), sy = dFdy(spot).toVar(), n = facing(sx, sy).toVar(), flat = step(0.75, n.y).toVar(), wall = flat.oneMinus().toVar(), side = n.x.greaterThan(n.z.mul(1.03)).and(flat.lessThan(0.5)).toVar();
    const rise = (wear === 'roof' ? n.y.mul(n.y).oneMinus().max(0.05).sqrt().reciprocal() : float(1)).toVar(), top = flat.greaterThan(0.5);
    const place = (v: Vec3) => vec2(select(side, v.z, v.x), select(wear === 'roof' ? n.y.greaterThan(0.95) : top, v.z, v.y.mul(rise)));
    const p = place(spot).toVar(), dx = place(sx).toVar(), dy = place(sy).toVar(), u = p.x, v = p.y, wide = abs(dx).add(abs(dy)).toVar(), y = spot.y;
    // The same on the piece: along its grain and across.
    const qx = dFdx(q.xyz).toVar(), qy = dFdy(q.xyz).toVar(), qn = facing(qx, qy).toVar(), end = qn.x.greaterThan(0.72).toVar(), broadside = qn.z.greaterThan(qn.y.mul(1.03)).toVar();
    const lay = (v: Vec3) => vec2(select(end, v.y, v.x), select(end, v.z, select(broadside, v.y, v.z)));
    const g = lay(q.xyz).toVar(), gx = lay(qx).toVar(), gy = lay(qy).toVar(), gw = abs(gx).add(abs(gy)).toVar(), gs = lay(size.xyz).toVar();
    // A whole number, made whole again: what is mixed between the corners is a little off, and a hash makes much of that.
    const seed = floor(q.w.add(0.5)).div(1024).toVar();
    // Metres to the nearest edge of the piece.
    const rim = min(gs.x.sub(abs(g.x)), gs.y.sub(abs(g.y))).toVar(), pixel = max(wide.x, wide.y).toVar();

    // Small pieces differ by their number, and copies of the same thing by theirs. Large faces share theirs, so patterns pass on from wall to gable.
    const copy = float(instanceIndex).toVar(), far = select(size.y.greaterThan(0.3), 0, seed).add(copy.mul(0.137)).toVar(), shift = vec2(far.mul(7.3), far.mul(3.1)).toVar();
    const read = (at: Vec2) => texture(picture, at).toVar(), tilt = (t: Vec4) => t.ba.mul(255).sub(128).mul(STEEP / 127);
    const broad = read(p.mul(0.17).add(shift)), fine = read(p.mul(1.13).add(shift));
    lean.assign(vec2(0));
    /** Adds relief that rises by `grad` along two coordinates, given how those change on the screen. */
    const bend = (grad: Vec2, x: Vec2 = dx, y: Vec2 = dy) => { lean.addAssign(vec2(dot(grad, x), dot(grad, y))); };
    /** Near an edge of the piece, over `band` metres with a ragged border. */
    const edge = (band: Float) => { const b = min(band, gs.y.mul(0.28)); return smoothstep(0, max(b.add(pixel), 1e-3), rim.add(fine.g.sub(0.5).mul(b))).oneMinus().mul(b.div(b.add(pixel.mul(0.5)))); };
    const grey = (c: Vec3) => dot(c, vec3(0.2126, 0.7152, 0.0722));

    const c = paint.toVar(), low = exp(max(y, 0).mul(-2.2)).mul(wall).toVar(), below = max(size.w.sub(y), 0).toVar();
    metal.assign(0);

    if (wear === 'painted-wood') {
      // Lapped weatherboards on whatever is big enough; a small piece is a board itself, with the grain along it.
      const P = 0.155, big = wall.mul(step(0.3, size.y)).toVar(), row = v.div(P).toVar(), id = floor(row).toVar(), up = row.sub(id).toVar(), own = hash(id.add(copy.mul(31))).toVar();
      const run = u.div(3.7).add(own).toVar(), tail = fract(run), ends = under(0.02, 0.4, min(tail, tail.oneMinus()).mul(3.7)).toVar(), tone = hash(id.add(floor(run).mul(17.3))).toVar();
      const thread = big.greaterThan(0.5), ga = select(thread, u, g.x), gc = select(thread, v, g.y), grain = read(vec2(ga.mul(0.31).add(select(thread, tone.mul(5.7), seed.mul(9.1))), gc.mul(4.3)));
      const near = seen(P, wide.y).toVar(), lip = under(0.02, 0.3, up).mul(near).mul(big);
      const ripe = age.mul(float(0.06).add(low.mul(0.75)).add(ends.mul(big).mul(0.26).mul(near)).add(lip.mul(0.14)).add(edge(age.mul(0.05)).mul(0.3))).add(broad.r.sub(0.5).mul(age).mul(0.3));
      const bare = smoothstep(0.37, 0.43, ripe.add(grain.r.mul(0.62).add(fine.g.mul(0.38)).sub(0.5).mul(0.7))).toVar();
      const wood = mix(vec3(0.115, 0.1, 0.085), vec3(0.34, 0.325, 0.295), grain.g.mul(0.75).add(fine.r.mul(0.25)));
      // Sun takes the strength out of the colour, more on some boards than on others.
      c.mulAssign(select(thread, tone, seed).sub(0.5).mul(0.3).mul(max(near, 0.35)).add(1));
      c.assign(mix(c, vec3(grey(c)).mul(1.1).add(0.05), age.mul(broad.g.mul(0.3).add(tone.mul(near).mul(0.12)).add(0.06))));
      c.mulAssign(grain.g.sub(0.5).mul(0.13).mul(age.add(0.5)).add(1));
      c.assign(mix(c, wood, bare));
      const gap = lines(v.add(0.013), P, 0.013, wide.y).mul(big), butt = lines(run.mul(3.7).add(0.0025), 3.7, 0.005, wide.x).mul(big);
      c.mulAssign(gap.mul(0.8).oneMinus().mul(butt.mul(0.6).oneMinus()).mul(over(0.45, 0.95, up).mul(0.16).mul(near).mul(big).oneMinus()));
      rough.assign(mix(age.mul(0.25).add(0.55), 0.92, bare));
      // Each board leans out over the one below it, and has a round lower edge.
      bend(vec2(0, float(-0.1).add(under(0, 0.1, up).mul(0.9).mul(seen(0.02, wide.y))).mul(big)));
      bend(tilt(grain).mul(vec2(0.31, 4.3)).mul(mix(float(0.0008), 0.0022, bare)), select(thread, dx, gx), select(thread, dy, gy));
    } else if (wear === 'timber') {
      // Big faces are made of planks. The grain runs along the longest side.
      const P = 0.17, planked = step(0.22, gs.y).toVar(), row = g.y.add(gs.y).div(P).toVar(), id = floor(row).mul(planked).add(seed.mul(53)).toVar(), own = hash(id).toVar();
      const butt = under(0.71, 0.73, qn.x).oneMinus().mul(step(size.y, 0.25)).toVar(), grain = read(vec2(g.x.mul(0.24).add(own.mul(7.7)), g.y.mul(3.6).add(own)));
      const silver = age.mul(1.1).mul(broad.r.mul(0.45).add(0.55)).add(own.sub(0.5).mul(0.25)).clamp(0, 0.92);
      c.mulAssign(own.mul(0.5).add(0.75)); c.assign(mix(c, vec3(0.36, 0.35, 0.33).mul(grey(c).mul(1.4).add(0.5)), silver));
      c.mulAssign(grain.r.mul(0.6).add(fine.g.mul(0.25)).add(0.55));
      // Long dry cracks, and dark end grain.
      const split = over(0.86, 0.95, grain.g).mul(age.mul(0.8).add(0.2)).mul(butt.oneMinus());
      c.mulAssign(split.mul(0.62).oneMinus()); c.mulAssign(butt.mul(0.35).oneMinus());
      c.mulAssign(lines(g.y.add(gs.y).add(0.006), P, 0.012, gw.y).mul(planked).mul(0.8).oneMinus()); c.mulAssign(edge(float(0.02)).mul(0.22).add(1));
      rough.assign(0.9);
      bend(tilt(grain).mul(vec2(0.24, 3.6)).mul(0.004), gx, gy);
    } else if (wear === 'painted-steel' || wear === 'steel') {
      const run = read(vec2(u.mul(2.9), v.mul(0.1)).add(shift));
      // Welded plates on large faces.
      const plated = step(1.6, size.y).mul(wall).toVar(), course = v.div(1.5).toVar(), seam = max(lines(v.add(0.006), 1.5, 0.012, wide.y), lines(u.add(hash(floor(course)).mul(3)), 3, 0.01, wide.x)).mul(plated).toVar();
      const under1 = mix(exp(below.mul(-0.9)), exp(fract(course).oneMinus().mul(-2.4)), plated).toVar(), worn = edge(age.mul(0.05).add(0.012)).toVar();
      const spots = fine.g.mul(0.62).add(broad.r.mul(0.38)).sub(0.5);
      if (wear === 'painted-steel') {
        const ripe = age.mul(low.mul(0.34).add(worn.mul(0.42)).add(lines(v.add(0.03), 1.5, 0.05, wide.y).mul(plated).mul(0.24)).add(0.1));
        const rust = smoothstep(0.36, 0.42, ripe.add(spots.mul(0.6))).toVar(), halo = smoothstep(0.29, 0.42, ripe.add(spots.mul(0.6)));
        const chalk = age.mul(broad.g.mul(0.35).add(0.12)).toVar();
        c.assign(mix(c, vec3(grey(c)).mul(1.05).add(0.06), chalk)); c.mulAssign(fine.r.sub(0.5).mul(0.07).add(1)); c.mulAssign(seam.mul(0.4).oneMinus());
        // Thin runs of rust water below seams and edges, and grey ones of rain and dust.
        const streak = over(0.8, 0.96, run.r).mul(under1).mul(over(0.25, 0.75, broad.r)).mul(age).mul(wall).toVar(), wash = over(0.45, 0.9, run.g).mul(age).mul(wall).mul(0.2);
        c.mulAssign(vec3(0.78, 0.74, 0.68).sub(1).mul(wash.mul(1.5)).add(1)); c.assign(mix(c, vec3(0.13, 0.047, 0.02), streak.mul(1.2).add(halo.mul(0.35)).min(0.8)));
        c.assign(mix(c, mix(vec3(0.05, 0.026, 0.018), vec3(0.2, 0.072, 0.026), fine.r), rust));
        rough.assign(mix(chalk.mul(0.9).add(0.4).add(wash.mul(0.3)), 0.93, rust)); bend(tilt(fine).mul(1.13 * 0.0035).mul(rust));
      } else {
        // Bare metal is grey and mirrors; what is painted brown here is rust already.
        const warm = over(0.25, 0.6, paint.r.sub(paint.b).div(max(paint.r, 0.01))), ripe = age.mul(low.mul(0.25).add(worn.mul(0.25)).add(0.22));
        const rust = max(smoothstep(0.4, 0.6, ripe.add(spots.mul(0.75))).mul(0.85), warm).toVar();
        c.assign(mix(c.mul(1.4).add(0.05).mul(run.r.mul(0.3).add(0.85)), mix(vec3(0.06, 0.032, 0.022), vec3(0.22, 0.09, 0.038), fine.r.mul(0.6).add(run.g.mul(0.4))), rust)); c.mulAssign(seam.mul(0.4).oneMinus());
        metal.assign(rust.oneMinus().mul(0.9)); rough.assign(mix(run.g.mul(0.14).add(fine.r.mul(0.12)).add(age.mul(0.15)).add(0.28), 0.92, rust)); bend(tilt(fine).mul(1.13 * 0.003).mul(rust.mul(0.8).add(0.1)));
      }
      // Plates are never quite flat.
      bend(tilt(broad).mul(0.17 * 0.009)); bend(vec2(0, seam.mul(0.3)));
    } else if (wear === 'concrete') {
      const big = wall.mul(step(0.6, size.y)).toVar(), wave = v.add(broad.r.sub(0.5).mul(0.035)).toVar(), lift = floor(wave.div(1.15)), run = read(vec2(u.mul(1.45), v.mul(0.085)).add(shift));
      c.mulAssign(broad.g.mul(0.26).add(fine.r.mul(0.16)).add(0.79)); c.mulAssign(hash(lift).sub(0.5).mul(0.16).mul(seen(1.15, wide.y)).mul(big).add(1));
      c.assign(mix(c, c.mul(vec3(1.08, 1, 0.86)), broad.r.mul(0.7)));
      // Lines where the work of a day ended, faint marks of the boards of the mould, and joints between its panels.
      const pour = lines(wave, 1.15, 0.018, wide.y).mul(big), mould = lines(v, 0.23, 0.006, wide.y).mul(big), panel = lines(u, 2.4, 0.01, wide.x).mul(big);
      c.mulAssign(pour.mul(0.42).oneMinus().mul(mould.mul(0.2).oneMinus()).mul(panel.mul(0.38).oneMinus()));
      // Holes of the ties that held the mould, a few with a trace of rust below.
      const cell = vec2(u.div(1.2), v.div(0.575).add(0.5)).toVar(), h = fract(cell).sub(0.5).mul(vec2(1.2, 0.575)).toVar(), r = length(h), hole = under(0, 1, r.sub(0.019).div(max(pixel, 0.003)).add(0.5)).mul(min(1, float(0.0011).div(pixel.mul(pixel)))).mul(big);
      const weeps = step(0.72, hash(floor(cell.x).add(floor(cell.y).mul(31.7)))), trace = under(0.01, 0.035, abs(h.x).add(fine.r.mul(0.012))).mul(step(h.y, 0)).mul(exp(h.y.mul(9))).mul(weeps).mul(big).mul(seen(0.05, wide.x));
      c.mulAssign(hole.mul(0.75).oneMinus()); c.assign(mix(c, vec3(0.17, 0.08, 0.035), trace.mul(age).mul(0.7)));
      // Rain runs down from the top, dark with soot and pale with lime.
      const wet = exp(below.mul(-0.55)).mul(0.75).add(0.25).mul(age).mul(wall), dark = over(0.5, 0.88, run.r).mul(wet).mul(over(0.1, 0.8, broad.g)), lime = over(0.8, 0.97, run.g).mul(wet).mul(over(0.4, 0.7, broad.g));
      c.mulAssign(dark.mul(0.5).oneMinus()); c.assign(mix(c, vec3(0.46, 0.45, 0.42), lime.mul(0.5)));
      // Frost breaks pieces off, first at the edges.
      const spall = smoothstep(0.5, 0.55, age.mul(edge(age.mul(0.16).add(0.02)).mul(0.6).add(0.1)).add(broad.g.mul(0.5).add(fine.g.mul(0.5)).sub(0.5).mul(0.72))).toVar();
      c.assign(mix(c, mix(paint.mul(0.42), paint.mul(1.05), fine.r).mul(0.85), spall));
      rough.assign(0.9); bend(tilt(fine).mul(mix(float(1.13 * 0.0022), 1.13 * 0.012, spall))); bend(tilt(broad).mul(0.17 * 0.008)); bend(vec2(0, pour.mul(0.35)));
    } else if (wear === 'masonry') {
      // Courses of stones with joints that are not quite straight; on level faces they are slabs.
      const H = 0.27, W = 0.56, at = vec2(u.add(tilt(fine).x.mul(0.0004)).add(broad.r.mul(0.05)), v.add(tilt(fine).y.mul(0.0004)).add(broad.g.mul(0.07))).toVar();
      const row = floor(at.y.div(H)).toVar(), shove = (k: Float) => hash(k.add(row.mul(57.3))).sub(0.5).mul(0.55), x = at.x.div(W).add(row.mul(0.5)).toVar(), k0 = floor(x).toVar();
      // The joint left of a stone lies anywhere around the whole number.
      const k = select(x.lessThan(k0.add(shove(k0))), k0.sub(1), select(x.greaterThanEqual(k0.add(1).add(shove(k0.add(1)))), k0.add(1), k0)).toVar();
      const left = x.sub(k.add(shove(k))).mul(W).toVar(), right = k.add(1).add(shove(k.add(1))).sub(x).mul(W).toVar(), bottom = fract(at.y.div(H)).mul(H).toVar(), upper = float(H).sub(bottom).toVar();
      const dl = max(float(0.05).sub(min(left, right)), 0), dt = max(float(0.05).sub(min(bottom, upper)), 0), inner = float(0.05).sub(length(vec2(dl, dt))).toVar();
      const joint = smoothstep(-0.5, 0.5, inner.sub(0.011).div(max(pixel, 0.004))).oneMinus(), some = seen(0.3, pixel).toVar(), mortar = mix(float(0.13), joint, some).toVar();
      const tone = mix(float(0.5), hash(k.add(row.mul(13.7))), some).toVar(), hue = hash(k.mul(3.3).add(row.mul(7.9)));
      c.mulAssign(tone.mul(0.75).add(0.6)); c.mulAssign(mix(vec3(1), mix(vec3(1.1, 1, 0.88), vec3(0.93, 1, 1.08), hue), some)); c.mulAssign(fine.r.mul(0.4).add(fine.g.mul(0.22)).add(0.68));
      c.mulAssign(under(0.012, 0.035, inner).mul(0.3).mul(some).oneMinus());
      c.assign(mix(c, vec3(0.25, 0.24, 0.22).mul(fine.g.mul(0.5).add(0.62)), mortar.mul(0.85)));
      rough.assign(0.93);
      // Every stone is round at its edges.
      const round = under(0.008, 0.045, inner).mul(joint.oneMinus()).mul(seen(0.09, pixel)).mul(0.75);
      bend(vec2(select(left.lessThan(right), 1, -1).mul(step(dt, dl)), select(bottom.lessThan(upper), 1, -1).mul(step(dl, dt))).mul(round));
      bend(tilt(fine).mul(1.13 * 0.011).mul(mortar.mul(0.6).oneMinus())); bend(tilt(broad).mul(0.17 * 0.02));
    } else {
      const pitched = step(0.2, n.y).toVar();
      if (sheet) {
        // Waves that run down the slope, sheets that lap, and rust from their lower ends.
        const P = 0.15, a = u.mul((Math.PI * 2) / P), close = seen(P, wide.x).mul(pitched).toVar(), course = v.div(2.2).toVar(), up = fract(course).mul(2.2), panel = hash(floor(u.div(0.9)).add(floor(course).mul(9.7)));
        const lap = lines(v, 2.2, 0.016, wide.y).mul(pitched), run = read(vec2(u.mul(1.7), v.mul(0.1)));
        c.mulAssign(panel.sub(0.5).mul(0.16).mul(seen(0.9, pixel)).add(1)); c.mulAssign(sin(a).mul(0.13).mul(close).add(1)); c.assign(mix(c, vec3(grey(c)).add(0.04), age.mul(broad.g).mul(0.35)));
        const rust = smoothstep(0.46, 0.56, age.mul(under(0, 0.5, up).mul(0.3).add(edge(float(0.08)).mul(0.25)).add(0.14)).add(run.r.mul(0.4).add(broad.r.mul(0.3)).add(fine.g.mul(0.3)).sub(0.5).mul(0.68))).toVar();
        c.assign(mix(c, mix(vec3(0.06, 0.03, 0.02), vec3(0.2, 0.078, 0.03), fine.r), rust)); c.mulAssign(lap.mul(0.6).oneMinus());
        rough.assign(mix(age.mul(0.25).add(0.42), 0.92, rust)); metal.assign(0); bend(vec2(cos(a).mul(0.55).mul(close), 0));
      } else {
        // Strips of felt across the slope, each over the next lower one, with grit on it.
        const P = 0.86, row = v.div(P).add(broad.r.mul(0.03)).toVar(), up = fract(row).toVar(), near = seen(P, wide.y).toVar(), own = hash(floor(row));
        const lap = lines(row.mul(P).add(0.012), P, 0.02, wide.y).mul(pitched);
        c.mulAssign(own.sub(0.5).mul(0.26).mul(near).mul(pitched).add(1)); c.mulAssign(fine.g.mul(0.34).add(broad.g.mul(0.3)).add(0.68)); c.assign(mix(c, vec3(grey(c)).mul(1.15).add(0.025), age.mul(broad.r).mul(0.6)));
        c.mulAssign(lap.mul(0.6).oneMinus()); c.assign(mix(c, vec3(0.1, 0.11, 0.075), over(0.7, 0.95, fine.r.mul(0.4).add(broad.g.mul(0.6))).mul(age).mul(0.45)));
        rough.assign(0.94); bend(vec2(0, float(-0.02).add(under(0, 0.05, up).mul(0.6).mul(seen(0.05, wide.y))).mul(pitched))); bend(tilt(fine).mul(1.13 * 0.003)); bend(tilt(broad).mul(0.17 * 0.02));
      }
    }

    const wn = normalize(normalWorldGeometry).toVar(), upward = wn.y;
    if (tidal) {
      // Weed where it is under water twice a day, damp above that, and salt where the spray dries.
      const h = y.add(broad.r.sub(0.5).mul(0.16)).toVar(), damp = under(0.45, 0.8, h.add(fine.r.sub(0.5).mul(0.1))).toVar(), weed = under(0.12, 0.3, h.add(fine.g.sub(0.5).mul(0.13))).toVar();
      const salt = over(0.68, 0.8, h).mul(under(0.82, 1.05, h)).mul(over(0.35, 0.8, fine.r)).mul(wall);
      c.mulAssign(damp.mul(0.58).oneMinus()); c.assign(mix(c, vec3(0.5, 0.52, 0.52), salt.mul(0.3)));
      c.assign(mix(c, mix(vec3(0.012, 0.013, 0.009), vec3(0.036, 0.038, 0.018), fine.r), weed.mul(0.92)));
      rough.assign(mix(mix(rough, 0.42, damp), 0.6, weed)); metal.mulAssign(damp.mul(0.7).oneMinus()); bend(tilt(fine).mul(1.13 * 0.012).mul(weed));
    } else {
      // Mud and grit thrown up by rain and thaw, and the shade where it meets the ground.
      const splash = exp(abs(y).mul(-3.4)).mul(broad.r.mul(0.6).add(fine.g.mul(0.5))).mul(wall), shade = exp(abs(y).mul(-7)).mul(wall);
      c.assign(mix(c, vec3(0.115, 0.098, 0.08), splash.mul(age.mul(0.5).add(0.2)))); c.mulAssign(shade.mul(0.45).oneMinus()); rough.assign(mix(rough, 0.92, splash)); metal.mulAssign(splash.mul(0.8).oneMinus());
    }

    // Snow lies on what points up, thin and torn at its borders, and blows against the foot.
    // On a roof it slides and melts in wide fields, on every house in its own way.
    const field = wear === 'roof' ? read(positionWorld.xz.mul(0.075)) : broad, patch = field.r.mul(0.66).add(broad.g.mul(0.2)).add(fine.r.mul(0.14)).toVar();
    const lies = smoothstep(0, 0.2, snowy.mul(1.3).sub(patch)).mul(smoothstep(0.28, 0.62, upward.add(fine.g.sub(0.5).mul(0.2)))).toVar();
    const bank = snowy.mul(patch).mul(0.34).toVar(), drift = tidal ? float(0) : smoothstep(bank.mul(0.6).sub(pixel), bank.add(0.012).add(pixel), abs(y)).oneMinus().mul(0.85).mul(wall).mul(min(snowy.mul(4), 1)), snow = max(lies, drift).toVar();
    // Paint of a very bright, bluish white is snow that was modelled: it gets no wear.
    const modelled = over(0.58, 0.68, paint.r).mul(over(1.04, 1.12, paint.b.div(max(paint.r, 0.01)))).toVar();
    c.assign(mix(c, vec3(0.74, 0.8, 0.86).mul(fine.r.mul(0.1).add(0.95)), snow)); c.assign(mix(c, paint.mul(broad.r.mul(0.08).add(0.95)), modelled));
    snow.assign(max(snow, modelled)); rough.assign(mix(rough, 0.95, snow).clamp(0.05, 1)); metal.mulAssign(snow.oneMinus()); lean.mulAssign(snow.mul(0.85).oneMinus()); bend(tilt(broad).mul(0.17).mul(snow.mul(0.03).sub(lies.mul(lies.oneMinus()).mul(0.5))));
    // A water film darkens porous substrates and smooths their dielectric response.
    // Frost replaces exposed material, not modelled snow. Both masks follow local
    // weathering marks, remain stable on moving structures and use no extra texture reads.
    const exposed = snow.oneMinus().saturate();
    const frostCover = frost.mul(smoothstep(0.20, 0.80, patch).mul(0.65).add(0.35))
      .mul(smoothstep(-0.15, 0.65, upward).mul(0.75).add(0.25)).mul(exposed).saturate().toVar();
    const film = wetness.mul(broad.g.mul(0.35).add(0.65)).mul(exposed)
      .mul(frostCover.oneMinus()).saturate().toVar();
    const darkening = wear === 'timber' || wear === 'concrete' || wear === 'masonry' || (wear === 'roof' && !sheet) ? 0.38 : 0.12;
    c.mulAssign(film.mul(darkening).oneMinus());
    rough.assign(mix(rough, min(rough, 0.24), film));
    c.assign(mix(c, vec3(0.70, 0.78, 0.84).mul(fine.r.mul(0.12).add(0.88)), frostCover));
    rough.assign(mix(rough, 0.82, frostCover).clamp(0.05, 1));
    metal.mulAssign(frostCover.oneMinus());
    lean.mulAssign(film.mul(0.35).oneMinus());
    return vec4(max(c, 0), 1);
  })();

  // Tilts the normal by a height that is only known by how it changes on the screen, so it does not matter how the part was turned.
  const normalNode = Fn(() => {
    const px = dFdx(positionView).toVar(), py = dFdy(positionView).toVar(), n = normalView.toVar(), a = cross(py, n).toVar(), b = cross(n, px).toVar(), det = dot(px, a).toVar();
    // Steep relief at a grazing angle is held back: it would sparkle.
    const slope = a.mul(lean.x).add(b.mul(lean.y)).div(select(det.lessThan(0), min(det, -1e-12), max(det, 1e-12))).toVar(), much = length(slope);
    return normalize(n.sub(slope.div(max(much.div(1.2), 1))));
  })();
  return { colorNode, normalNode, roughnessNode: rough, metalnessNode: metal };
}

export interface SurfaceWeather {
  wetness: number;
  frost: number;
}
function checkedCoverage(value: number, name: string): number {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError(`${name} must be finite and between 0 and 1`);
  return value;
}

/** Changes only runtime weather uniforms; no material rebuild or texture allocation.
 * The caller owns the material and passes weather explicitly. Shared materials
 * affect all their meshes, so use a separate material for separately exposed parts.
 */
export function setSurfaceWeather(material: MeshStandardNodeMaterial, weather: Partial<SurfaceWeather>): void {
  const state = material.userData.weathered as (SurfaceWeather | undefined);
  if (!state || typeof state.wetness !== 'number' || typeof state.frost !== 'number') throw new Error('Expected a weathered material');
  const wetness = checkedCoverage(weather.wetness ?? state.wetness, 'wetness');
  const frost = checkedCoverage(weather.frost ?? state.frost, 'frost');
  Object.assign(state, { wetness, frost });
}

const kinds = new WeakMap<Texture, Map<string, ReturnType<typeof surface>>>();

/** The geometry needs the attributes `color`, the paint, and `spot`, from `rooted`. One material for each look; ask for it once and share it. */
export function weathered(noise: Texture, wear: Wear, look: WearLook = {}): MeshStandardNodeMaterial {
  const wetness = checkedCoverage(look.wetness ?? 0, 'wetness'), frost = checkedCoverage(look.frost ?? 0, 'frost');
  let all = kinds.get(noise); if (!all) kinds.set(noise, all = new Map());
  const tidal = look.tidal ?? false, sheet = wear === 'roof' && (look.sheet ?? false), kind = `${wear} ${tidal} ${sheet}`;
  let nodes = all.get(kind); if (!nodes) all.set(kind, nodes = surface(noise, wear, tidal, sheet));
  const m = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
  m.name = `weathered ${wear}`; m.userData.weathered = { age: look.age ?? 0.5, snow: look.snow ?? 0.5, wetness, frost };
  return Object.assign(m, nodes);
}
