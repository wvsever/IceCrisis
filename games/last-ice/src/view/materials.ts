import { Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, Vector3, Vector4, type Texture } from 'three';
import { referenceAttribute } from 'three/tsl';
import { LAMPS, normalWorldOf, SHARE } from './light-shade';
import { COOKED, SNOW_HIGH, SNOW_TILE } from './nature-cook';
import { MIRROR } from './nature-mirror';
import { reliefs } from './nature-relief';
import { WAVES } from './nature-waves';
import type { Maps, Photo } from './photos';
import { own as mine, Solid, type Skin } from './solid';
import { abs, attribute, Break, cameraPosition, cameraViewMatrix, clamp, dFdx, dFdy, dot, exp, float, floor, Fn, fract, frontFacing, fwidth, If, int, ivec2, length, Loop, max, min, mix, mod, normalGeometry, normalize, normalView, positionGeometry, positionWorld, pow, property, reflect, refract, select, sign, sin, smoothstep, step, uniform, varying, vec2, vec3, vec4, type N } from './tsl';

/** A seamless picture of noise: R soft clouds, G cracks, B grain. Everything icy is coloured and roughened from it. */
export function noiseTexture(size = 256): Texture {
  const hash = (x: number, y: number, s: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const value = (x: number, y: number, period: number, s: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const at = (a: number, b: number) => hash(((a % period) + period) % period, ((b % period) + period) % period, s);
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
  const cells = 7, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    let cloud = 0, weight = 0;
    for (let o = 0, p = 4, a = 1; o < 5; o++, p *= 2, a *= 0.55) { cloud += a * value(u * p, v * p, p, o); weight += a; }
    const wu = u * cells + (value(u * 8, v * 8, 8, 9) - 0.5) * 0.7, wv = v * cells + (value(u * 8, v * 8, 8, 11) - 0.5) * 0.7;
    let near = 9, next = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = Math.floor(wu) + i, cy = Math.floor(wv) + j, mx = ((cx % cells) + cells) % cells, my = ((cy % cells) + cells) % cells;
      const d = Math.hypot(cx + hash(mx, my, 21) - wu, cy + hash(mx, my, 22) - wv);
      if (d < near) { next = near; near = d; } else if (d < next) next = d;
    }
    const n = (y * size + x) * 4;
    data[n] = (cloud / weight) * 255;
    data[n + 1] = Math.max(0, 1 - (next - near) * 9) * 255;
    data[n + 2] = hash(x, y, 5) * 255;
    data[n + 3] = 255;
  }
  const t = new DataTexture(data, size, size, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** How the noise slopes: RG for a rolling surface with fine cracks. Reading slopes keeps the relief smooth from close by. */
export function slopeTexture(noise: Texture): Texture {
  const { data, width: size } = noise.image as { data: Uint8Array; width: number }, out = new Uint8Array(size * size * 4);
  const height = (x: number, y: number) => { const n = (((y + size) % size) * size + ((x + size) % size)) * 4; return data[n]! / 255 + (data[n + 1]! / 255) * 0.05; };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = (y * size + x) * 4, k = size / 16;
    out[n] = 128 + Math.max(-1, Math.min(1, (height(x + 1, y) - height(x - 1, y)) * k)) * 127;
    out[n + 1] = 128 + Math.max(-1, Math.min(1, (height(x, y + 1) - height(x, y - 1)) * k)) * 127;
    out[n + 3] = 255;
  }
  const t = noise.clone(); t.image = { data: out, width: size, height: size };
  // Both share one image, and the look counts on the slopes taking the place of the noise as well.
  t.needsUpdate = noise.needsUpdate = true;
  return t;
}
const slopes = new WeakMap<Texture, Texture>();
const slopeOf = (noise: Texture) => { let t = slopes.get(noise); if (!t) slopes.set(noise, t = slopeTexture(noise)); return t; };

/** Where the light comes from, shared by all ice, snow and water. */
export const SUNWARD = SHARE.toSun;
/** 1 with low graphics: ice and snow leave out their finest shapes. */
export const LITE = SHARE.lite;
/** The time, for everything that water moves or lights. */
export const TIDE = uniform(0);
/** How far a lamp shines, in metres. */
const REACH = 17;

/** A surface that also changes the light that has fallen on it, before the hollows of the whole picture darken it. */
abstract class Relit extends Solid {
  protected abstract relight(light: Record<string, N>): void;
  override setupLightingModel(): N {
    const model = super.setupLightingModel(), plain = model.indirectSpecular;
    model.indirectSpecular = (builder: N) => { plain.call(model, builder); this.relight(builder.context.reflectedLight); }; return model;
  }
}
const number = (name: string): N => property('float', name), three = (name: string): N => property('vec3', name);
/** A normal that leans by a slope, both in the world. */
const leaning = (n: N, g: N): N => normalize(n.add(g).sub(dot(g, n).mul(n)));
/** A slope in the world as it lies in the picture, in which y counts down. */
const across = (g: N): N => cameraViewMatrix.mul(vec4(g, 0)).xy.mul(vec2(1, -1));
const turn = (v: N, r: N): N => vec2(v.x.mul(r.x).sub(v.y.mul(r.y)), v.x.mul(r.y).add(v.y.mul(r.x))), back = (v: N, r: N): N => vec2(v.x.mul(r.x).add(v.y.mul(r.y)), v.y.mul(r.x).sub(v.x.mul(r.y)));
/** Slopes for `grad` of a picture that the graphics card has drawn: WebGL keeps those upside down. */
const upright = Fn((builder: N) => vec2(1, builder.isFlipY() ? -1 : 1));

export interface IceLook {
  /** 0 to 1: snow on what faces up. */
  snow?: number;
  /** Colour of dense and of bubbly ice. */
  deep?: number; light?: number;
  /** Light from inside. */
  glow?: number;
  /** 0 to 1: melted smooth and wet, as in the caves. */
  wet?: number;
  /** The frozen sea: bare patches, cracks and refrozen leads. */
  sea?: boolean;
  /** Things that move or are drawn many times keep the ice fixed to themselves. */
  own?: boolean;
  /** Size of the shapes; smaller for small things. */
  size?: number;
  /** Dirt in the layers. */
  dust?: number;
  /** 0 to 1: how far one looks into it. */
  clear?: number;
}

/** What ice has found out about itself when its light is worked out. */
const ICE = { tone: three('iceTone'), lean: three('iceLean'), snow: number('iceSnow'), open: number('iceOpen'), thin: number('iceThin'), shade: number('iceShade'), polish: number('icePolish'), spark: number('iceSpark'), cave: number('iceCave') };
/** What `surface` has written down for each corner; other shapes have nothing. */
const airOf = Fn((builder: N) => (builder.geometry.hasAttribute('air') ? varying(attribute('air', 'vec3')) : vec3(0)));
/** Where many copies of one thing stand, so that they do not all look the same. */
const apart = Fn((builder: N) => { if (!builder.object.isInstancedMesh) return vec3(0); return varying((referenceAttribute as N)('instanceMatrix', 'mat4').mul(vec4(0, 0, 0, 1)).xyz.mul(3.7)); });

function iceSkin(fixed: boolean, sea: boolean): Skin {
  return (s) => {
    const noise = (p: N) => mine('noise', 'texture').sample(p), cups = mine('cups', 'texture'), drift = mine('drift', 'texture'), grain = mine('grain', 'texture'), look = mine('look', 'vec4'), size = mine('size', 'float'), uDeep = mine('deep', 'color'), uLight = mine('light', 'color'), lite = LITE;
    const P = (fixed ? varying(positionGeometry).add(apart()) : s.W).toVar(), N = normalize(fixed ? varying(normalGeometry) : s.N).toVar(), Px = dFdx(P).toVar(), Py = dFdy(P).toVar(), air = airOf().toVar(), eye = cameraPosition.sub(s.W).toVar(), far = length(eye).toVar(), V = eye.div(far).toVar(), flip = upright().toVar();
    const side = max(pow(abs(N), vec3(5)).sub(0.03), 0).toVar(); side.divAssign(side.x.add(side.y).add(side.z));
    /** Reads a picture along the axes that the surface faces. `r`: cosine and sine of its turn. `g`: the way it leans. */
    const read = (t: N, at: N, x: N, y: N, r: N) => {
      const p = at.toVar(), dx = x.toVar(), dy = y.toVar(), c = vec4(0).toVar(), g = vec3(0).toVar(), drawn = t === COOKED.cliff || t === COOKED.inside, slope = (d: N) => (drawn ? turn(d, r).mul(flip) : turn(d, r));
      const one = (share: N, part: (v: N) => N, up: (l: N) => N) => If(share.greaterThan(0), () => { const k = t.sample(turn(part(p), r)).grad(slope(part(dx)), slope(part(dy))).toVar(), l = back(k.xy.mul(2).sub(1.004), r).toVar(); c.addAssign(k.mul(share)); g.addAssign(up(l).mul(share)); });
      one(side.x, (v) => v.zy, (l) => vec3(0, l.y, l.x)); one(side.y, (v) => v.xz, (l) => vec3(l.x, 0, l.y)); one(side.z, (v) => v.xy, (l) => vec3(l.x, l.y, 0)); return { c, g };
    };
    const flat = P.xz.add(P.y.mul(vec2(0.37, 0.61))).toVar(), flat2 = P.zx.add(P.y.mul(vec2(0.71, -0.43))).toVar(), wide = noise(flat.mul(0.0173)).toVar(), mid = noise(flat2.mul(0.083)).toVar();
    const cave = clamp(air.y, 0, 1).toVar(), drowned = clamp(air.y.sub(1), 0, 1).toVar(), wet = max(cave, look.z).toVar(), dry = wet.oneMinus().toVar(), near = exp(far.mul(-0.035)).toVar();
    const open = clamp(air.x, 0, 1).mul(0.78).oneMinus().toVar(), thin = clamp(air.x.mul(-1.6), 0, 1).toVar(), fine = smoothstep(40, 60, far).oneMinus().mul(lite.oneMinus()).toVar(); // Far away nobody sees the smaller shapes.
    // Shapes in two sizes, bent by slow noise so that the eye finds no repeat.
    const slow = noise(flat.mul(0.0173)).level(4.5).rb.sub(0.5).toVar(), slow2 = noise(flat2.mul(0.041)).level(4.5).rr.sub(0.5).toVar();
    const q = P.add(vec3(slow.x.mul(5).add(slow2.x), slow2.x.mul(1.5), slow2.x.sub(slow.x.mul(5)))).mul(size).toVar(), qx = dFdx(q).toVar(), qy = dFdy(q).toVar(), G = vec3(0).toVar(), high = float(0).toVar(), crack = float(0).toVar();
    /** One picture in two sizes; the smaller only from nearby. */
    const both = (t: N, k1: number, r1: N, k2: number, r2: N) => {
      const { c: one, g: g1 } = read(t, q.mul(k1), qx.mul(k1), qy.mul(k1), r1), two = one.toVar(), g2 = vec3(0).toVar();
      If(fine.greaterThan(0), () => { const b = read(t, q.mul(k2), qx.mul(k2), qy.mul(k2), r2); two.assign(mix(one, b.c, fine)); g2.assign(b.g.mul(fine)); }); return { one, two, g1, g2 };
    };
    If(wet.lessThan(0.99), () => { const { one, two, g1, g2 } = both(COOKED.cliff, 0.092, vec2(0.985, 0.174), 0.337, vec2(0.62, 0.785)); G.addAssign(g1.mul(0.85).add(g2.mul(0.42)).mul(dry)); high.addAssign(one.b.mul(0.65).add(two.b.mul(0.35)).mul(dry)); crack.addAssign(min(one.a, two.a.mul(0.5).add(0.5)).oneMinus().mul(dry)); });
    If(wet.greaterThan(0.01), () => { const { one, two, g1, g2 } = both(cups, 0.118, vec2(0.94, 0.342), 0.41, vec2(0.5, 0.866)); G.addAssign(g1.mul(0.7).add(g2.mul(0.22)).mul(wet)); high.addAssign(one.b.mul(0.7).add(two.b.mul(0.3)).mul(wet)); crack.addAssign(one.a.mul(0.5).mul(wet)); });
    const up = N.y.add(G.y.mul(0.45).mul(wet.mul(0.6).oneMinus())), loose = mid.r.sub(0.5).toVar();
    const snowy = smoothstep(0.03, 0.97, look.x.mul(smoothstep(0.5, 0.74, up.add(loose.mul(0.5))).add(smoothstep(0.25, 0.6, air.z.add(loose.mul(0.7)).add(wide.r.sub(0.5).mul(1.5).mul(step(0.01, air.z))).add(G.y.mul(0.2)))))).mul(drowned.oneMinus()).toVar();
    const wind = vec2(0.86, 0.51), pack = vec4(0, 0, 0.5, 1).toVar(), rut = vec3(0).toVar(), shade = float(1).toVar(), polish = float(0).toVar(), level = smoothstep(0.62, 0.88, N.y).toVar(), K = SNOW_HIGH / SNOW_TILE;
    const st = turn(P.xz, wind).div(SNOW_TILE).toVar(), sx = turn(Px.xz, wind).div(SNOW_TILE).mul(flip).toVar(), sy = turn(Py.xz, wind).div(SNOW_TILE).mul(flip).toVar(), snowAt = (p: N) => COOKED.snow.sample(p).grad(sx, sy);
    const bend = sea ? vec2(slow2.x, noise(P.xz.mul(0.05)).level(3).r.sub(0.5)).mul(6).add(vec2(mid.r, wide.r).sub(0.5).mul(0.7)).add(P.xz).toVar() : null, bx = sea ? dFdx(bend).toVar() : null, by = sea ? dFdy(bend).toVar() : null;
    If(snowy.greaterThan(0.02).and(level.greaterThan(0)), () => {
      // The shape of packed snow: the eye looks over its ridges, and they throw shadows.
      const at = st.toVar(), deep = smoothstep(9, 17, far).oneMinus().mul(lite.oneMinus()).mul(level).toVar();
      If(deep.greaterThan(0), () => {
        const way = turn(V.xz, wind).div(max(V.y, 0.16)).mul(K).mul(deep).toVar(), before = float(1.1).toVar(), was = float(0).toVar();
        Loop(12, ({ i }: N) => {
          const h = float(i).mul(-0.1).add(1.1).toVar(), t = st.add(way.mul(h.sub(0.5))).toVar(), high = snowAt(t).b.toVar();
          If(high.greaterThanEqual(h), () => { const a = high.sub(h).toVar(), b = before.sub(was); at.assign(st.add(way.mul(mix(h, before, a.div(max(a.add(b), 1e-4))).sub(0.5)))); Break(); });
          before.assign(h); was.assign(high); at.assign(t);
        });
      });
      pack.assign(snowAt(at)); const r = back(pack.rg, wind).toVar(); rut.assign(vec3(r.x, 0, r.y).mul(level));
      const sun = turn(SUNWARD.xz, wind).div(max(SUNWARD.y, 0.2)).mul(K).toVar(), casts = float(0).toVar();
      If(far.lessThan(45).and(lite.lessThan(0.5)), () => { for (let n = 1; n < 9; n++) { const t = n * n * 0.012; casts.assign(max(casts, snowAt(at.add(sun.mul(t))).b.sub(pack.b).sub(t).div(0.05 + t * 0.35))); } });
      shade.assign(clamp(casts, 0, 1).mul(level).mul(smoothstep(25, 45, far).oneMinus()).mul(cave.mul(-0.5).add(1)).oneMinus());
      // Where meltwater has run or feet and wind have polished it, clear ice looks through.
      const melt = smoothstep(0.25, 0.8, cave).mul(drowned.oneMinus()).mul(smoothstep(0, 0.12, air.z).oneMinus()).toVar(), hollow = pack.b.negate().add(0.42).toVar();
      If(melt.greaterThan(0), () => {
        const sheet = noise(P.xz.mul(0.031).add(0.13)).level(2).r.mul(0.8).add(mid.r.mul(0.2)), run = abs(noise(P.zx.mul(0.019).add(0.4)).level(3).r.sub(0.5).add(loose.mul(0.05)));
        polish.assign(melt.mul(smoothstep(0, 0.07, max(sheet.sub(0.575), run.negate().add(0.006).mul(2.5)).add(hollow.mul(0.07)))));
      });
      if (sea) If(P.y.lessThan(0.3), () => {
        const long = vec2(0.011, 0.034), split = (k: number, by_: number) => noise(bend.mul(k).add(by_)).grad(bx.mul(k), by.mul(k)).g;
        const bare = noise(turn(P.xz, wind).mul(long)).grad(turn(Px.xz, wind).mul(long), turn(Py.xz, wind).mul(long)).r.mul(0.7).add(mid.r.mul(0.32)).sub(0.583), lead = split(0.0115, 0.21).sub(0.74).mul(0.6), cracked = split(0.037, 0).sub(0.9).mul(1.4).mul(smoothstep(0.42, 0.55, wide.r));
        polish.assign(max(polish, smoothstep(0, 0.045, max(max(bare, lead), cracked).add(hollow.mul(0.1)))));
      });
      polish.mulAssign(level); snowy.mulAssign(polish.oneMinus());
    });
    const color = vec3(0).toVar(), lean = vec3(0).toVar(), rough = float(0).toVar(), tone = vec3(0).toVar(), spark = float(0).toVar();
    // Layers of many winters: white with bubbles, clear and blue, and now and then a dirty summer.
    const down = P.y.add(slow.x.mul(11)).add(slow2.x.mul(2.6)).add(loose.mul(0.5)).add(G.y.mul(0.25)).add(dot(P.xz, vec2(0.11, 0.067))).toVar(), downX = dFdx(down).toVar(), downY = dFdy(down).toVar();
    If(snowy.lessThan(0.97), () => {
      const band = (k: number, y: number) => noise(vec2(down.mul(k), y)).grad(vec2(downX.mul(k), 0), vec2(downY.mul(k), 0)).r.toVar(), layer = band(0.047, 0.31), slim = band(0.23, 0.77);
      const dense = clamp(mix(smoothstep(0.3, 0.72, layer.mul(0.62).add(slim.mul(0.34)).add(wide.r.mul(0.12))), smoothstep(0.3, 0.7, wide.r.mul(0.5).add(mid.r.mul(0.3)).add(layer.mul(0.25))), smoothstep(-0.12, 0.14, slow2.x.add(slow.x.mul(0.6))).mul(0.75)).add(wet.mul(0.35)).sub(max(P.y.sub(6), 0).mul(0.012).mul(dry)).add(drowned.mul(0.4)), 0, 1).mul(mix(0.62, 0.8, wet)).toVar();
      // Deep in a hollow light has come a long way through the ice, and only blue is left.
      dense.assign(clamp(dense.add(high.negate().add(0.5).mul(mix(0.55, 0.5, wet))), 0, 1));
      tone.assign(mix(uLight, uDeep, dense)); G.mulAssign(polish.mul(0.85).oneMinus()); tone.mulAssign(vec3(1).sub(crack.mul(mix(vec3(0.42, 0.26, 0.18), vec3(0), wet))));
      // Looking into it: old fractures stand in the ice as bright planes, bubbles hang in strings, and the deeper the light has gone the bluer it comes back.
      const bent = refract(V.negate(), normalize(N.add(G.mul(0.3))), 0.763).toVar(); bent.divAssign(max(0.4, dot(bent, N).negate()));
      const veined = smoothstep(0.38, 0.6, mid.r.mul(0.55).add(wide.r.mul(0.5))).mul(mix(1, 0.75, wet)).add(0.12).toVar(), shine = float(0).toVar(), left = float(1).toVar(), scale = size.mul(0.36).toVar(), ix = Px.mul(scale).toVar(), iy = Py.mul(scale).toVar(), seen = mine('clear', 'float').mul(lite.oneMinus()).mul(smoothstep(20, 55, far).oneMinus()).toVar(), into = bent.div(size).mul(min(1, seen.add(0.2))).toVar();
      Loop(7, ({ i }: N) => {
        const f = float(i).toVar(), first = i.lessThan(5).toVar(), d = select(first, f.mul(f).mul(0.014).add(0.012), f.mul(0.13).sub(0.22)), at = P.add(into.mul(d)).mul(scale).toVar(), { c } = read(COOKED.inside, select(first, at, at.mul(0.7).add(0.31)), ix, iy, select(first, vec2(0.94, 0.342), vec2(0.6, 0.8)).toVar());
        const white = c.r.mul(select(first, 0.3, 0.55)).mul(veined).add(c.g.mul(0.2)).add(c.b.mul(select(first, 0.05, 0.24))).toVar(); shine.addAssign(white.mul(left).mul(mix(1, 0.75, f.div(6)))); left.mulAssign(white.mul(0.5).oneMinus().mul(0.93));
        If(seen.lessThan(0.02).and(i.greaterThan(0)), () => { Break(); });
      });
      const depth = tone.mul(mix(vec3(0.42, 0.66, 0.8), vec3(1), seen.mul(left).mul(0.75).oneMinus())); tone.assign(mix(depth, uLight.mul(1.08), clamp(shine.mul(mix(0.55, 0.95, dense)).mul(near.mul(0.65).add(0.35)), 0, 0.92)));
      tone.assign(mix(tone, tone.mul(sea ? vec3(0.3, 0.42, 0.46) : vec3(0.55, 0.68, 0.74)), polish));
      const dirt = smoothstep(0.5, 0.68, slim).mul(smoothstep(0.7, 0.84, slim).oneMinus()).mul(smoothstep(0.5, 0.7, layer.add(mid.r.mul(0.25)))).mul(look.w).mul(near.mul(0.55).add(0.45)).mul(drowned.oneMinus());
      tone.assign(mix(tone, tone.mul(vec3(0.42, 0.4, 0.38)).add(vec3(0.012, 0.01, 0.007)), dirt.mul(0.8)));
      color.assign(tone); lean.assign(G.mul(mix(0.55, 0.42, wet))); rough.assign(mix(mix(mix(0.42, 0.78, mid.r.mul(0.6)), mix(0.1, 0.34, mid.r), wet), mid.r.mul(0.1).add(0.09), polish));
      If(near.greaterThan(0.4).and(lite.lessThan(0.5)), () => { const { g } = read(grain, P.mul(0.9), Px.mul(0.9), Py.mul(0.9), vec2(1, 0)); lean.addAssign(g.mul(near.sub(0.4)).mul(mix(0.55, 0.06, wet)).mul(polish.mul(0.9).oneMinus())); });
    });
    If(snowy.greaterThan(0.03), () => {
      // Packed by the wind, with low ridges along it.
      const { g } = read(drift, P.mul(0.075), Px.mul(0.075), Py.mul(0.075), wind), steep = level.oneMinus().toVar(), h = vec3(0).toVar();
      If(fine.greaterThan(0).and(level.lessThan(1)), () => { h.assign(read(drift, P.mul(0.31), Px.mul(0.31), Py.mul(0.31), vec2(0.97, 0.24)).g.mul(fine)); });
      const lie = g.mul(mix(0.85, 0.4, level)).add(h.mul(0.75).mul(steep)).toVar();
      If(near.greaterThan(0.3).and(lite.lessThan(0.5)).and(level.lessThan(1)), () => { const { g: k } = read(grain, P.mul(0.55), Px.mul(0.55), Py.mul(0.55), vec2(0.6, 0.8)); lie.addAssign(k.mul(near.sub(0.3)).mul(0.9).mul(steep)); });
      const snow = mix(vec3(0.7, 0.775, 0.85), vec3(0.85, 0.87, 0.89), smoothstep(0.25, 0.7, mid.r.mul(0.5).add(wide.r.mul(0.3)).add(pack.b.sub(0.45).mul(0.35)).add(0.15))).mul(mix(vec3(0.72, 0.82, 0.93), vec3(1), pack.a)).toVar();
      lie.assign(lie.mul(1.5).add(rut.mul(1.15)));
      // Single crystals that catch the sun.
      If(far.lessThan(14).and(lite.lessThan(0.5)), () => {
        const c = floor(P.mul(140)).toVar(), f = fract(sin(vec3(dot(c, vec3(12.9, 78.2, 37.7)), dot(c, vec3(39.3, 11.1, 83.2)), dot(c, vec3(73.2, 52.2, 9.1)))).mul(43758.5));
        spark.assign(smoothstep(0.993, 1, dot(normalize(f.sub(0.5).add(vec3(0, 0.35, 0))), normalize(V.add(SUNWARD)))).mul(smoothstep(4, 12, far).oneMinus()).mul(snowy));
      });
      snow.mulAssign(mix(vec3(1), vec3(0.73, 0.93, 1.05), cave.mul(drowned.oneMinus()))); color.assign(mix(color, snow, snowy)); lean.assign(mix(lean, lie, snowy)); rough.assign(mix(rough, 0.86, snowy));
    });
    // Light that the surface of the water bends into moving nets.
    If(drowned.greaterThan(0), () => {
      const l = P.xz.mul(0.16).add(P.y.mul(vec2(0.05, 0.08))).toVar(), along = (d: N) => d.xz.mul(0.16).add(d.y.mul(vec2(0.05, 0.08))), lx = along(Px).toVar(), ly = along(Py).toVar(), a = cups.sample(l.add(TIDE.mul(vec2(0.012, 0.009)))).grad(lx, ly).b.toVar(), b = cups.sample(l.yx.mul(1.3).sub(TIDE.mul(vec2(0.01, 0.014)))).grad(lx.yx.mul(1.3), ly.yx.mul(1.3)).b.toVar();
      s.glow.addAssign(vec3(0.22, 0.5, 0.48).mul(pow(max(a, b).mul(0.5).add(a.mul(b).mul(0.6)), 2.5)).mul(drowned).mul(0.5));
    });
    thin.mulAssign(snowy.mul(0.7).oneMinus());
    const slope = lean.mul(mix(0.55, 1, near)).toVar(), rim = pow(clamp(abs(dot(leaning(s.N, slope), V)).oneMinus(), 0, 1), 2.5);
    s.color.rgb.mulAssign(color.mul(mix(0.72, 1, open))); s.rough.assign(clamp(rough.add(near.oneMinus().mul(0.12)), 0.06, 1)); s.lean.addAssign(slope);
    s.glow.addAssign(tone.mul(look.y).mul(rim.mul(1.6).add(0.5)).add(vec3(0.1, 0.24, 0.31).mul(thin).mul(0.05)).mul(snowy.oneMinus()));
    for (const [name, v] of Object.entries({ tone, lean, snow: snowy, open, thin, shade, polish, spark, cave })) ICE[name as keyof typeof ICE].assign(v);
  };
}
/** One for every kind, so that all ice shares its shaders. */
const ICE_SKINS = [false, true].map((fixed) => [false, true].map((sea) => iceSkin(fixed, sea)));

class Ice extends Relit {
  /** Lies still in the world, so that wet floors of it can mirror. */
  still = false;
  protected override relight({ directDiffuse, directSpecular, indirectDiffuse, indirectSpecular }: Record<string, N>) {
    const { tone, lean, snow, open, thin, shade, polish, spark, cave } = ICE, bare = snow.oneMinus().toVar();
    indirectDiffuse.mulAssign(open.mul(cave.mul(0.38).oneMinus())); indirectSpecular.mulAssign(open.mul(open)); directDiffuse.mulAssign(mix(1, open, 0.4)); directSpecular.mulAssign(open);
    directDiffuse.mulAssign(mix(1, shade, snow)); indirectDiffuse.mulAssign(mix(1, shade.mul(0.14).add(0.86), snow));
    // Light that goes in on one side comes out on the other, blue: near lamps and at thin edges.
    const normal = normalWorldOf(normalView).toVar(), out = normalize(cameraPosition.sub(positionWorld)).toVar(), lamps = vec3(0).toVar();
    If(bare.greaterThan(0), () => { Loop({ start: int(0), end: int(LAMPS), type: 'int' }, ({ i }: N) => {
      const lamp = SHARE.lampAt.element(i).toVar(), way = lamp.xyz.sub(positionWorld).toVar(), d = length(way).toVar();
      If(lamp.w.greaterThan(0).and(d.lessThan(REACH)), () => { const wrap = clamp(dot(normal, way.div(d)).add(0.7).div(1.7), 0, 1), cut = clamp(d.div(REACH).pow4().oneMinus(), 0, 1); lamps.addAssign(SHARE.lampColor.element(i).mul(float(1.75).div(d.mul(d).add(0.75))).mul(cut.mul(cut)).mul(wrap.mul(wrap))); });
    }); });
    indirectDiffuse.addAssign(lamps.mul(tone).mul(vec3(0.25, 0.75, 1)).mul(0.2).mul(bare).mul(open));
    const through = pow(clamp(dot(out, SHARE.toSun).mul(-0.5).add(0.5), 0, 1), 3).add(0.25);
    indirectDiffuse.addAssign(SHARE.sunColor.mul(tone).mul(vec3(0.2, 0.62, 0.8)).mul(through).mul(open.mul(open)).mul(thin.mul(0.16).add(mine('clear', 'float').mul(0.09))).mul(bare).mul(cave.oneMinus()));
    if (this.still) If(polish.greaterThan(0).and(MIRROR.on.greaterThan(0)).and(abs(positionWorld.y.sub(MIRROR.high)).lessThan(0.25)), () => {
      const m = MIRROR.matrix.mul(vec4(positionWorld, 1)).toVar(), u = m.xy.div(m.w).add(across(lean).mul(vec2(0.05, 0.12))).toVar(), shine = pow(max(dot(normal, out), 0).oneMinus(), 5).mul(0.97).add(0.03), at = (x: number, y: number) => MIRROR.map.sample(u.add(vec2(x, y))).level(0).rgb;
      const seen = at(0, 0).mul(2).add(at(0.0035, -0.005)).add(at(-0.0035, -0.008)).mul(0.25); indirectSpecular.assign(mix(indirectSpecular, min(seen, vec3(6)).mul(shine.mul(0.9).add(0.1)), polish));
    });
    directSpecular.addAssign(spark.mul(directDiffuse).mul(5));
  }
}
/**
 * Ice where it is steep, snow where it is flat, from the position in the world; needs no texture coordinates. With the photographs it has their cracks and grain.
 * Geometry may carry `air` (see `surface`): x hidden from light (above 0) or a thin edge (below 0), y 1 in a cave and 2 under water, z drift at the foot of a wall.
 */
export function iceMaterial(noise: Texture, look: IceLook = {}, photos?: Record<Photo, Maps>): Solid {
  const m = new Ice({ roughness: 1, metalness: 0 }), { cups } = reliefs(), { own = false, sea = false } = look; m.shadowSide = DoubleSide; m.still = !own;
  return m.wear(ICE_SKINS[+own]![+sea]!, {
    noise, cups, drift: photos?.snow.normal ?? cups, grain: photos?.['sea-ice'].normal ?? cups, deep: new Color(look.deep ?? 0x3d86ac), light: new Color(look.light ?? 0xd6e6ed),
    look: new Vector4(look.snow ?? 1, look.glow ?? 0.02, look.wet ?? 0, look.dust ?? 0.3), size: 1 / (look.size ?? 1), clear: look.clear ?? 0.6,
  });
}

/** Up to eight pieces of ice whose edges the water touches: middle x and z, half width and half depth; with a depth below 0 it is round. */
export type Shores = Vector4[];
/** A flat wall that the water mirrors: z, left, right, top. */
export interface WaterLook { opacity?: number; color?: number; shores?: Shores; mirror?: Vector4; mirrorColor?: number; calm?: number; /** How fast red, green and blue are lost with each metre. */ murk?: [number, number, number] }

/** What water has found out about itself: what shines up from below it, how much of it is ice and foam, whether it has the picture of the mirror, how rough waves make it that are too small to see (the mean square of their slope). */
const SEA = { below: three('seaBelow'), froze: number('seaFroze'), foam: number('seaFoam'), mirror: number('seaMirror'), chop: number('seaChop') };
const waterSkin: Skin = (s) => {
  const noise = (p: N) => mine('noise', 'texture').sample(p), calm = mine('calm', 'float'), t = TIDE;
  const p = s.W.xz.toVar(), px = dFdx(p).toVar(), py = dFdy(p).toVar(), eye = cameraPosition.sub(s.W).toVar(), far = length(eye).toVar(), patchy = noise(p.mul(0.009).sub(t.mul(0.0012))).r.toVar(), still = noise(p.mul(0.03)).toVar(), whole = smoothstep(0.3, 0.35, calm).toVar();
  const mirror = MIRROR.on.mul(step(abs(s.W.y.sub(MIRROR.high)), 0.06)).toVar(), froze = smoothstep(0, 0.25, mine('freeze', 'float').mul(1.25).sub(still.r.mul(0.9))).toVar(), water = froze.oneMinus().toVar(), fine = noise(p.mul(0.31).add(t.mul(water).mul(vec2(0.01, -0.007)))).toVar();
  const edge = float(99).toVar(), off = vec2(0).toVar();
  for (let n = 0; n < 8; n++) {
    const land = mine(`shores.${n}`, 'vec4'), c = p.sub(land.xy).toVar(), half = abs(land.zw).toVar(), d = abs(c).sub(half).toVar(), l = length(max(d, 0)).add(min(max(d.x, d.y), 0)).toVar(), round = land.w.lessThan(0).toVar(), q = c.div(half).toVar();
    If(round, () => { l.assign(length(q).sub(1).mul(min(half.x, half.y))); });
    If(l.lessThan(edge), () => { edge.assign(l); off.assign(select(round, normalize(q.add(1e-4)), select(d.x.greaterThan(0).and(d.y.greaterThan(0)), max(d, 0).mul(sign(c)).div(max(l, 1e-3)), select(d.x.greaterThan(d.y), vec2(sign(c.x), 0), vec2(0, sign(c.y)))))); });
  }
  // Three sizes of the same waves, each turned another way and moving at its own speed. `g` sums how they lean, `chop` what is too small to be seen from here.
  const gust = smoothstep(0.35, 0.65, patchy).toVar(), g = vec2(0).toVar(), chop = float(0.0004).toVar(), high = float(0).toVar();
  const waves = (metres: number, angle: number, speed: number, tall: N, seen: number) => {
    const r = vec2(Math.cos(angle), Math.sin(angle)), w = WAVES.sea.sample(turn(p, r).sub(vec2(t.mul(speed), 0)).div(metres)).toVar(), k = tall.mul(calm).toVar();
    g.addAssign(back(w.rg, r).mul(k)); chop.addAssign(max(w.a.sub(dot(w.rg, w.rg)), 0).mul(k.mul(k))); high.addAssign(w.b.mul(seen));
  };
  waves(47, 0.9, 1.3, float(0.13), 0.4); waves(17.3, 1.45, 0.8, gust.mul(0.06).add(0.19), 0.42); waves(5.3, 0.35, 0.33, gust.mul(0.14).add(0.1), 0.18);
  // Rings that go out from the ice as it bobs.
  g.addAssign(off.mul(sin(edge.mul(7).sub(t.mul(2.6)).add(still.g.mul(5))).add(sin(edge.mul(12).sub(t.mul(3.7)).add(still.r.mul(6))).mul(0.5))).mul(exp(max(edge, 0).mul(-0.75))).mul(fine.r).mul(0.07).mul(exp(far.mul(-0.045))));
  // Foam and splinters of ice ride on the waves; they gather along the edge and in a few loose fields.
  const shore = max(edge.add(still.r.sub(0.5).mul(1.6)).add(fine.r.sub(0.5).mul(1.1)).add(sin(t.mul(0.8).add(p.x.mul(0.7)).add(p.y)).mul(0.1)), 0).toVar(), drift = WAVES.foam.sample(p.add(g.mul(0.5)).add(t.mul(vec2(0.018, 0.012))).div(3.1)).toVar(), field = smoothstep(0.56, 0.76, patchy.mul(0.6).add(still.g.mul(0.4))).toVar();
  const cover = (much: N, v: N, soft: number) => smoothstep(much.oneMinus(), much.oneMinus().add(soft), v), near = exp(shore.mul(-2.4)).toVar();
  const lace = cover(near.mul(0.7).add(field.mul(0.12)), drift.r, 0.55).mul(0.85).toVar(), bits = cover(exp(shore.mul(-0.9)).mul(0.5).add(field.mul(0.3)).mul(mix(1.15, 0.62, calm)), drift.g, 0.12).mul(drift.g.mul(0.5).add(0.5)).toVar();
  const foam = max(lace, bits).mul(smoothstep(25, 90, far).oneMinus()).mul(whole).toVar();
  // The foot of the ice shines green through the water, and so does the light in the crests.
  const deep = mix(s.color.rgb.mul(high.mul(0.7).add(0.65)).add(vec3(0.02, 0.095, 0.1).mul(exp(max(edge, 0).mul(-1.1)))).add(vec3(0.004, 0.03, 0.032).mul(high.mul(high)).mul(calm)), mix(vec3(0.55, 0.67, 0.74), vec3(0.72, 0.8, 0.85), bits).mul(drift.b.mul(0.5).add(0.72)), clamp(foam, 0, 1)).toVar();
  If(froze.greaterThan(0), () => {
    const read = (at: N, k: number) => mine('noise', 'texture').sample(at).grad(px.mul(k), py.mul(k)), crack = read(p.mul(0.012).add(mine('noise', 'texture').sample(p.mul(0.03)).level(4).r.sub(0.5).mul(0.12)), 0.012).g;
    deep.assign(mix(deep, mix(vec3(0.74, 0.8, 0.86), vec3(0.13, 0.24, 0.31), smoothstep(0.4, 0.95, max(crack, still.g.mul(0.5))).mul(0.8)).mul(still.r.mul(0.25).add(0.86)), froze));
    g.assign(mix(g, still.rg.mul(-2).add(1.004).mul(0.2).add(fine.rg.mul(-2).add(1.004).mul(0.12)), froze));
  });
  s.color.assign(vec4(deep, mix(max(s.color.a, foam), 1, froze))); g.mulAssign(clamp(foam.mul(0.5), 0, 0.5).oneMinus()); const slope = vec3(g.x, 0, g.y).toVar();
  // What lies below, bent by the waves; colour is lost on the way.
  const below = vec3(0).toVar();
  If(frontFacing.and(MIRROR.sees.mul(mirror).greaterThan(0)), () => {
    const h = MIRROR.screen.mul(vec4(s.W, 1)).toVar(), u0 = h.xy.div(h.w).toVar(), u = u0.add(across(slope).mul(0.45).div(far.mul(0.12).add(1))).toVar(), z = float(0).toVar(), b = vec3(0).toVar();
    const look = (at: N) => { z.assign(MIRROR.depth.load(ivec2(clamp(at, 0, 0.99999).mul(MIRROR.size)))); const w = MIRROR.back.mul(vec4(at, z, 1)).toVar(); b.assign(w.xyz.div(w.w)); };
    look(u); If(b.y.greaterThan(s.W.y.add(0.02)), () => { look(u0); u.assign(u0); });
    const thick = select(z.greaterThanEqual(0.99999), 99, length(b.sub(s.W))).toVar(), kept = exp(mine('murk', 'vec3').mul(thick).negate()).toVar(); foam.assign(max(foam, cover(smoothstep(0, 0.35, thick).oneMinus().mul(0.7), drift.r, 0.5).mul(0.6).mul(whole)).mul(water));
    const clean = water.mul(clamp(foam, 0, 1).oneMinus()).toVar(); below.assign(min(MIRROR.below.sample(u).level(0).rgb, vec3(4)).mul(kept).mul(clean));
    s.color.assign(vec4(s.color.rgb.mul(kept.g.mul(clean).oneMinus()), 1));
  });
  s.rough.assign(mix(max(pow(s.rough.pow4().add(chop), 0.25), clamp(foam, 0, 1).mul(0.75)), 0.8, froze)); s.lean.addAssign(slope);
  // From below the whole sky fits in one bright window; outside it the surface mirrors the deep.
  If(frontFacing.not(), () => { s.glow.addAssign(mix(vec3(0.01, 0.06, 0.07), vec3(0.5, 0.95, 1), smoothstep(0.5, 0.74, abs(dot(leaning(s.N, slope), eye.div(far))))).mul(mine('day', 'float').mul(0.5).add(0.5))); });
  SEA.below.assign(below); SEA.froze.assign(froze); SEA.foam.assign(foam); SEA.mirror.assign(mirror); SEA.chop.assign(chop);
};
class Water extends Relit {
  /** The ice cliff in the water: what the mirrored line of sight meets. */
  protected override relight({ indirectDiffuse, indirectSpecular }: Record<string, N>) {
    const { below, froze, foam, mirror, chop } = SEA, W = positionWorld, wall = mine('mirror', 'vec4'), eye = cameraPosition.sub(W).toVar(), normal = normalWorldOf(normalView).toVar(); eye.divAssign(length(eye));
    // Rough water shines less at a low angle: much of what one sees there leans towards the eye.
    const away = reflect(eye.negate(), normal).toVar(), way = wall.x.sub(W.z).div(away.z).toVar(), sigma = pow(chop, 0.5).toVar(), F = pow(max(dot(normal, eye), 0).oneMinus(), exp(sigma.mul(-2.69)).mul(5)).div(pow(sigma, 1.5).mul(22.7).add(1)).mul(0.98).add(0.02).toVar(), water = froze.oneMinus();
    If(mirror.greaterThan(0).and(frontFacing), () => {
      // Follows the mirrored line of sight to about where it meets the ice, and looks that place up in the picture. Waves too small to see draw it out upwards.
      const reach = select(wall.x.greaterThan(1000), 4, select(way.greaterThan(0), clamp(way, 2, 40), 25)).toVar(), at = (d: N) => { const m = MIRROR.matrix.mul(vec4(W.add(normalize(d).mul(reach)), 1)).toVar(); return m.xy.div(max(m.w, 0.01)); }, up = vec3(away.x, abs(away.y).add(0.004), away.z).toVar();
      const a = at(up).toVar(), b = at(up.add(vec3(0, sigma.mul(1.6), 0))).toVar(), read = (u: N) => min(MIRROR.map.sample(clamp(u, 0.002, 0.998)).level(0).rgb, vec3(8)), seen = read(a).mul(0.4).add(read(mix(a, b, 0.45)).mul(0.35)).add(read(b).mul(0.25)), d = abs(a.sub(0.5)), inside = smoothstep(0.42, 0.5, max(d.x, d.y)).oneMinus();
      indirectSpecular.assign(mix(indirectSpecular, seen.mul(F), inside.mul(water).mul(clamp(foam, 0, 1).oneMinus()))); indirectDiffuse.addAssign(below.mul(F.oneMinus()));
    }).Else(() => {
      const top = W.y.add(away.y.mul(way)).toVar(), x = W.x.add(away.x.mul(way)).toVar(), rock = mine('noise', 'texture').sample(vec2(x.mul(0.05), top.mul(0.03))).level(1).r;
      const hit = step(0, way).mul(smoothstep(wall.w.sub(1.5), wall.w.add(1.5), top).oneMinus()).mul(smoothstep(wall.y.sub(2), wall.y.add(1), x)).mul(smoothstep(wall.z.sub(1), wall.z.add(2), x).oneMinus()).mul(water);
      indirectSpecular.assign(mix(indirectSpecular, mine('mirrorColor', 'color').mul(rock.mul(0.9).add(0.55)).mul(F).mul(mine('day', 'float')), hit.mul(0.9)));
    });
  }
}
/** Cold water that ripples and mirrors; `own.freeze` turns it into snow-covered ice, `own.day` is how light the day is. */
export function waterMaterial(noise: Texture, opacity = 1, look: WaterLook = {}): Solid {
  const m = new Water({ color: look.color ?? 0x0a2c38, roughness: 0.07, metalness: 0, transparent: opacity < 1, opacity, side: DoubleSide, forceSinglePass: true }), shores = [...look.shores ?? []];
  while (shores.length < 8) shores.push(new Vector4(9999, 0, 1, 1));
  // Water no longer reads the slopes, but the look of ice, snow and sky counts on them taking the place of the noise.
  slopeOf(noise);
  return m.wear(waterSkin, { noise, freeze: 0, day: 1, shores, mirror: look.mirror ?? new Vector4(9999, 0, 0, 0), mirrorColor: new Color(look.mirrorColor ?? 0x5b7f92), calm: look.calm ?? 1, murk: new Vector3(...(look.murk ?? [0.55, 0.22, 0.18])) });
}

const hullSkin: Skin = (s) => {
  const noise = (p: N) => mine('noise', 'texture').sample(p), q = s.W, a = abs(s.N).toVar(), flat = a.y.greaterThan(0.5).toVar(), uv = select(flat, q.xz, select(a.x.greaterThan(0.5), q.zy, q.xy)).toVar(), n1 = noise(uv.mul(0.06)).r.toVar(), n2 = noise(uv.mul(vec2(0.5, select(flat, 0.5, 0.09)))).r.toVar();
  const within = (v: N, from: number, to: number) => v.greaterThan(from).and(v.lessThan(to)), room = abs(q.x).lessThan(8.6).and(within(q.z, 13, 69)).and(q.y.lessThan(8.99)).or(within(q.y, 16.9, 20.6).and(abs(q.x).lessThan(6.5)).and(within(q.z, 46.5, 69))).or(within(q.y, 8.99, 17).and(within(q.x, -2.1, 6.1)).and(within(q.z, 63.9, 68.1))).toVar();
  const paint = select(room, mix(vec3(0.2, 0.3, 0.3), vec3(0.56, 0.6, 0.56), step(select(flat, 99, 1.5), mod(q.y.sub(1), 8))), select(q.y.greaterThan(9.01), vec3(0.72, 0.7, 0.64), mix(vec3(0.42, 0.075, 0.045), vec3(0.055, 0.075, 0.1), step(4.6, q.y)))).toVar();
  If(flat.and(s.N.y.greaterThan(0)), () => { paint.assign(select(room, vec3(0.13, 0.15, 0.155), vec3(0.1, 0.19, 0.17))); });
  const plate = vec2(2, 1.5), f = fract(uv.div(plate)).mul(plate).toVar(), e = min(f, plate.sub(f)).toVar(), rim = min(e.x, e.y).toVar(), w = fwidth(uv.x).add(fwidth(uv.y)).toVar(), seam = smoothstep(0.012, w.add(0.025), rim).oneMinus().toVar(), r = abs(fract(uv.div(0.25)).sub(0.5)).mul(0.25), rivet = smoothstep(0.016, 0.026, length(r)).oneMinus().mul(step(rim, 0.11)).mul(smoothstep(0.01, 0.05, w).oneMinus());
  const rust = smoothstep(0.56, 0.78, n1.mul(0.55).add(n2.mul(0.55)).add(seam.mul(0.1))).toVar(), snow = select(room, 0, smoothstep(0.62, 0.9, s.N.y).mul(smoothstep(0.3, 0.62, n1.add(n2.mul(0.25))))).toVar();
  paint.assign(mix(paint.mul(n1.mul(0.4).add(0.8)), vec3(0.27, 0.105, 0.045).mul(n2.add(0.6)), rust.mul(0.85)).mul(seam.mul(0.55).oneMinus()).add(rivet.mul(0.08)));
  s.color.rgb.assign(mix(paint, vec3(0.66, 0.74, 0.82), snow)); s.rough.assign(mix(mix(0.42, 0.85, rust), 0.95, snow)); s.metal.mulAssign(snow.oneMinus().mul(rust.oneMinus()));
};
/** Painted ship's steel: plates with seams and rivets, rust, and snow on what lies in the open. */
export function hullMaterial(noise: Texture): Solid { const m = new Solid({ roughness: 0.6, metalness: 0.35 }); m.shadowSide = DoubleSide; return m.wear(hullSkin, { noise }); }
