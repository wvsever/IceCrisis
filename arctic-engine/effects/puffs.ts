/** Clouds of fine snow. Each puff is a real little cloud, worked out once in three dimensions with its light from six sides, and shown on a flat shape that faces the camera. */
import { BufferAttribute, DataTexture, DoubleSide, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, RGBAFormat, type Texture } from 'three';
import { NodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, cos, dot, length, max, mix, positionGeometry, select, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Reveals } from './flecks.ts';
import { BACK, depthOf, dusted, RIGHT, sunny, UP, type Float, type Snowfield, type Vec2, type Vec3, type Vec4 } from './snowfield.ts';

const POINTS = 80, DEEP = 40, KINDS = 2;
let made: { sides: Texture; rest: Texture; cut: readonly BufferAttribute[] } | null = null;
/** Four clouds in two pictures. `sides`: light from the right, the left, above and below. `rest`: light from the front and from behind, and how thick the cloud is. */
function puffs() {
  if (made) return made;
  let seed = 4242; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, G = 32, lattice = Float32Array.from({ length: G ** 3 }, random);
  const noise = (x: number, y: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), c = w * w * (3 - 2 * w), i0 = i & 31, i1 = (i + 1) & 31, j0 = (j & 31) * G, j1 = ((j + 1) & 31) * G, k0 = (k & 31) * G * G, k1 = ((k + 1) & 31) * G * G;
    const row = (jj: number, kk: number) => lattice[kk + jj + i0]! * (1 - a) + lattice[kk + jj + i1]! * a;
    return (row(j0, k0) * (1 - b) + row(j1, k0) * b) * (1 - c) + (row(j0, k1) * (1 - b) + row(j1, k1) * b) * c;
  };
  const wide = POINTS * KINDS, sides = new Uint8Array(wide * wide * 4), rest = new Uint8Array(wide * wide * 4), N = POINTS * POINTS, thick = new Float32Array(N * DEEP), light = Array.from({ length: 6 }, () => new Float32Array(N * DEEP));
  for (let kind = 0; kind < KINDS * KINDS; kind++) {
    const o = kind * 7.3 + 40;
    for (let k = 0, n = 0; k < DEEP; k++) for (let j = 0; j < POINTS; j++) for (let i = 0; i < POINTS; i++, n++) {
      const x = ((i + 0.5) / POINTS) * 2 - 1, y = ((j + 0.5) / POINTS) * 2 - 1, z = ((k + 0.5) / DEEP) * 2 - 1, r = Math.hypot(x, y, z); thick[n] = 0; if (r >= 0.98) continue;
      const big = noise(x * 1.7 + o, y * 1.7 + o, z * 1.7 + o), bent = big * 1.4, small = noise(x * 4.3 + o + bent, y * 4.3 + o, z * 4.3 + o - bent) * 0.6 + noise(x * 9.7 + o, y * 9.7 + o + bent, z * 9.7 + o) * 0.4;
      thick[n] = Math.max(0, (1 - r / 0.98) * 1.25 + (big - 0.5) * 0.75 + (small - 0.5) * 0.85 - 0.22) * Math.min(1, (0.98 - r) * 5);
    }
    // Light that is left after the way through the cloud, from each side in turn.
    const pass = (to: Float32Array, count: number, from: (c: number) => number, step: number, long: number, metre: number) => { for (let c = 0; c < count; c++) { let n = from(c), sum = 0; for (let s = 0; s < long; s++, n += step) { sum += thick[n]! * metre; to[n] = Math.exp(-sum * 1.9) * 0.8 + Math.exp(-sum * 0.45) * 0.2; } } };
    const along = 2 / POINTS * 2.4, deep = 2 / DEEP * 2.4, rows = POINTS * DEEP;
    pass(light[0]!, rows, (c) => c * POINTS + POINTS - 1, -1, POINTS, along); pass(light[1]!, rows, (c) => c * POINTS, 1, POINTS, along);
    const column = (c: number) => Math.floor(c / POINTS) * N + (c % POINTS); pass(light[2]!, rows, (c) => column(c) + N - POINTS, -POINTS, POINTS, along); pass(light[3]!, rows, column, POINTS, POINTS, along);
    pass(light[4]!, N, (c) => c + N * (DEEP - 1), -N, DEEP, deep); pass(light[5]!, N, (c) => c, N, DEEP, deep);
    for (let j = 0, c = 0; j < POINTS; j++) for (let i = 0; i < POINTS; i++, c++) {
      const sum = [0, 0, 0, 0, 0, 0]; let clear = 1, all = 0;
      for (let k = DEEP - 1; k >= 0; k--) { const n = k * N + c, part = 1 - Math.exp(-thick[n]! * deep * 1.5); if (part <= 0) continue; const w = clear * part; for (let q = 0; q < 6; q++) sum[q]! += light[q]![n]! * w; all += w; clear *= 1 - part; }
      const at = ((Math.floor(kind / KINDS) * POINTS + j) * wide + (kind % KINDS) * POINTS + i) * 4, byte = (v: number) => Math.min(255, Math.round((v / Math.max(all, 1e-4)) * 255));
      if (all < 1e-4) { sides.fill(200, at, at + 4); rest.fill(200, at, at + 2); rest[at + 3] = 0; continue; }
      for (let q = 0; q < 4; q++) sides[at + q] = byte(sum[q]!); rest[at] = byte(sum[4]!); rest[at + 1] = byte(sum[5]!); rest[at + 3] = Math.round(Math.min(1, all) * 255);
    }
  }
  const map = (data: Uint8Array) => { const t = new DataTexture(data, wide, wide, RGBAFormat); t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
  return made = { sides: map(sides), rest: map(rest), cut: cut(rest, wide) };
}
/** Eight corners close around each cloud, as x and y of two clouds at a time. Much of a square or a round shape would be drawn for nothing, one on top of the other. */
function cut(rest: Uint8Array, wide: number) {
  const all = [new Float32Array(32), new Float32Array(32)], way = (n: number) => (n / 8) * Math.PI * 2;
  for (let kind = 0; kind < KINDS * KINDS; kind++) {
    const far = new Float32Array(9);
    for (let j = 0; j < POINTS; j++) for (let i = 0; i < POINTS; i++) {
      // As thin as this it never shows, not even in the middle of a fresh puff.
      if (rest[((Math.floor(kind / KINDS) * POINTS + j) * wide + (kind % KINDS) * POINTS + i) * 4 + 3]! < 4) continue;
      for (let n = 0; n < 8; n++) far[n] = Math.max(far[n]!, ((i + 0.5) / POINTS - 0.5) * Math.cos(way(n)) + ((j + 0.5) / POINTS - 0.5) * Math.sin(way(n)));
    }
    far[8] = far[0]!;
    // Where two sides meet, with a point of the picture to spare.
    for (let n = 0; n < 8; n++) { const p = way(n), q = way(n + 1), f = far[n]! + 1 / POINTS, g = far[n + 1]! + 1 / POINTS, d = Math.sin(q - p); all[kind >> 1]!.set([(f * Math.sin(q) - g * Math.sin(p)) / d, (g * Math.cos(p) - f * Math.cos(q)) / d], n * 4 + (kind & 1) * 2); }
  }
  return all.map((a) => new BufferAttribute(a, 4));
}

/** An eight-sided shape around a puff: a fifth less to draw than a square. */
export function octagon() {
  const at = new Float32Array(24); for (let n = 0; n < 8; n++) { const a = ((n + 0.5) / 8) * Math.PI * 2, r = 0.5 / Math.cos(Math.PI / 8); at.set([Math.cos(a) * r, Math.sin(a) * r, 0], n * 3); }
  const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]); return g;
}
/** How much of something shows where it is laid over the finished scene, `ahead` metres before the camera. In the scene itself its depth sees to that. `soft`: over how many metres it fades before what stands behind it. */
export const front = (alpha: Float, ahead: Float, reveals: Reveals, soft?: Float): Float => (reveals ? alpha.mul(reveals(ahead, soft)) as unknown as Float : alpha);
export interface Puff {
  /** The middle, in the world. */ at: Vec3; /** Width in metres. */ size: Float; alpha: Float; /** How it is turned, in radians. */ turn: Float; /** 0 to 1, which cloud it is. */ kind: Float;
  /** Whether the rest of the cloud is between this puff and the sun: -1 on the far side, 1 on the near side. */ facing: Float;
  /** Wider than high by this much. */ long?: number;
  /** Where the puffs are laid over the finished scene: see `Picture.reveals`. */ reveals?: Reveals;
}
/** Draws puffs. All light is worked out for each corner; a pixel only reads the two pictures. */
export function puffMesh(count: number, order: number, field: Snowfield, { at, size, alpha, turn, kind, facing, long = 1, reveals = null }: Puff) {
  const { land } = field, SUNWAY = vec3(field.sun.x, field.sun.y, field.sun.z), { sides, rest, cut } = puffs(), centre = at.toVar(), wide = size.toVar(), away = depthOf(centre).toVar(), here = land(centre.xz).toVar();
  // The camera drives through its own cloud: what is close to it has to be as good as gone.
  const near = smoothstep(wide.mul(0.35).add(1.2), wide.mul(0.7).add(4.6), away), solid = alpha.mul(near).toVar(), shown = select(solid.greaterThan(0.01), wide, 0);
  const c = cos(turn).toVar(), s = sin(turn).toVar(), which = kind.mul(3.999).floor().toVar(), cutA = attribute<'vec4'>('cutA', 'vec4'), cutB = attribute<'vec4'>('cutB', 'vec4'), four4 = select(which.lessThan(2), cutA, cutB).toVar(), p = select(which.mod(2).lessThan(1), four4.xy, four4.zw).toVar(), spun = vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)));
  const corner = centre.add(RIGHT.mul(spun.x.mul(shown).mul(long))).add(UP.mul(spun.y.mul(shown))).toVar();
  // The slope of the ground under it, so that it ends softly on a hill as well.
  const e = 0.7, dx = land(centre.xz.add(vec2(e, 0)) as Vec2).x.sub(here.x).div(e), dz = land(centre.xz.add(vec2(0, e)) as Vec2).x.sub(here.x).div(e), over = corner.y.sub(here.x).sub(dx.mul(corner.x.sub(centre.x))).sub(dz.mul(corner.z.sub(centre.z)));
  // The sun as the turned puff sees it. The squares of the parts add up to one.
  const sx = dot(SUNWAY, RIGHT).toVar(), sy = dot(SUNWAY, UP).toVar(), l = vec2(sx.mul(c).add(sy.mul(s)), sy.mul(c).sub(sx.mul(s))).toVar(), lz = dot(SUNWAY, BACK).toVar(), sq = l.mul(l).toVar();
  const four = varying(vec4(select(l.x.greaterThan(0), sq.x, 0), select(l.x.greaterThan(0), 0, sq.x), select(l.y.greaterThan(0), sq.y, 0), select(l.y.greaterThan(0), 0, sq.y))) as unknown as Vec4;
  const two = varying(vec2(select(lz.greaterThan(0), lz.mul(lz), 0), select(lz.greaterThan(0), 0, lz.mul(lz)))) as unknown as Vec2;
  const { bright, dark } = dusted(field, centre, sunny(here, centre.y)), day = varying(bright) as unknown as Vec3, shade = varying(dark) as unknown as Vec3;
  const cell = varying(vec2(which.mod(2), which.div(2).floor()).add(p.add(0.5).clamp(0.01, 0.99)).div(2)) as unknown as Vec2;
  const look = varying(vec4(solid, over.div(max(wide.mul(0.3), 0.12)), facing.mul(0.42).add(0.08), depthOf(corner as unknown as Vec3))) as unknown as Vec4;
  const m = new NodeMaterial(); m.transparent = true; m.depthWrite = false; m.fog = false; m.name = 'Snow dust';
  m.positionNode = corner;
  const back = texture(rest, cell).toVar(), lit = dot(texture(sides, cell), four).add(dot(back.xy as unknown as Vec2, two)).mul(0.85).add(look.z).smoothstep(-0.1, 1), mask = front(back.w.mul(look.x).mul(smoothstep(0, 1, look.y)) as unknown as Float, look.w as unknown as Float, reveals, varying(wide.mul(0.35).max(0.15)) as unknown as Float).toVar();
  m.maskNode = mask.greaterThan(0.004); m.colorNode = vec4(mix(shade, day, lit), mask);
  const g = octagon(); g.setAttribute('cutA', cut[0]!); g.setAttribute('cutB', cut[1]!); g.instanceCount = count; const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = order; return mesh;
}
/** The shade that a cloud throws on the snow: one soft spot under some of its puffs, moved away from the sun. */
export function shadeMesh(count: number, order: number, field: Snowfield, { at, size, alpha, reveals = null }: Pick<Puff, 'at' | 'size' | 'alpha' | 'reveals'>) {
  const { land } = field, SUNWAY = vec3(field.sun.x, field.sun.y, field.sun.z), centre = at.toVar(), high = max(centre.y.sub(land(centre.xz as Vec2).x), 0), under = centre.xz.sub(vec2(SUNWAY.x, SUNWAY.z).div(SUNWAY.y).mul(high)).toVar(), here = land(under as Vec2).toVar();
  // No shade in the shade. High up the light comes around it.
  // Under the camera the puffs themselves are gone, and a shade there would fill the picture.
  const wide = size.mul(1.15).toVar(), near = smoothstep(wide.mul(0.3), wide.mul(0.6).add(2.4), depthOf(centre)), solid = alpha.mul(near).mul(smoothstep(-0.7, 0.35, here.x.sub(here.y))).div(high.mul(0.35).add(1)).mul(smoothstep(75, 45, length(centre.sub(cameraPosition)))).toVar(), p = positionGeometry.xy.mul(select(solid.greaterThan(0.01), wide, 0)), spot = under.add(p).toVar(), m = new NodeMaterial();
  m.name = 'Shade of snow dust'; m.transparent = true; m.depthWrite = false; m.fog = false; m.positionNode = vec3(spot.x, land(spot as Vec2).x.add(0.07), spot.y);
  const look = varying(vec4(positionGeometry.xy.mul(2), solid, depthOf(m.positionNode as unknown as Vec3))) as unknown as Vec4, round = dot(look.xy, look.xy).oneMinus().max(0), mask = front(look.z.mul(round).mul(round) as unknown as Float, look.w as unknown as Float, reveals).toVar();
  m.maskNode = mask.greaterThan(0.004); m.colorNode = vec4(varying(field.hazed(vec3(0.44, 0.56, 0.74) as unknown as Vec3)), mask);
  const g = octagon(); g.instanceCount = count; const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = order; m.side = DoubleSide; return mesh;
}
