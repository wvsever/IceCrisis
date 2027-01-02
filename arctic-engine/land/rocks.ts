/** Rock from close by: a picture of broken rock made in code, the material that uses it, and shapes with flat broken faces and worn edges. */
import { BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, Matrix4, Quaternion, RepeatWrapping, RGBAFormat, Vector3, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Node } from 'three/webgpu';
import { abs, attribute, cameraViewMatrix, dot, exp, float, floor, fract, length, max, mix, normalize, normalView, normalWorldGeometry, positionView, positionWorld, sin, smoothstep, texture, varying, vec3, vec4 } from 'three/tsl';
import { NOW } from '../tsl/light-now.ts';
import { chance, gravel } from '../tsl/gravel.ts';

export { gravel };

type Vec3 = Node<'vec3'>; type Float = Node<'float'>;

/**
 * A seamless picture of a rock face, up is up: RG how it slopes, B how far a place stands out, A how light the stone is: each broken face has its own shade, with dark cracks between them and a fine grain.
 * Rock breaks into flat faces that meet in edges, and not into tiles with gaps: each spot shows whichever of the faces around it lies furthest out.
 */
function facePicture(size = 256): Texture {
  type Net = { px: number; py: number; at: Float32Array };
  const net = (px: number, py: number, s: number): Net => ({ px, py, at: Float32Array.from({ length: px * py }, (_, n) => chance(n % px, Math.floor(n / px), s)) });
  const read = ({ px, py, at }: Net, x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), k = i % px, l = k + 1 === px ? 0 : k + 1, m = (j % py) * px, n = m + px === at.length ? 0 : m + px;
    const p = at[m + k]!, q = at[n + k]!; return (p + (at[m + l]! - p) * a) * (1 - b) + (q + (at[n + l]! - q) * a) * b;
  };
  /** The same net all over the picture: first between two of its rows, then along them. */
  const spread = ({ px, py, at }: Net, by: number, out: Float32Array) => {
    const line = new Float32Array(px + 1), cell = new Int32Array(size), part = new Float32Array(size);
    for (let x = 0; x < size; x++) { const w = (x / size) * px, u = w - Math.floor(w); cell[x] = Math.floor(w); part[x] = u * u * (3 - 2 * u); }
    for (let y = 0, n = 0; y < size; y++) {
      const w = (y / size) * py, j = Math.floor(w), v = w - j, b = v * v * (3 - 2 * v), m = j * px, o = ((j + 1) % py) * px;
      for (let k = 0; k < px; k++) line[k] = (at[m + k]! + (at[o + k]! - at[m + k]!) * b) * by; line[px] = line[0]!;
      for (let x = 0; x < size; x++, n++) { const k = cell[x]!, a = line[k]!; out[n]! += a + (line[k + 1]! - a) * part[x]!; }
    }
    return out;
  };
  const blank = () => new Float32Array(size * size), high = blank(), grain = blank();
  /** How far the face that was found last stands out over the next one, which is nothing where two meet, and its shade. */
  let gap = 0, shade = 0;
  /** Broken faces, `nx` by `ny` of them in the picture. */
  const chips = (nx: number, ny: number, s: number) => {
    // Where each lies, how far out, and how it leans: worked out as a plane once, for all places that look at it.
    const of = new Float32Array(nx * ny * 5);
    for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) of.set([chance(a, b, s), chance(a, b, s + 1), chance(a, b, s + 2) * 0.75, (chance(a, b, s + 3) - 0.5) * 1.5, (chance(a, b, s + 4) - 0.62) * 1.7], (b * nx + a) * 5);
    const column = Int32Array.from({ length: nx * 3 }, (_, k) => (k % nx) * 5), line = Int32Array.from({ length: ny * 3 }, (_, l) => (l % ny) * nx * 5);
    return (u: number, v: number) => {
      const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y); let most = -9, next = -9, who = 0;
      for (let l = j - 1; l <= j + 1; l++) for (let k = i - 1, m = line[l]!; k <= i + 1; k++) {
        const n = m + column[k]!, dx = x - k - of[n]!, dy = y - l - of[n + 1]!, h = of[n + 2]! + dx * of[n + 3]! + dy * of[n + 4]! - 0.42 * (dx * dx + dy * dy); if (h > most) { next = most; most = h; who = n; } else if (h > next) next = h;
      }
      gap = most - next; shade = of[who + 2]! / 0.75 * 0.6 + of[who]! * 0.4; return most;
    };
  };
  const WX = spread(net(13, 13, 2), 0.5, spread(net(5, 5, 1), 1, blank())), WY = spread(net(17, 17, 4), 0.4, spread(net(4, 6, 3), 1, blank())), FINE = spread(net(85, 110, 7), 0.3, spread(net(32, 48, 6), 0.5, blank()));
  const large = chips(4, 6, 10), small = chips(11, 16, 20), wide = net(5, 9, 30), narrow = net(7, 27, 31);
  // By rows: a browser soon makes a small function fast that is called often, but not a long loop that runs once.
  const row = (y: number) => { for (let x = 0, n = y * size; x < size; x++, n++) {
    const u = x / size, v = y / size, wx = WX[n]!, wy = WY[n]!, pu = u + wx * 0.05 + 1, pv = v + wy * 0.055 + 1, fine = FINE[n]!, vein = pv * 9 + wx * 0.3;
    const wideFace = large(pu, pv), wideGap = gap, wideShade = shade, face = small(pu + wy * 0.04, pv + wx * 0.05), crack = Math.max(0, 1 - wideGap / 0.04) * 0.8 + Math.max(0, 1 - gap / 0.05) * 0.65;
    high[n] = wideFace * 0.42 + face * 0.22 + fine * 0.085;
    const cloud = 0.5 * read(wide, (u + 1) * 5, vein + 9) + 0.5 * read(narrow, (u + 1) * 7, vein * 3 + 27);
    grain[n] = 0.575 + (cloud - 0.5) * 0.3 + (wideShade - 0.5) * 0.16 + (shade - 0.5) * 0.3 + (fine - 0.4) * 0.3 + (chance(x, y, 40) - 0.5) * 0.24 - Math.min(1, crack) * 0.3;
  } };
  for (let y = 0; y < size; y++) row(y);
  const data = new Uint8Array(size * size * 4), slope = size * 11, byte = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let y = 0, n = 0; y < size; y++) {
    const above = y + 1 === size ? 0 : n + size, below = y ? n - size : (size - 1) * size;
    for (let x = 0, first = n; x < size; x++, n++) {
      const east = x + 1 === size ? first : n + 1, west = x ? n - 1 : first + size - 1, o = n * 4;
      data[o] = byte(128 + (high[east]! - high[west]!) * slope); data[o + 1] = byte(128 + (high[above + x]! - high[below + x]!) * slope); data[o + 2] = byte(high[n]! * 380 - 60); data[o + 3] = byte(grain[n]! * 255);
    }
  }
  const t = new DataTexture(data, size, size, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
let face: Texture | null = null;
export const rockFace = () => face ??= facePicture();

/** The picture is read a little sharper than the size on the screen asks for: cracks are one point wide and would be gone a step earlier. */
const CRISP = float(-0.6);

/**
 * Broken rock with snow on its ledges: grey and banded like gneiss, or dark and even like basalt with `bands` near zero. It is dark and wet at the sea,
 * and old faces out of reach of the water carry some lichen. Nine samples: the picture at three sizes, each from three sides.
 */
export function rockSurface(own: { snow: Float; rough: Float; bands: Float; deep: Vec3; light: Vec3 }, columnar = false) {
  const world = positionWorld, wn = normalize(normalWorldGeometry).toVar(), w2 = wn.mul(wn), w4 = w2.mul(w2), w8 = w4.mul(w4).toVar(), w = w8.div(w8.x.add(w8.y).add(w8.z)).toVar(), rock = rockFace();
  // Rock rises along y in the picture. From above there is no up, so it lies along x.
  const three = (map: Texture, p: Vec3) => [texture(map, p.zy).bias(CRISP).toVar(), texture(map, p.xz).bias(CRISP).toVar(), texture(map, p.xy).bias(CRISP).toVar()] as const;
  const all = ([a, b, c]: ReturnType<typeof three>) => a.mul(w.x).add(b.mul(w.y)).add(c.mul(w.z)).toVar();
  const lean = ([a, b, c]: ReturnType<typeof three>) => { const s = (t: Node<'vec4'>) => t.rg.mul(2).sub(1.004), x = s(a), y = s(b), z = s(c); return vec3(0, x.y, x.x).mul(w.x).add(vec3(y.x, 0, y.y).mul(w.y)).add(vec3(z.x, z.y, 0).mul(w.z)); };
  const wide = all(three(rock, world.mul(vec3(0.021, 0.029, 0.021)))).a.toVar(), large = three(rock, world.mul(0.083)), small = three(rock, world.mul(0.37).add(vec3(0.31, 0.17, 0.53))), big = all(large), fine = all(small);
  const grain = big.a.mul(0.66).add(fine.a.mul(0.34)), high = big.b.mul(0.55).add(fine.b.mul(0.45)).toVar();
  // Bands of dark and pale minerals; the colour changes slowly over a face.
  const tone = wide.sub(0.59).mul(0.5).add(0.5).add(grain.sub(0.59).mul(own.bands.mul(0.8).add(columnar ? 0.6 : 1.3)));
  // Light of the sky does not get under what leans over, which draws every edge, also where the sun stands behind the viewer.
  const near = exp(length(positionView).mul(-0.009)), broken = lean(large).mul(0.62).add(lean(small).mul(0.55).mul(near)).toVar(), under = broken.y.mul(-0.85).add(0.98).clamp(0.3, 1.25);
  // Cracks hold no light. They are in the same picture as the shades, as its darkest lines. Columns are apart from each other, so no long crack runs across them.
  const cracked = (columnar ? float(1) : smoothstep(0.28, 0.5, big.a).mul(0.5).add(0.5)).mul(smoothstep(0.26, 0.48, fine.a).mul(near).mul(0.4).add(near.mul(-0.4)).add(1));
  const plain = mix(own.deep, own.light, smoothstep(0.12, 0.88, tone)).mul(smoothstep(0.05, 0.75, high).mul(0.25).add(0.8)).mul(under).mul(cracked).toVar();
  let stand: Vec3 = plain;
  if (columnar) {
    // Joints across a column cut it into blocks. Each has its own shade, and only a line of shadow lies between them.
    const c = varying(attribute<'vec3'>('column', 'vec3')).toVar(), along = c.x.add(fine.b.sub(0.4).mul(0.07)).toVar(), gap = abs(fract(along).sub(0.5)).oneMinus().sub(0.5).toVar(), joint = smoothstep(0.035, 0.012, gap).mul(smoothstep(0.85, 0.6, wn.y)).mul(exp(length(positionView).mul(-0.012)));
    const shade = fract(sin(floor(along).mul(12.9898).add(c.y.mul(78.2))).mul(437.585)).mul(0.26).add(0.87);
    stand = plain.mul(shade).mul(c.y.mul(0.3).add(0.85)).mul(c.z).mul(joint.mul(0.62).oneMinus()).mul(smoothstep(0.16, 0.05, gap).mul(joint.oneMinus()).mul(0.16).add(1)) as unknown as Vec3;
  }
  // The half of the sky where the sun stands is brighter, which tells one face from the next in the shade.
  stand = stand.mul(dot(wn, NOW.sun).mul(0.24).add(0.96)) as unknown as Vec3;
  const up = world.y.add(big.a.sub(0.59).mul(1.3)).toVar(), wet = smoothstep(0.35, 0.95, up).oneMinus().toVar();
  const old = wide.mul(0.35).add(big.a.mul(0.3)).add(fine.a.mul(0.35)).toVar(), crust = smoothstep(0.66, 0.75, old).mul(smoothstep(1.7, 3, up)).mul(smoothstep(-0.2, 0.35, wn.y)).mul(0.32), rust = smoothstep(0.745, 0.8, old).mul(smoothstep(1.2, 2, up)).mul(0.45);
  const grown = mix(mix(stand, vec3(0.27, 0.275, 0.225), crust), vec3(0.36, 0.17, 0.045), rust);
  // A dark band of sea lichen above the water, and below it wet rock.
  const stone = grown.mul(smoothstep(0.7, 1.9, up).mul(0.35).add(0.65)).mul(wet.mul(0.5).oneMinus());
  // Snow fills what lies back and leaves what stands out, so its edge is ragged where a face turns down.
  const cover = own.snow.mul(smoothstep(0.56, 0.72, wn.y.add(high.sub(0.45).mul(-0.3)).add(big.a.sub(0.59).mul(0.5)))).mul(wet.oneMinus()).toVar();
  const relief = broken.mul(mix(1, 0.2, cover));
  const v = cameraViewMatrix.mul(vec4(relief, 0)).xyz.toVar();
  return {
    colorNode: mix(stone, mix(vec3(0.6, 0.71, 0.82), vec3(0.8, 0.85, 0.9), wide.add(0.15)), cover),
    roughnessNode: mix(mix(max(own.rough, 0.72).add(fine.a.mul(0.2)), 0.28, wet), 0.92, cover),
    normalNode: normalize(normalView.sub(v.sub(normalView.mul(dot(v, normalView))))),
    emissiveNode: null, positionNode: null,
  };
}

/** Basalt in columns, which needs the attribute `column`. */
export const basaltSurface = (own: Parameters<typeof rockSurface>[0]) => rockSurface(own, true);

/** Planes as a direction and how far they lie from the middle. */
type Plane = readonly [Vector3, number];
/** The body that all these planes leave, with worn edges. Its faces are flat and the light bends only in the edges, so few triangles look like broken stone. */
export function hewn(planes: readonly Plane[], worn: number): BufferGeometry {
  const at: number[] = [], normal: number[] = [], index: number[] = [], ends = new Map<string, { n: number; at: Vector3 }[]>(), edges = new Map<string, [number, number]>();
  const key = (p: Vector3) => `${Math.round(p.x * 1e3)},${Math.round(p.y * 1e3)},${Math.round(p.z * 1e3)}`;
  for (const [out, far] of planes) {
    // A great square on this plane, cut by all others.
    const u = new Vector3(Math.abs(out.y) > 0.9 ? 1 : 0, Math.abs(out.y) > 0.9 ? 0 : 1, 0).cross(out).normalize(), v = new Vector3().crossVectors(out, u);
    let ring = [[-9, -9], [9, -9], [9, 9], [-9, 9]].map(([a, b]) => out.clone().multiplyScalar(far).addScaledVector(u, a!).addScaledVector(v, b!));
    for (const [n, d] of planes) {
      if (n === out) continue; const next: Vector3[] = [];
      ring.forEach((p, k) => { const q = ring[(k + 1) % ring.length]!, a = p.dot(n) - d, b = q.dot(n) - d; if (a <= 0) next.push(p); if ((a < 0 && b > 0) || (a > 0 && b < 0)) next.push(p.clone().lerp(q, a / (a - b))); });
      ring = next; if (ring.length < 3) break;
    }
    ring = ring.filter((p, k) => key(p) !== key(ring[(k + 1) % ring.length]!)); if (ring.length < 3) continue;
    const mid = ring.reduce((m, p) => m.add(p), new Vector3()).divideScalar(ring.length), first = at.length / 3;
    ring.forEach((p, k) => {
      const long = p.distanceTo(mid), q = p.clone().lerp(mid, Math.min(0.45, worn / long)), n = out.clone().addScaledVector(q.clone().sub(mid), 0.22).normalize();
      at.push(q.x, q.y, q.z); normal.push(n.x, n.y, n.z); if (k > 1) index.push(first, first + k - 1, first + k);
      const name = key(p), list = ends.get(name); if (list) list.push({ n: first + k, at: q }); else ends.set(name, [{ n: first + k, at: q }]);
    });
    ring.forEach((p, k) => {
      const l = (k + 1) % ring.length, a = key(p), b = key(ring[l]!), other = edges.get(`${b}|${a}`);
      if (other) index.push(first + l, first + k, other[1], first + l, other[1], other[0]); else edges.set(`${a}|${b}`, [first + k, first + l]);
    });
  }
  // Where three faces meet a small one closes the corner.
  const p = (n: number) => new Vector3(at[n * 3], at[n * 3 + 1], at[n * 3 + 2]);
  for (const list of ends.values()) {
    if (list.length < 3) continue; const mid = list.reduce((m, e) => m.add(e.at), new Vector3()).divideScalar(list.length), out = mid.clone().normalize(), u = list[0]!.at.clone().sub(mid).projectOnPlane(out).normalize(), v = new Vector3().crossVectors(out, u);
    const round = list.map((e) => ({ n: e.n, a: Math.atan2(e.at.clone().sub(mid).dot(v), e.at.clone().sub(mid).dot(u)) })).sort((a, b) => a.a - b.a);
    for (let k = 2; k < round.length; k++) { const [a, b, c] = [round[0]!.n, round[k - 1]!.n, round[k]!.n], turned = p(b).sub(p(a)).cross(p(c).sub(p(a))).dot(out) < 0; index.push(a, turned ? c : b, turned ? b : c); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3)); g.setIndex(index); return g;
}

/** A stone of about one metre from its middle: three pairs of old joints, not quite square, and corners that broke off. */
export function boulder(seed: number, worn = 0.085): BufferGeometry {
  let k = 0; const some = () => chance(seed, k++, 77), planes: Plane[] = [], turn = some() * 6.3;
  for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) planes.push([new Vector3(x + (some() - 0.5) * 0.62, y + (some() - 0.5) * 0.5, z + (some() - 0.5) * 0.62).normalize(), 0.56 + some() * 0.24]);
  for (let n = 0; n < 7; n++) { const a = turn + n * 2.4, y = some() * 1.5 - 0.5, r = Math.sqrt(Math.max(0.05, 1 - y * y)); planes.push([new Vector3(Math.cos(a) * r, y, Math.sin(a) * r).normalize(), 0.72 + some() * 0.17]); }
  return hewn(planes, worn);
}

/** The lowest and the highest ground under a stone. The land is drawn in cells of more than a metre, so it looks a little further than the stone reaches. */
export function footing(ground: (x: number, z: number) => number, x: number, z: number, far: number) {
  let low = ground(x, z), high = low;
  for (let n = 0; n < 8; n++) { const a = n * 0.785, h = ground(x + Math.cos(a) * far, z + Math.sin(a) * far); if (h < low) low = h; if (h > high) high = h; }
  return { low, high };
}
/** How high the middle of a stone lies that is sunk into the ground by a third, or nothing where the ground is too steep to hold it. `tall` is half its height. */
export function seated(ground: (x: number, z: number) => number, x: number, z: number, size: number, tall: number): number | null {
  const { low, high } = footing(ground, x, z, size * 0.75 + 0.4); return high - low > size * 0.45 + 0.2 ? null : low + tall * 0.22;
}
/** A boulder that lies in the ground: without the part that is never seen, and with snow that the wind left behind it. */
export function bedded(seed: number): BufferGeometry {
  const g = boulder(seed), p = g.attributes.position!, all = Array.from(g.index!.array), index: number[] = [], at = Array.from(p.array), normal = Array.from(g.attributes.normal!.array), first = p.count, N = 6;
  for (let n = 0; n < all.length; n += 3) if (Math.max(p.getY(all[n]!), p.getY(all[n + 1]!), p.getY(all[n + 2]!)) > -0.36) index.push(all[n]!, all[n + 1]!, all[n + 2]!);
  for (let n = 0; n < N; n++) {
    const a = (n / N) * 6.2832, lee = Math.max(0, Math.cos(a)), c = Math.cos(a), s = Math.sin(a), rim = 0.7 + 0.1 * chance(seed, n, 5);
    at.push(c * 0.5, 0.08 + lee * 0.2, s * 0.5, c * rim, -0.5, s * rim); normal.push(c * 0.3, 0.95, s * 0.3, c * 0.45, 0.89, s * 0.45);
    const i = first + n * 2, j = first + ((n + 1) % N) * 2; index.push(i, j, i + 1, j, j + 1, i + 1);
  }
  const out = new BufferGeometry(); out.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); out.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3)); out.setIndex(index); return out;
}

/** Joins stones to one shape: each is turned, stretched and then moved. */
export function heap(stones: readonly { shape: BufferGeometry; at: Matrix4 }[]): BufferGeometry {
  return mergeGeometries(stones.map(({ shape, at }) => shape.clone().applyMatrix4(at)))!;
}

/** A low skerry that the ice has worn, for a lighthouse: flat on top, 1.7 metres above its foot, and broken down to the sides. `under` is how the ground lies around it, 0 in the middle; the stones follow it down. */
export function skerry(under: (x: number, z: number) => number): BufferGeometry {
  const shapes = [4, 9, 15].map((n) => boulder(n, 0.06)), stones: { shape: BufferGeometry; at: Matrix4 }[] = [], up = new Vector3(0, 1, 0);
  const lay = (n: number, x: number, y: number, z: number, turn: number, w: number, h: number, d: number) => stones.push({ shape: shapes[n % 3]!, at: new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(up, turn), new Vector3(w, h, d)) });
  const top = hewn([[new Vector3(0.03, 1, -0.02).normalize(), 0.8], [new Vector3(0, -1, 0), 0.9], ...Array.from({ length: 9 }, (_, n): Plane => { const a = n * 0.698 + chance(n, 3) * 0.4, y = 0.25 + chance(n, 4) * 0.45; return [new Vector3(Math.cos(a), y, Math.sin(a)).normalize(), 0.86 + chance(n, 5) * 0.12]; })], 0.05);
  stones.push({ shape: top, at: new Matrix4().makeScale(3.9, 2.15, 3.7) });
  for (let n = 0; n < 15; n++) { const a = n * 2.4, r = 3 + chance(n, 1) * 2, size = 1.1 + chance(n, 2) * 1.1; const x = Math.cos(a) * r * 1.06, z = Math.sin(a) * r * 0.95; lay(n, x, Math.min(0.75 - (r - 3) * 0.42, footing(under, x, z, size + 0.5).low + size * 0.1), z, a, size * 1.35, size * 0.62, size); }
  return heap(stones);
}

/** One basalt column: the corners of its cross-section, in turn, where it begins and ends, and how its top slopes along x and z, and how far it leans over in a metre. */
export interface Column { lx: number; lz: number; corners: readonly (readonly [number, number])[]; x: number; z: number; from: number; to: number; sx: number; sz: number }
/** Columns as they come from one flow that shrank while it cooled: they share their sides, with a gap you could put a hand in, and their edges are worn.
 * The attribute `column`: along it, in blocks between two joints; a number of its own; and how much of the sky it sees. */
export function columns(all: readonly Column[]): BufferGeometry {
  const at: number[] = [], normal: number[] = [], index: number[] = [], column: number[] = []; let one: Column, n = 0, block = 1;
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, sky: number) => { const l = Math.hypot(nx, ny, nz), up = y - one.from; column.push(up / block + chance(n, 3), chance(n, 4), sky); at.push(x + one.lx * up, y, z + one.lz * up); normal.push(nx / l, ny / l, nz / l); return at.length / 3 - 1; };
  all.forEach((c, m) => {
    one = c; n = m; block = 0.7 + 0.7 * chance(n, 5); const { corners, x, z, from, to, sx, sz } = c, N = corners.length, rows = [from, from + (to - from) * (0.35 + 0.3 * chance(n, 1)), to - 0.05], first = at.length / 3, WORN = 0.13;
    // Every side has two edges of its own, so the light bends only between two sides.
    rows.forEach((y, row) => corners.forEach((a, k) => {
      const b = corners[(k + 1) % N]!, nx = b[1] - a[1], nz = a[0] - b[0], l = Math.hypot(nx, nz), shift = row === 1 ? (chance(n, 2) - 0.5) * 0.05 : 0;
      for (const f of [WORN, 1 - WORN]) { const px = a[0] + (b[0] - a[0]) * f, pz = a[1] + (b[1] - a[1]) * f; put(x + px + shift, y + (row === 2 ? sx * px + sz * pz : 0), z + pz + shift, nx / l, row === 2 ? 0.25 : 0, nz / l, [0.42, 0.8, 1][row]!); }
    }));
    for (let row = 0; row < 2; row++) for (let k = 0; k < N * 2; k++) { const a = first + row * N * 2 + k, b = first + row * N * 2 + ((k + 1) % (N * 2)), c = a + N * 2, d = b + N * 2; index.push(a, c, b, b, c, d); }
    const rim = first + 2 * N * 2, cap = at.length / 3;
    for (let k = 0; k < N; k++) { const a = corners[k]!, px = a[0] * 0.88, pz = a[1] * 0.88; put(x + px, to + sx * px + sz * pz, z + pz, -sx + px * 0.25, 1, -sz + pz * 0.25, 1); }
    // Corner k lies between the last edge of the side before it and the first edge of its own side.
    for (let k = 0; k < N; k++) { const a = cap + k, b = cap + ((k + 1) % N); index.push(rim + k * 2, a, rim + k * 2 + 1, rim + k * 2 + 1, a, b, rim + ((k * 2 + N * 2 - 1) % (N * 2)), a, rim + k * 2); if (k > 1) index.push(cap, a, a - 1); }
  });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3)); g.setAttribute('column', new BufferAttribute(new Float32Array(column), 3)); g.setIndex(index); return g;
}
