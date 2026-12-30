import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Group, Material, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, TubeGeometry, Vector3, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { V3 } from '../sim/solid';
import { Batch } from './kit';
import { photo, type Look, type Photo } from './photos';
import type { Stage } from './stage';

/** What the open air does to a part: nothing, snow on top, snow and frost on the windward side, or it is a small light with its own glow. */
export type Cover = 0 | 1 | 2 | 3;
/** A paint or metal. All tones share one photographed material, so hundreds of parts in many colours cost one call. */
export class Tone extends Material {
  /** `more`: for a light, 0 burns steadily and up to 1 blinks at that moment of the beat; for the rest, dirty water that runs down it. `extra`: 1 makes a light an emergency light, that starts when the power dies. */
  constructor(readonly paint: number, readonly rough: number, readonly metal: number, readonly wear: number, readonly cover: Cover = 0, readonly more = 0, readonly extra = 0) { super(); }
  /** The same paint under other weather. */
  under(cover: Cover): Tone { return new Tone(this.paint, this.rough, this.metal, this.wear, cover, this.more, this.extra); }
  /** The same paint, more or less eaten by rust. */
  worn(wear: number): Tone { return new Tone(this.paint, this.rough, this.metal, wear, this.cover, this.more, this.extra); }
  /** A small light: `beat` from 0 (steady) to 1. */
  light(beat = 0): Tone { return new Tone(this.pure, 0.4, 0, 0, 3, beat); }
  emergency(): Tone { return new Tone(this.pure, 0.4, 0, 0, 3, 0, 1); }
  /** The paint's hue at full strength, as a small lamp has it. */
  private get pure(): number { const c = [this.paint >> 16, (this.paint >> 8) & 255, this.paint & 255], hi = Math.max(...c), lo = Math.min(...c); return c.reduce((n, v) => n * 256 + (hi - lo < 14 ? 235 : Math.round(16 + 224 * ((v - lo) / (hi - lo)) ** 1.6)), 0); }
}

type Shared = { value: number };
interface Running { power: Shared; time: Shared; wind: Shared }
const HEAD = 'varying vec3 vTone; varying vec4 vFeel; varying vec2 vMore;';
/** Colour, roughness, metal, wear, cover and dirt travel in the texture coordinates, which the photographs do not need. */
const UNPACK = `{ float a = uv.x, b = uv.y; vTone = pow(vec3(floor(a / 65536.), mod(floor(a / 256.), 256.), mod(a, 256.)) / 255., vec3(2.2)); vFeel = vec4(mod(b, 32.) / 31., mod(floor(b / 32.), 32.) / 31., mod(floor(b / 1024.), 32.) / 31., mod(floor(b / 32768.), 4.)); vMore = vec2(mod(floor(b / 131072.), 32.) / 31., floor(b / 4194304.) / 3.); }`;
/** Rust starts where the wear is high (edges, seams, dents) and grows ragged from there; everywhere else the paint only fades. */
const STEEL = `
  { float lum = clamp(dot(albedo, vec3(.3333)) * pMul.z, .45, 2.2); vec2 q2 = aN.y > .6 ? P.xz : aN.x > aN.z ? P.zy : P.xy;
    if (vFeel.w > 2.5) { float beat = vMore.x < .02 ? 1. : step(fract(uTime * .55 + vMore.x * 2.7), .14); glow = vTone * 6. * (vMore.y > .5 ? (1. - uPower) * (.55 + .45 * sin(uTime * 2.4)) : uPower * beat); albedo = vTone * .22; rough = .35; metal = 0.; }
    else {
    float n0 = texture2D(pNoise, q2 * .083 + .7).r, n1 = texture2D(pNoise, q2 * .37).r, n3 = texture2D(pNoise, q2 * 2.3).r, n4 = texture2D(pNoise, q2 * 7.1 + .2).r;
    float wear = vFeel.z, eaten = wear * .92 + (n1 - .5) * .5 + (n3 - .5) * .55 + (n4 - .5) * .42 + (1. - min(lum, 1.)) * .16, has = step(.02, wear), wide = fwidth(eaten);
    float rusty = smoothstep(.5 - wide * .5, .54 + wide * .5, eaten) * has, bare = smoothstep(.44 - wide, .5, eaten) * has;
    // Sun and drifting snow have taken colour out of the paint, unevenly.
    float grey = dot(vTone, vec3(.3333)); vec3 coat = mix(vTone, vec3(grey * 1.25 + .035), (.1 + .38 * smoothstep(.36, .64, n0 * .7 + n1 * .3)) * has); coat *= .92 + .26 * n1;
    // Dirty water that runs down from the edges.
    if (vMore.x > .01) { float s1 = texture2D(pNoise, vec2(q2.x * .83, q2.y * .021) + .37).r, s2 = texture2D(pNoise, vec2(q2.x * 3.1, q2.y * .07) + .11).r, s = s1 * .5 + s2 * .5, k = vMore.x;
      coat *= 1. - .38 * k * smoothstep(.42, .72, s); coat = mix(coat, coat * .55 + vec3(.075, .03, .012), k * smoothstep(.56, .74, s * .72 + n3 * .28)); }
    albedo = coat * mix(1., lum, .55);
    rough = clamp(vFeel.x + (arm.g - .5) * .3 + (n1 - .5) * .22 + (n4 - .5) * .1, .12, 1.); metal = vFeel.y; shade = mix(1., arm.r, .5);
    vec3 rust = texture2D(pRustC, q2 * .83).rgb * vec3(1.35, 1.05, .9) * (.6 + n1 * .9);
    albedo = mix(albedo, albedo * .5 + rust * .55, bare); albedo = mix(albedo, rust, rusty); rough = mix(rough, .92, rusty); metal *= 1. - bare;
    if (rusty > .01) { vec2 r = texture2D(pRustN, q2 * .83).xy * 2. - 1.; pLean = mix(pLean, leanOf(r, aN.y > .6 ? 1 : aN.x > aN.z ? 0 : 2) * 1.5, rusty); }
    vec3 up = normalize(vN1); float lies = 0.;
    if (vFeel.w > .5) {
      float soft = grain * .5 + texture2D(pNoise, W.xz * .31).r * .4 + n3 * .2; lies = smoothstep(.5, .9, up.y) * smoothstep(.3, .5, soft + .14 * up.y - max(0., wear - .45) * .25);
      if (vFeel.w > 1.5) lies = max(lies, .55 * smoothstep(.1, .95, dot(up, vec3(-.72, .2, -.66))) * smoothstep(.3, .85, n1 * .35 + n3 * .5 + min(W.y, 26.) * .012));
    }
    // Frost creeps up from the snow it stands in.
    float foot = vMore.y, g0 = W.y - uFloor.x, g1 = W.y - uFloor.y; foot = max(foot, step(-.2, g0) * smoothstep(.55, .0, g0)); foot = max(foot, step(-.2, g1) * smoothstep(.5, .0, g1) * step(uFloor.z, W.z));
    float frost = smoothstep(.12, .95, foot * .75 + (n1 - .5) * .7 + (n3 - .5) * .4 + .04) * step(.01, foot) * (1. - .5 * up.y); lies = max(lies, frost * .8);
    albedo = mix(albedo, vec3(.72, .775, .84), lies); rough = mix(rough, .93, lies); metal *= 1. - lies; pLean *= 1. - lies * .6; shade = mix(shade, 1., lies); }
  }`;
/** Thin snow on a floor that people walk on: soft at its edges, swept off here and there. `more` from -0.2 to 0.2. */
export const dusted = (more = 0) => `{ float s0 = texture2D(pNoise, W.xz * .057 + .4).r * .5 + texture2D(pNoise, W.xz * .31 + .3).r * .3 + texture2D(pNoise, W.xz * 1.9).r * .2, high = smoothstep(.2, .8, dot(albedo, vec3(.3333)) * 5.); float s1 = clamp(.42 + ${more.toFixed(2)} + (s0 - .5) * 2.1, 0., .93) * step(.6, N.y); s1 *= mix(1., .55 + .45 * smoothstep(.75, .3, high), 1. - smoothstep(.6, .9, s1)); albedo = mix(albedo, vec3(.69, .75, .82), s1); rough = mix(rough, .9, s1); metal *= 1. - s1; pLean *= 1. - s1 * .8; }`;
/** What lies flat on the snow. The whole part of u is the kind, the rest is across; v runs along in metres (0 to 1 for the round patches).
 *  0 meltwater, 1 oil and dirt, 2 the belts of a snow vehicle, 3 rust water, 4 boots, 5 a trodden path. Heights in metres give the prints their depth. */
const STAIN_HEAD = `
  float ell(vec2 p, vec2 c, vec2 r) { return 1. - smoothstep(.72, 1.05, length((p - c) / r)); }
  float boot(vec2 p) { p.x -= .012 * sin(p.y * 9.); float s = max(ell(p, vec2(0., .06), vec2(.056, .1)), ell(p, vec2(0., -.095), vec2(.044, .056))); s = max(s, .8 * ell(p, vec2(0., -.03), vec2(.034, .08))); return s * (1. - .22 * step(.45, fract(p.y * 34.))); }
  float hash1(float n) { return fract(sin(n * 91.7) * 4375.5); }
  float walk(float x, float v, float seed) { float c = floor(v / .39), s = 0.; for (float k = -1.; k <= 1.; k++) { float i = c + k, side = mod(i, 2.) < .5 ? -1. : 1., h = hash1(i + seed); vec2 p = vec2(x - side * .1 - (h - .5) * .05, v - (i + .5) * .39 - (hash1(i * 3. + seed) - .5) * .08); float t = side * -.14 + (h - .5) * .3; p = vec2(p.x * cos(t) - p.y * sin(t), p.x * sin(t) + p.y * cos(t)); s = max(s, boot(p)); } return s; }
  // Belts 0.62 m wide with a bar every 0.13 m, a groove for the guides, and crumbs pushed up at the sides.
  float belts(float x, float v) { float d = abs(abs(x) - .82), in_ = smoothstep(.335, .285, d), bar = abs(fract(v / .13 + .06 * sin(x * 9.)) - .5) * 2.;
    float crumbs = texture2D(pNoise, vec2(x, v) * 1.7).r; return in_ * (-.05 + .02 * smoothstep(.55, .85, bar) * smoothstep(.29, .24, d) + .016 * smoothstep(.06, .03, d)) + (.045 * smoothstep(.34, .52, crumbs) + .012) * exp(-pow((d - .37) / .055, 2.)); }
  float path(float x, float v) { float lane = sin(v * .31) * .12; float a = walk(x - lane, v, 1.), b = walk(-(x - .24 + lane), -v + .17, 7.), c = walk(x + .27 + lane * .5, v + .3, 13.), d = walk(-(x + .05), -v + .5, 23.); return max(max(a, b), max(c * .8, d * .6)); }
  float kindHigh(float kind, float x, float v) { return kind < 2.5 ? belts(x, v) : kind < 4.5 ? -.034 * walk(x, v, 3.) : -.03 * path(x, v) - .02 * smoothstep(.75, .3, abs(x)); }`;
const STAIN = `
  { float kind = floor(vUv0.x), u = fract(vUv0.x), v = vUv0.y; float n1 = texture2D(pNoise, W.xz * .11).r, n2 = texture2D(pNoise, W.xz * .47 + .3).r, n3 = texture2D(pNoise, W.xz * 1.9).r; float a;
    if (kind > 1.5 && kind < 2.5 || kind > 3.5) {
      vec2 ux = dFdx(vUv0), uy = dFdy(vUv0); vec3 wx = dFdx(W), wy = dFdy(W); float det = ux.x * uy.y - ux.y * uy.x; det = abs(det) < 1e-12 ? 1e-12 : det;
      vec3 across = (wx * uy.y - wy * ux.y) / det, along = (wy * ux.x - wx * uy.x) / det; float wide = max(length(across), .01), x = (u - .5) * wide, px = max(length(wx), length(wy)), e = max(.006, px * .7);
      // The wind has filled it in here and there.
      float kept = smoothstep(.3, .56, n1 * .62 + n2 * .38) * smoothstep(.1, .9, vN1.y), near = smoothstep(.09, .02, px);
      float h = kindHigh(kind, x, v), hx = kindHigh(kind, x + e, v), hv = kindHigh(kind, x, v + e);
      pLean = (texture2D(pNormal, W.xz * .8).xyy * 2. - 1.) * vec3(.18, 0., .18) - (across / wide * (hx - h) + normalize(along) * (hv - h)) / e * 1.25 * mix(.45, 1., near);
      float deep = clamp(-h * 24., 0., 1.); albedo = mix(vec3(.72, .775, .835), vec3(.74, .79, .84), n2) * (1. - .34 * deep); albedo = mix(albedo, albedo * vec3(.74, .72, .7), kind > 4.5 ? .75 * smoothstep(.3, .62, n2 * .5 + n3 * .5) : kind < 2.5 ? .35 * deep * smoothstep(.4, .7, n2) : .15 * deep);
      rough = .86 - .12 * deep; shade = 1.;
      a = kind < 2.5 ? smoothstep(.5, .36, abs(abs(x) - .82)) : kind < 4.5 ? smoothstep(.0, .4, deep) : smoothstep(.95, .4, abs(x) + (n3 - .5) * .5) * .92; a *= kept;
    }
    else { float r = length(vec2(u, v) * 2. - 1.), body = 1. - r + (n1 - .5) * .9 + (n2 - .5) * .55; a = smoothstep(.02, kind < .5 ? .5 : .4, body) * smoothstep(1., .8, r);
      if (kind < .5) { // Grey slush at the rim, dark clear water in the middle that trembles while the pumps run.
        float wet = smoothstep(.22, .62, body + (n3 - .5) * .22); albedo = mix(vec3(.47, .55, .61) * (.8 + n3 * .4), vec3(.1, .145, .17), wet); rough = mix(.62, .045, wet); a *= mix(.8, .93, wet); shade = 1.;
        vec2 t = vec2(uTime * .035, -uTime * .027) * uPower, w1 = texture2D(pNoise, W.xz * .9 + t).rg - texture2D(pNoise, W.xz * .9 + t + .013).rg, w2 = texture2D(pNoise, W.zx * 2.1 - t * 1.7).rg - texture2D(pNoise, W.zx * 2.1 - t * 1.7 + .013).rg;
        pLean = mix(pLean * .3, vec3(w1.x + w2.x * .6, 0., w1.x - w2.x) * .28 * (.25 + .75 * uPower), wet); }
      else if (kind < 2.) { float core = smoothstep(.38, .75, body + (n3 - .5) * .3); albedo = mix(vec3(.3, .26, .215), vec3(.04, .036, .034), core) * (.7 + n2 * .6); rough = mix(.88, .28, core); a *= mix(.34 + .3 * n3, .86, core); pLean *= .16; shade = 1.; }
      else { albedo = vec3(.36, .19, .09); rough = .9; a *= .26 * (.4 + n3); pLean *= .4; shade = 1.; } }
    metal = 0.; diffuseColor.a *= a; }`;

/** A photographed material whose shader also reads the texture coordinates. */
function mixed(stage: Stage, name: Photo, look: Look, run: Running, unpack: boolean, sway = false): MeshStandardMaterial {
  const m = photo(stage.models.photos[name], stage.noise, look), before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey(), rust = stage.models.photos.rust;
  // Where the snow lies that things stand in: the crater floor and the platform in the north; or the ship's deck.
  const floor = { value: stage.first ? new Vector3(2, 5, 75) : new Vector3(9, -99, 0) };
  m.customProgramCacheKey = () => `station ${unpack} ${sway} ${key}`;
  m.onBeforeCompile = (s, r) => {
    before(s, r); Object.assign(s.uniforms, { uPower: run.power, uTime: run.time, uWind: run.wind, uFloor: floor, pRustC: { value: rust.color }, pRustN: { value: rust.normal } });
    const vary = `${unpack ? HEAD : 'varying vec2 vUv0;'} varying vec3 vN1; `;
    if (!unpack) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n float fade = objectNormal.y; objectNormal = vec3(0., 1., 0.);');
    s.vertexShader = s.vertexShader.replace('varying vec3 vP,', `${vary} uniform float uTime, uWind; varying vec3 vP,`).replace('#include <begin_vertex>', `#include <begin_vertex>\n vN1 = ${unpack ? 'mat3(modelMatrix) * objectNormal' : 'vec3(0., fade, 0.)'}; ${unpack ? UNPACK : 'vUv0 = uv;'}
      ${sway ? 'transformed += vec3(sin(uTime * 1.35 + position.x * .21 + position.z * .17), .35 * sin(uTime * 2.1 + position.z * .3), cos(uTime * 1.05 + position.z * .19)) * vMore.x * .2 * uWind; vMore.x = 0.;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('varying vec3 vP,', `${vary}uniform float uPower, uTime; uniform vec3 uFloor; uniform sampler2D pRustC, pRustN; ${look.own && !s.fragmentShader.includes('uniform mat3 normalMatrix') ? 'uniform mat3 normalMatrix; ' : ''}varying vec3 vP,`);
    if (!unpack) s.fragmentShader = s.fragmentShader.replace('void main() {', `${STAIN_HEAD}\nvoid main() {`);
  };
  return m;
}

/** A box with worn, slightly rounded edges that catch the light; `wear` tells the paint that rust starts there. */
function worn([w, h, l]: V3, at: Vector3): BufferGeometry {
  const half = [w / 2, h / 2, l / 2] as const, least = Math.min(w, h, l), cut = Math.min(0.011, least * 0.16), step = Math.min(0.07, least * 0.4), p: number[] = [], nn: number[] = [], wear: number[] = [], index: number[] = [];
  const id: Record<string, number> = {}, signs = [-1, 1] as const;
  // Every face: an inner frame that is hardly worn and an outer one at the bevel.
  for (let a = 0; a < 3; a++) for (const s of signs) {
    const b = (a + 1) % 3, c = (a + 2) % 3, big = Math.min(half[b]!, half[c]!) * 2 > 0.12, rings = big ? 2 : 1, first = p.length / 3;
    for (let r = 0; r < rings; r++) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const q = [0, 0, 0], n = [0, 0, 0], inset = cut + (r ? step : 0); q[a] = s * half[a]!; q[b] = i * (half[b]! - inset); q[c] = j * (half[c]! - inset); n[a] = s;
      if (!r) { n[b] = i * 0.28; n[c] = j * 0.28; const corner = [0, 0, 0]; corner[a] = s; corner[b] = i; corner[c] = j; id[`${a}${corner.join()}`] = p.length / 3; const l2 = Math.hypot(...n as V3); n.forEach((v, k) => { n[k] = v / l2; }); }
      p.push(q[0]! + at.x, q[1]! + at.y, q[2]! + at.z); nn.push(...n); wear.push(r ? 0 : big ? 0.17 : 0.05);
    }
    const quad = (i: number, j: number, k: number, m: number) => { if (s > 0) index.push(i, j, k, i, k, m); else index.push(i, k, j, i, m, k); };
    if (big) { for (let k = 0; k < 4; k++) quad(first + k, first + (k + 1) % 4, first + 4 + (k + 1) % 4, first + 4 + k); quad(first + 4, first + 5, first + 6, first + 7); } else quad(first, first + 1, first + 2, first + 3);
  }
  const at3 = (n: number) => new Vector3(p[n * 3], p[n * 3 + 1], p[n * 3 + 2]).sub(at), tri = (i: number, j: number, k: number) => { const A = at3(i), n = at3(j).sub(A).cross(at3(k).sub(A)); if (n.dot(A) > 0) index.push(i, j, k); else index.push(i, k, j); };
  for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3; for (const s of signs) for (const t of signs) { const k = (u: number, face: number) => { const q = [0, 0, 0]; q[a] = u; q[b] = s; q[c] = t; return id[`${face}${q.join()}`]!; }; tri(k(-1, b), k(1, b), k(1, c)); tri(k(-1, b), k(1, c), k(-1, c)); } }
  for (const x of signs) for (const y of signs) for (const z of signs) { const q = `${x},${y},${z}`; tri(id[`0${q}`]!, id[`1${q}`]!, id[`2${q}`]!); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nn), 3)); g.setAttribute('wear', new BufferAttribute(new Float32Array(wear), 1)); g.setIndex(index); return g;
}

/** Collects parts. Tones become the shared steel; other materials pass as they are. `frame` moves everything that is added while it is set. */
export class Parts extends Batch {
  readonly frame = new Matrix4();
  constructor(private readonly steel: Material, chunk = 30) { super(chunk); }
  override put(material: Material, geometry: BufferGeometry, matrix?: Matrix4): this {
    const m = matrix ? matrix.clone().premultiply(this.frame) : this.frame;
    if (!(material instanceof Tone)) return super.put(material, geometry, m);
    let shape = geometry;
    // Plain boxes get bevels, unless they were turned after they were made.
    if (geometry instanceof BoxGeometry && geometry.index!.count === 36 && material.cover !== 3) {
      const { width: w, height: h, depth: l } = geometry.parameters; geometry.computeBoundingBox(); const s = geometry.boundingBox!.getSize(new Vector3());
      if (Math.abs(s.x - w) + Math.abs(s.y - h) + Math.abs(s.z - l) < 1e-4 && Math.min(w, h, l) > 0.018) shape = worn([w, h, l], geometry.boundingBox!.getCenter(new Vector3()));
    }
    const count = shape.attributes.position!.count, uv = new Float32Array(count * 2), { wear, more, shade, frost } = shape.attributes, five = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 31), dirt = material.cover !== 3;
    for (let n = 0; n < count; n++) {
      let paint = material.paint; if (shade) { const k = shade.getX(n), c = (v: number) => Math.min(255, Math.round((v & 255) * k)); paint = (c(paint >> 16) << 16) + (c(paint >> 8) << 8) + c(paint); }
      uv[n * 2] = paint; uv[n * 2 + 1] = five(material.rough) + 32 * five(material.metal) + 1024 * five(material.wear && material.wear + (wear ? wear.getX(n) : 0)) + 32768 * material.cover + 131072 * five(material.more + (more && dirt ? more.getX(n) : 0)) + 4194304 * Math.round(Math.min(1, material.extra + (frost && dirt ? frost.getX(n) : 0)) * 3);
    }
    if (shape === geometry) shape = geometry.clone(); shape.setAttribute('uv', new BufferAttribute(uv, 2));
    return super.put(this.steel, shape, m);
  }
  /** Pipes bend as one smooth skin, unlike the pieces that the plain batch uses. */
  override pipe(material: Material, points: V3[], radius: number, bend = radius * 2.5, sides = 14): this {
    const p = points.map((q) => new Vector3(...q)), path: Vector3[] = [p[0]!];
    for (let n = 1; n + 1 < p.length; n++) { const a = p[n]!.clone().sub(p[n - 1]!), b = p[n + 1]!.clone().sub(p[n]!), r = Math.min(bend, a.length() / 2, b.length() / 2), from = p[n]!.clone().addScaledVector(a.normalize(), -r), to = p[n]!.clone().addScaledVector(b.normalize(), r); if (a.dot(b) > 0.9999) continue; for (let k = 0; k <= 8; k++) { const t = k / 8; path.push(from.clone().multiplyScalar((1 - t) ** 2).addScaledVector(p[n]!, 2 * t * (1 - t)).addScaledVector(to, t * t)); } }
    path.push(p.at(-1)!); const line = path.filter((q, n) => !n || q.distanceTo(path[n - 1]!) > 1e-3), at: number[] = [], out: number[] = [], index: number[] = [], d = new Vector3(), side = new Vector3();
    line.forEach((q, n) => {
      d.copy(line[Math.min(n + 1, line.length - 1)]!).sub(q).normalize(); if (n) d.add(q.clone().sub(line[n - 1]!).normalize()); d.normalize(); if (!n) side.set(0, 1, 0).cross(d).lengthSq() < 0.01 ? side.set(1, 0, 0) : side.normalize(); side.addScaledVector(d, -side.dot(d)).normalize(); const up = d.clone().cross(side);
      for (let k = 0; k <= sides; k++) { const w = (k / sides) * Math.PI * 2, o = side.clone().multiplyScalar(Math.cos(w)).addScaledVector(up, Math.sin(w)); out.push(o.x, o.y, o.z); at.push(q.x + o.x * radius, q.y + o.y * radius, q.z + o.z * radius); if (n && k) { const i = n * (sides + 1) + k, j = i - sides - 1; index.push(j - 1, j, i - 1, j, i, i - 1); } }
    });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(out), 3)); g.setIndex(index); this.put(material, g);
    for (const [end, next] of [[p[0]!, p[1]!], [p.at(-1)!, p.at(-2)!]] as const) { const e = next.clone().sub(end).normalize().multiplyScalar(0.06); this.rod(material, end.toArray(), end.clone().add(e).toArray(), radius * 1.4, sides); }
    return this;
  }
  /** A cable that hangs free and swings in the wind, for the collection `hung`. */
  hang(material: Tone, from: V3, to: V3, radius = 0.03, sag = 0.4, sides = 7): this {
    const a = new Vector3(...from), b = new Vector3(...to), long = a.distanceTo(b), curve = new CatmullRomCurve3(Array.from({ length: 9 }, (_, n) => { const t = n / 8; return a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t)); }));
    const g = new TubeGeometry(curve, Math.max(10, Math.round(long / 0.6)), radius, sides), more = new Float32Array(g.attributes.uv!.count); for (let n = 0; n < more.length; n++) more[n] = Math.sin(g.attributes.uv!.getX(n) * Math.PI) * Math.min(1, long / 14);
    g.setAttribute('more', new BufferAttribute(more, 1)); return this.put(material, g);
  }
  /** Sets the frame for what follows. */
  at(x = 0, y = 0, z = 0, turn = 0): this { this.frame.makeRotationY(turn).setPosition(x, y, z); return this; }
}

/** The materials and collections that station and machines share. */
export class Kit {
  readonly power: Shared = { value: 1 }; readonly time: Shared = { value: 0 }; readonly wind: Shared = { value: 1 };
  /** Steel fixed to the world, steel that moves with its part, and cables that swing. */
  readonly steel: MeshStandardMaterial; readonly moving: MeshStandardMaterial;
  readonly signs: MeshStandardMaterial;
  readonly stain: MeshStandardMaterial;
  readonly snow: MeshStandardMaterial;
  /** Clear ice for icicles. */
  readonly clear: MeshStandardMaterial;
  readonly heat = new MeshStandardMaterial({ color: 0x140805, emissive: 0xff5a1c, emissiveMap: embers(), emissiveIntensity: 0.5, roughness: 0.9 });
  /** Everything that stands still: `solid` casts shadows, `fine` is too small for that, `flat` lies on other things. */
  readonly solid: Parts; readonly fine: Parts; readonly flat: Parts; readonly hung: Parts;
  /** Photographed props: every kind has its own picture, so they are not split by place. */
  readonly props: Parts;
  /** Snow that the wind has piled against things; drawn with the snow of the ground itself. */
  readonly drifts: BufferGeometry[] = [];
  constructor(readonly stage: Stage) {
    const look: Look = { size: 1.7, relief: 0.6, extra: STEEL };
    this.steel = mixed(stage, 'paint', look, this, true); this.moving = mixed(stage, 'paint', { ...look, own: true }, this, true);
    this.stain = mixed(stage, 'snow-crust', { size: 2.5, extra: STAIN }, this, false);
    Object.assign(this.stain, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.signs = new MeshStandardMaterial({ map: atlas(), transparent: true, depthWrite: false, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.snow = photo(stage.models.photos.snow, stage.noise, { size: 1.6, own: true, round: true, tint: 0xf2f7ff, relief: 1.2 }); const before = this.snow.onBeforeCompile.bind(this.snow);
    this.snow.onBeforeCompile = (s, r) => { before(s, r); if (!s.fragmentShader.includes('uniform mat3 normalMatrix')) s.fragmentShader = `uniform mat3 normalMatrix;\n${s.fragmentShader}`; };
    this.clear = new MeshStandardMaterial({ color: 0xc3dbe6, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.72, emissive: 0x9cc6d8, emissiveIntensity: 0.05 });
    this.solid = new Parts(this.steel); this.fine = new Parts(this.steel); this.flat = new Parts(this.steel, 60); this.props = new Parts(this.steel, 60); this.hung = new Parts(mixed(stage, 'paint', look, this, true, true), 60);
    stage.each(({ time }) => { const on = stage.hot.emissiveIntensity / 3; this.power.value = on; this.time.value = time; this.wind.value = 0.15 + 0.85 * on; this.heat.emissiveIntensity = on * (0.75 + Math.sin(time * 2.1) * 0.08 + Math.sin(time * 5.3) * 0.04); });
  }
  /** Draws what stands still. Called once, after every part of the scene has added its own. */
  flush(ground?: Material) {
    this.stage.scene.add(this.solid.build(), this.hung.build());
    for (const p of [this.fine, this.flat, this.props]) { const g = p.build(false); g.traverse((m) => { m.receiveShadow = true; }); this.stage.scene.add(g); }
    if (ground && this.drifts.length) { const m = new Mesh(mergeGeometries(this.drifts), ground); m.receiveShadow = true; this.stage.scene.add(m); }
  }
}
const kits = new WeakMap<Stage, Kit>();
export const kitOf = (stage: Stage): Kit => { let k = kits.get(stage); if (!k) kits.set(stage, k = new Kit(stage)); return k; };

/** A small thing that moves: its own batches in the steel that is fixed to itself. */
export function thing(kit: Kit, make: (p: Parts) => void, shadows = true): Group { const p = new Parts(kit.moving, 1000); make(p); return p.build(shadows); }

// ---- Paints -------------------------------------------------------------------------------------------------------
export const PAINT = {
  steel: new Tone(0x5e686f, 0.52, 0.5, 0.29), dark: new Tone(0x33393d, 0.6, 0.3, 0.27), black: new Tone(0x15181a, 0.75, 0.1, 0.05), zinc: new Tone(0x9aa3a8, 0.45, 0.75, 0.22), jacket: new Tone(0xb4bbbe, 0.34, 0.85, 0.12),
  yellow: new Tone(0xb98620, 0.55, 0.1, 0.3), orange: new Tone(0xa8481c, 0.55, 0.1, 0.27), red: new Tone(0x932b1b, 0.52, 0.1, 0.25), white: new Tone(0xb4babb, 0.55, 0.1, 0.3), blue: new Tone(0x2b4c63, 0.55, 0.1, 0.4), green: new Tone(0x51655a, 0.6, 0.1, 0.28),
  rubber: new Tone(0x1a1c1e, 0.88, 0, 0), wood: new Tone(0x7b6549, 0.9, 0, 0.05), canvas: new Tone(0x47584f, 0.92, 0, 0.02), brass: new Tone(0x8a6a2c, 0.4, 0.8, 0.1), rust: new Tone(0x5a3626, 0.85, 0.2, 0.9), glass: new Tone(0x0e1a20, 0.12, 0.4, 0),
};

// ---- Signs --------------------------------------------------------------------------------------------------------
/** Where each sign is on the shared picture: x, y, width, height of 1024 by 1280. */
const SIGNS = {
  station: [0, 0, 640, 128], drilling: [0, 128, 640, 60], irontide: [0, 190, 640, 150], hazard: [0, 344, 640, 56], code: [648, 0, 370, 74], data: [648, 78, 180, 220], mark: [836, 78, 184, 220],
  hot: [0, 408, 200, 252], volts: [208, 408, 200, 252], keepout: [416, 408, 260, 252], gauge: [684, 408, 160, 160], stripe: [684, 574, 160, 86], nine: [852, 304, 170, 200], arrow: [852, 510, 170, 80], louvre: [852, 596, 170, 170],
  west: [0, 668, 270, 90], gantry: [278, 668, 270, 90], north: [556, 668, 270, 90], screen: [0, 766, 150, 100], water: [160, 766, 340, 100], fuel: [508, 766, 340, 100], heart: [0, 874, 340, 100], unit: [348, 874, 340, 100], cabinet: [696, 874, 320, 100],
  // The same words in dark paint, for pale boxes.
  station2: [0, 980, 640, 128], drilling2: [0, 1110, 640, 60], code2: [648, 980, 370, 74], data2: [648, 1060, 180, 216], cargo: [836, 1060, 184, 184], slip: [0, 1176, 310, 100], load: [318, 1176, 310, 100],
} as const;
export type Sign = keyof typeof SIGNS;
/** Puts a sign on a face. `out` is the way it looks; `size` the width in metres. */
export function sign(kit: Kit, parts: Parts, name: Sign, at: V3, out: V3, width: number, height?: number, lean = 0): Parts {
  const [, , w, h] = SIGNS[name], g = new PlaneGeometry(width, height ?? (width * h) / w); place(g, name);
  const f = new Vector3(...out).normalize(), m = Math.abs(f.y) > 0.9 ? new Matrix4().makeRotationX(-Math.PI / 2 * Math.sign(f.y)).premultiply(new Matrix4().makeRotationY(lean)) : new Matrix4().lookAt(f, new Vector3(), new Vector3(0, 1, 0));
  return parts.put(kit.signs, g, m.setPosition(...at));
}
/** Moves a geometry's 0 to 1 coordinates onto one sign. */
export function place(g: BufferGeometry, name: Sign) {
  const [x, y, w, h] = SIGNS[name], uv = g.attributes.uv!;
  for (let n = 0; n < uv.count; n++) uv.setXY(n, (x + 2 + uv.getX(n) * (w - 4)) / 1024, 1 - (y + 2 + (1 - uv.getY(n)) * (h - 4)) / 1280);
}

/** Heat seen through a grating: dull, with a few hotter places. */
function embers(): Texture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 32; const x = c.getContext('2d')!; x.fillStyle = '#160a06'; x.fillRect(0, 0, 256, 32); x.globalCompositeOperation = 'lighter';
  for (let n = 0; n < 26; n++) { const a = (n * 97.3) % 256, b = 16 + Math.sin(n * 3.7) * 9, r = 9 + (n % 5) * 6, g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(190,120,80,${0.2 + (n % 4) * 0.12})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 32); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

let picture: Texture | undefined;
function atlas(): Texture {
  if (picture) return picture;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1280; const x = c.getContext('2d')!;
  const cell = (name: Sign, draw: (w: number, h: number) => void) => { const [l, t, w, h] = SIGNS[name]; x.save(); x.beginPath(); x.rect(l, t, w, h); x.clip(); x.translate(l, t); draw(w, h); x.restore(); };
  const words = (s: string, at: number, base: number, px: number, color: string, weight = 700, space = 0, align: CanvasTextAlign = 'left', room = 9999) => { x.font = `${weight} ${px}px "Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif`; x.letterSpacing = `${space}px`; x.textAlign = align; x.fillStyle = color; x.fillText(s, at, base, room); };
  const pale = 'rgba(226,228,222,.94)', ink = '#15181a';
  for (const [name, ink] of [['station', pale], ['station2', '#1f3a4c']] as const) cell(name, () => words('STATION 9', 6, 108, 122, ink, 800, 6, 'left', 624));
  for (const [name, ink] of [['drilling', pale], ['drilling2', '#1f3a4c']] as const) cell(name, () => words('HOT WATER DRILLING', 8, 46, 48, ink, 600, 4, 'left', 620));
  cell('irontide', () => { x.fillStyle = pale; x.beginPath(); x.arc(74, 76, 62, 0, 7); x.fill(); x.globalCompositeOperation = 'destination-out'; x.lineWidth = 13; for (const k of [0, 1, 2]) { x.beginPath(); for (let n = 0; n <= 24; n++) x.lineTo(6 + n * 6, 62 + k * 26 + Math.sin(n * 0.52 + k) * 9); x.stroke(); } x.fillRect(66, 18, 16, 36); x.globalCompositeOperation = 'source-over'; words('IRON TIDE', 158, 92, 96, pale, 800, 4, 'left', 474); words('ARCTIC SHIPPING LINES', 162, 130, 32, pale, 600, 5, 'left', 470); });
  cell('hazard', (w, h) => { x.fillStyle = '#b98f2b'; x.fillRect(0, 0, w, h); x.fillStyle = '#1b1c1c'; for (let n = -1; n < 12; n++) { x.beginPath(); x.moveTo(n * 64, h); x.lineTo(n * 64 + 32, h); x.lineTo(n * 64 + 32 + h, 0); x.lineTo(n * 64 + h, 0); x.fill(); } });
  for (const [name, pale] of [['code', 'rgba(226,228,222,.94)'], ['code2', '#24292c']] as const) cell(name, () => { words('ITDU 904 221', 4, 48, 48, pale, 700, 2, 'left', 300); x.strokeStyle = pale; x.lineWidth = 3; x.strokeRect(316, 12, 38, 42); words('7', 323, 48, 44, pale); words('22G1', 6, 72, 20, pale, 600, 2); });
  for (const [name, pale] of [['data', 'rgba(226,228,222,.94)'], ['data2', '#24292c']] as const) cell(name, () => { for (const [n, s] of ['MAX GROSS', '30 480 KG', '67 200 LB', 'TARE', '2 230 KG', '4 920 LB', 'CU CAP', '33.2 CU M'].entries()) words(s, 4, 26 + n * 26, n % 3 ? 19 : 22, pale, 600, 1); });
  cell('mark', (w) => { x.fillStyle = '#d6d2c6'; x.fillRect(6, 6, w - 12, 100); words('APPROVED FOR', 16, 34, 17, ink, 700, 0, 'left', 152); words('TRANSPORT UNDER', 16, 56, 17, ink, 700, 0, 'left', 152); words('CUSTOMS SEAL', 16, 78, 17, ink, 700, 0, 'left', 152); x.fillStyle = '#b0862a'; x.beginPath(); x.moveTo(w / 2, 116); x.lineTo(w - 20, 212); x.lineTo(20, 212); x.fill(); words('!', w / 2, 204, 76, ink, 800, 0, 'center'); });
  const warn = (name: Sign, mark: () => void, a: string, b: string) => cell(name, (w, h) => { x.fillStyle = '#c4c3ba'; x.fillRect(0, 0, w, h); x.fillStyle = ink; x.fillRect(6, 6, w - 12, h - 12); x.fillStyle = '#c4c3ba'; x.fillRect(10, 160, w - 20, h - 170); x.fillStyle = '#c0962c'; x.beginPath(); x.moveTo(w / 2, 14); x.lineTo(w - 24, 152); x.lineTo(24, 152); x.fill(); mark(); words(a, w / 2, 196, 28, ink, 800, 0, 'center', w - 24); words(b, w / 2, 228, 22, ink, 700, 0, 'center', w - 24); });
  warn('hot', () => { x.strokeStyle = ink; x.lineWidth = 8; for (const k of [-24, 0, 24]) { x.beginPath(); x.moveTo(100 + k, 138); x.bezierCurveTo(86 + k, 118, 114 + k, 104, 100 + k, 82); x.stroke(); } }, 'HOT WATER', '92 °C  120 BAR');
  warn('volts', () => { x.fillStyle = ink; x.beginPath(); for (const [a, b] of [[108, 54], [80, 104], [98, 104], [88, 142], [122, 90], [104, 90], [116, 54]] as const) x.lineTo(a, b); x.fill(); }, 'DANGER', '690 VOLTS');
  cell('keepout', (w, h) => { x.fillStyle = '#b9b9b1'; x.fillRect(0, 0, w, h); x.fillStyle = '#8c2417'; x.fillRect(8, 8, w - 16, 84); words('DANGER', w / 2, 72, 62, '#d9d7cd', 800, 2, 'center', w - 34); for (const [n, s] of ['DRILL FLOOR', 'ROTATING PARTS', 'KEEP CLEAR'].entries()) words(s, w / 2, 134 + n * 42, 32, ink, 700, 0, 'center', w - 20); });
  cell('gauge', (w) => { const r = w / 2; x.fillStyle = '#25292b'; x.beginPath(); x.arc(r, r, r - 2, 0, 7); x.fill(); x.fillStyle = '#d2d1c5'; x.beginPath(); x.arc(r, r, r - 12, 0, 7); x.fill(); x.lineWidth = 5; for (let n = 0; n <= 10; n++) { const a = 2.36 + n * 0.471; x.strokeStyle = n > 7 ? '#a02a18' : ink; x.beginPath(); x.moveTo(r + Math.cos(a) * 60, r + Math.sin(a) * 60); x.lineTo(r + Math.cos(a) * 46, r + Math.sin(a) * 46); x.stroke(); } words('BAR', r, r + 42, 20, ink, 700, 0, 'center'); });
  cell('stripe', (w, h) => { x.fillStyle = '#a34719'; x.fillRect(0, 0, w, h); });
  cell('nine', (w) => words('9', w / 2, 186, 230, pale, 800, 0, 'center'));
  cell('arrow', (w, h) => { x.fillStyle = '#a34719'; x.beginPath(); for (const [a, b] of [[6, 26], [104, 26], [104, 6], [w - 6, h / 2], [104, h - 6], [104, h - 26], [6, h - 26]] as const) x.lineTo(a, b); x.fill(); });
  cell('louvre', (w, h) => { x.fillStyle = '#101314'; x.fillRect(0, 0, w, h); for (let y = 4; y < h; y += 17) { const g = x.createLinearGradient(0, y, 0, y + 13); g.addColorStop(0, '#70787b'); g.addColorStop(1, '#23282a'); x.fillStyle = g; x.fillRect(5, y, w - 10, 11); } });
  const tag = (name: Sign, a: string, b: string, back = '#a34719', fore = '#e0ddd2') => cell(name, (w, h) => { x.fillStyle = back; x.fillRect(0, 0, w, h); x.strokeStyle = fore; x.lineWidth = 3; x.strokeRect(7, 7, w - 14, h - 14); words(a, w / 2, h * 0.53, h * 0.42, fore, 800, 1, 'center', w - 30); words(b, w / 2, h * 0.83, h * 0.23, fore, 600, 2, 'center', w - 30); });
  tag('west', 'VALVE 1', 'WEST MAIN'); tag('gantry', 'VALVE 2', 'GANTRY MAIN'); tag('north', 'VALVE 3', 'NORTH MAIN');
  tag('water', 'HOT WATER', '92 °C  TO DRILL'); tag('fuel', 'DIESEL', 'ARCTIC GRADE  NO SMOKING', '#23292c'); tag('heart', 'PUMP STATION NINE', 'HOT WATER DRILLING', '#22394a'); tag('unit', 'BOILER UNIT 2', '1.6 MW  STATION 9', '#23292c'); tag('cabinet', 'MAIN BREAKER', 'IRON TIDE', '#23292c');
  cell('screen', (w, h) => { x.fillStyle = '#04100d'; x.fillRect(0, 0, w, h); x.strokeStyle = '#4fae92'; x.lineWidth = 3; x.beginPath(); for (let n = 0; n < 16; n++) x.lineTo(8 + n * 9, 60 + Math.sin(n * 1.7) * 18); x.stroke(); words('1180 m', 10, 26, 20, '#7fcdb4'); });
  cell('cargo', (w, h) => { x.fillStyle = '#b9b9b1'; x.fillRect(0, 0, w, h); x.fillStyle = '#8c2417'; x.fillRect(6, 6, w - 12, 62); words('LIVE CARGO', w / 2, 49, 34, '#d9d7cd', 800, 0, 'center', w - 24); for (const [n, s] of ['DO NOT FEED', 'KEEP LOCKED', 'IRON TIDE'].entries()) words(s, w / 2, 100 + n * 33, 24, ink, 700, 0, 'center', w - 24); });
  tag('slip', 'ICE ON DECK', 'HOLD THE RAIL', '#c0962c', '#15181a'); tag('load', 'MAX 500 KG', 'PER PANEL  STATION 9', '#c4c3ba', '#15181a');
  // Weather takes small bits out of all paint.
  let seed = 5; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.globalCompositeOperation = 'destination-out';
  for (let n = 0; n < 5200; n++) { x.fillStyle = `rgba(0,0,0,${0.15 + random() * 0.6})`; const s = 0.6 + random() * random() * 5; x.fillRect(random() * 1024, random() * 1280, s, s * (0.5 + random() * 2)); }
  for (let n = 0; n < 130; n++) { x.strokeStyle = `rgba(0,0,0,${0.2 + random() * 0.4})`; x.lineWidth = 0.6 + random() * 1.4; const a = random() * 1024, b = random() * 1280; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (random() - 0.5) * 90, b + (random() - 0.5) * 60); x.stroke(); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return (picture = t);
}
