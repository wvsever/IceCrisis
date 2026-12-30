import { Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, RGBAFormat, Vector3, Vector4, type Texture } from 'three';
import { SHARE } from './light-shade';
import { uniform } from './tsl';
import { COOKED, SNOW_HIGH, SNOW_TILE } from './nature-cook';
import { MIRROR } from './nature-mirror';
import { reliefs } from './nature-relief';
import type { Maps, Photo } from './photos';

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
  const t = noise.clone(); t.image = { data: out, width: size, height: size }; t.needsUpdate = noise.needsUpdate = true;
  return t;
}
const slopes = new WeakMap<Texture, Texture>();
const slopeOf = (noise: Texture) => { let t = slopes.get(noise); if (!t) slopes.set(noise, t = slopeTexture(noise)); return t; };

const WORLD_VERTEX = '#include <worldpos_vertex>\n vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vWorldN = normalize(mat3(modelMatrix) * objectNormal);';
/** Tilts a normal in view space the way that a vector in the world points. */
const LEAN = 'vec3 leaning(vec3 n, vec3 g) { vec3 v = (viewMatrix * vec4(g, 0.0)).xyz; return normalize(n + v - dot(v, n) * n); }';
/** Where the light comes from, shared by all ice, snow and water. */
export const SUNWARD = SHARE.toSun;
/** 1 with low graphics: ice and snow leave out their finest shapes. */
export const LITE = SHARE.lite;
/** The time, for everything that water moves or lights. */
export const TIDE = uniform(0);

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

/**
 * Ice where it is steep, snow where it is flat, from the position in the world; needs no texture coordinates. With the photographs it has their cracks and grain.
 * Geometry may carry `air` (see `surface`): x hidden from light (above 0) or a thin edge (below 0), y 1 in a cave and 2 under water, z drift at the foot of a wall.
 */
export function iceMaterial(noise: Texture, look: IceLook = {}, photos?: Record<Photo, Maps>): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 0 }), { cups } = reliefs(), { own = false, sea = false } = look;
  m.shadowSide = DoubleSide;
  const uniforms = {
    uNoise: { value: noise }, uBroken: COOKED.cliff, uCups: { value: cups }, uSun: SUNWARD, uTime: TIDE, uLite: LITE,
    uVeins: { value: photos?.ice.color ?? noise }, uDrift: { value: photos?.snow.normal ?? cups }, uGrain: { value: photos?.['sea-ice'].normal ?? cups }, uBare: { value: photos?.['sea-ice'].color ?? noise },
    uDeep: { value: new Color(look.deep ?? 0x3d86ac) }, uLight: { value: new Color(look.light ?? 0xd6e6ed) },
    uLook: { value: new Vector4(look.snow ?? 1, look.glow ?? 0.02, look.wet ?? 0, look.dust ?? 0.3) }, uSize: { value: 1 / (look.size ?? 1) }, uClear: { value: look.clear ?? 0.6 },
    uSnow: COOKED.snow, uInside: COOKED.inside, uMirrorMap: MIRROR.map, uMirrorAt: MIRROR.matrix, uMirrorHigh: MIRROR.high, uMirrorOn: MIRROR.on,
  };
  m.userData.uniforms = uniforms;
  m.customProgramCacheKey = () => `ice ${own} ${sea}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 air; varying vec3 vP, vPn, vAir;').replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 q = vec4(transformed, 1.0); vec3 nn = objectNormal; vAir = air;
        #ifdef USE_INSTANCING
          ${own ? 'q.xyz += instanceMatrix[3].xyz * 3.7;' : 'q = instanceMatrix * q; nn = mat3(instanceMatrix) * nn;'}
        #endif
        ${own ? 'vP = q.xyz; vPn = nn;' : 'vP = (modelMatrix * q).xyz; vPn = mat3(modelMatrix) * nn;'} }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vP, vPn, vAir; uniform sampler2D uNoise, uBroken, uCups, uVeins, uDrift, uGrain, uBare; uniform vec3 uDeep, uLight, uSun; uniform vec4 uLook; uniform sampler2D uSnow, uInside, uMirrorMap; uniform mat4 uMirrorAt; uniform float uSize, uTime, uLite, uClear, uMirrorHigh, uMirrorOn;
      vec3 side, iceG, iceTone, iceWave; float iceSnow, iceRough, iceAo, iceThin, iceNear, iceSpark, iceShade, icePolish; ${LEAN}
      vec2 turn(vec2 v, vec2 r) { return vec2(v.x * r.x - v.y * r.y, v.x * r.y + v.y * r.x); }
      vec2 back(vec2 v, vec2 r) { return vec2(v.x * r.x + v.y * r.y, v.y * r.x - v.x * r.y); }
      // Reads a picture along the axes that the surface faces. r: cosine and sine of its turn. out g: the way it leans.
      vec4 read(sampler2D t, vec3 p, vec3 dx, vec3 dy, vec2 r, out vec3 g) {
        vec4 c = vec4(0.0), k; vec2 l; g = vec3(0.0);
        if (side.x > 0.0) { k = textureGrad(t, turn(p.zy, r), turn(dx.zy, r), turn(dy.zy, r)); l = back(k.xy * 2.0 - 1.004, r); c += k * side.x; g += vec3(0.0, l.y, l.x) * side.x; }
        if (side.y > 0.0) { k = textureGrad(t, turn(p.xz, r), turn(dx.xz, r), turn(dy.xz, r)); l = back(k.xy * 2.0 - 1.004, r); c += k * side.y; g += vec3(l.x, 0.0, l.y) * side.y; }
        if (side.z > 0.0) { k = textureGrad(t, turn(p.xy, r), turn(dx.xy, r), turn(dy.xy, r)); l = back(k.xy * 2.0 - 1.004, r); c += k * side.z; g += vec3(l.x, l.y, 0.0) * side.z; }
        return c; }`)
      .replace('#include <map_fragment>', `
        vec3 P = vP, N = normalize(vPn), g1, g2; float far = length(vViewPosition);
        side = max(pow(abs(N), vec3(5.0)) - 0.03, 0.0); side /= side.x + side.y + side.z;
        vec4 wide = texture2D(uNoise, (P.xz + P.y * vec2(0.37, 0.61)) * 0.0173), mid = texture2D(uNoise, (P.zx + P.y * vec2(0.71, -0.43)) * 0.083);
        float cave = clamp(vAir.y, 0.0, 1.0), drowned = clamp(vAir.y - 1.0, 0.0, 1.0), wet = max(cave, uLook.z);
        iceAo = 1.0 - clamp(vAir.x, 0.0, 1.0) * 0.78; iceThin = clamp(-vAir.x * 1.6, 0.0, 1.0); iceNear = exp(-far * 0.035); float fine = smoothstep(60.0, 40.0, far) * (1.0 - uLite); // Far away nobody sees the smaller shapes.
        // Shapes in two sizes, bent by slow noise so that the eye finds no repeat.
        vec2 slow = textureLod(uNoise, (P.xz + P.y * vec2(0.37, 0.61)) * 0.0173, 4.5).rb - 0.5, slow2 = textureLod(uNoise, (P.zx + P.y * vec2(0.71, -0.43)) * 0.041, 4.5).rr - 0.5;
        vec3 q = (P + vec3(slow.x * 5.0 + slow2.x, slow2.x * 1.5, slow2.x - slow.x * 5.0)) * uSize, qx = dFdx(q), qy = dFdy(q); vec4 one = vec4(0.0), two = one; vec3 G = vec3(0.0); float high = 0.0, crack = 0.0;
        if (wet < 0.99) { one = read(uBroken, q * 0.092, qx * 0.092, qy * 0.092, vec2(0.985, 0.174), g1); two = one; g2 = vec3(0.0); if (fine > 0.0) { two = mix(one, read(uBroken, q * 0.337, qx * 0.337, qy * 0.337, vec2(0.62, 0.785), g2), fine); g2 *= fine; } G += (g1 * 0.85 + g2 * 0.42) * (1.0 - wet); high += (one.b * 0.65 + two.b * 0.35) * (1.0 - wet); crack += (1.0 - min(one.a, 0.5 + two.a * 0.5)) * (1.0 - wet); }
        if (wet > 0.01) { one = read(uCups, q * 0.118, qx * 0.118, qy * 0.118, vec2(0.94, 0.342), g1); two = one; g2 = vec3(0.0); if (fine > 0.0) { two = mix(one, read(uCups, q * 0.41, qx * 0.41, qy * 0.41, vec2(0.5, 0.866), g2), fine); g2 *= fine; } G += (g1 * 0.7 + g2 * 0.22) * wet; high += (one.b * 0.7 + two.b * 0.3) * wet; crack += one.a * 0.5 * wet; }
        float up = N.y + G.y * 0.45 * (1.0 - wet * 0.6);
        iceSnow = smoothstep(0.03, 0.97, uLook.x * (smoothstep(0.5, 0.74, up + (mid.r - 0.5) * 0.5) + smoothstep(0.25, 0.6, vAir.z + (mid.r - 0.5) * 0.7 + (wide.r - 0.5) * 1.5 * step(0.01, vAir.z) + G.y * 0.2))) * (1.0 - drowned);
        vec3 V = normalize(inverseTransformDirection(vViewPosition, viewMatrix)); vec2 wind = vec2(0.86, 0.51); vec4 pack = vec4(0.0, 0.0, 0.5, 1.0); vec3 rut = vec3(0.0); iceShade = 1.0; icePolish = 0.0;
        float level = smoothstep(0.62, 0.88, N.y);
        if (iceSnow > 0.02 && level > 0.0) {
          // The shape of packed snow: the eye looks over its ridges, and they throw shadows.
          const float K = ${(SNOW_HIGH / SNOW_TILE).toFixed(6)}; vec2 st = turn(P.xz, wind) * ${(1 / SNOW_TILE).toFixed(6)}, sx = dFdx(st), sy = dFdy(st), at = st;
          float deep = smoothstep(17.0, 9.0, far) * (1.0 - uLite) * level;
          if (deep > 0.0) { vec2 way = turn(V.xz, wind) / max(V.y, 0.16) * K * deep; float before = 1.1, was = 0.0;
            for (int n = 0; n < 12; n++) { float h = 1.1 - float(n) * 0.1; vec2 t = st + way * (h - 0.5); float s = textureGrad(uSnow, t, sx, sy).b; if (s >= h) { float a = s - h, b = before - was; at = st + way * (mix(h, before, a / max(a + b, 1e-4)) - 0.5); break; } before = h; was = s; at = t; } }
          pack = textureGrad(uSnow, at, sx, sy); rut = vec3(back(pack.rg, wind), 0.0).xzy * level;
          vec2 sun = turn(uSun.xz, wind) / max(uSun.y, 0.2) * K; float casts = 0.0; if (far < 45.0 && uLite < 0.5) for (int n = 1; n < 9; n++) { float t = float(n) * float(n) * 0.012; casts = max(casts, (textureGrad(uSnow, at + sun * t, sx, sy).b - pack.b - t) / (0.05 + t * 0.35)); }
          iceShade = 1.0 - clamp(casts, 0.0, 1.0) * level * smoothstep(45.0, 25.0, far) * (1.0 - 0.5 * cave);
          // Where meltwater has run or feet and wind have polished it, clear ice looks through.
          float melt = smoothstep(0.25, 0.8, cave) * (1.0 - drowned) * smoothstep(0.12, 0.0, vAir.z);
          if (melt > 0.0) { float sheet = textureLod(uNoise, P.xz * 0.031 + 0.13, 2.0).r * 0.8 + mid.r * 0.2, run = abs(textureLod(uNoise, P.zx * 0.019 + 0.4, 3.0).r - 0.5 + (mid.r - 0.5) * 0.05); icePolish = melt * smoothstep(0.0, 0.07, max(sheet - 0.575, (0.006 - run) * 2.5) + (0.42 - pack.b) * 0.07); }
          ${sea ? `if (P.y < 0.3) { vec2 bend = vec2(slow2.x, textureLod(uNoise, P.xz * 0.05, 3.0).r - 0.5) * 6.0 + (vec2(mid.r, wide.r) - 0.5) * 0.7, e = P.xz + bend;
            float bare = texture2D(uNoise, turn(P.xz, wind) * vec2(0.011, 0.034)).r * 0.7 + mid.r * 0.32 - 0.583, lead = (texture2D(uNoise, e * 0.0115 + 0.21).g - 0.74) * 0.6, split = (texture2D(uNoise, e * 0.037).g - 0.9) * 1.4 * smoothstep(0.42, 0.55, wide.r); icePolish = max(icePolish, smoothstep(0.0, 0.045, max(max(bare, lead), split) + (0.42 - pack.b) * 0.1)); }` : ''}
          icePolish *= level; iceSnow *= 1.0 - icePolish;
        }
        vec3 color = vec3(0.0); iceG = vec3(0.0); iceRough = 0.0; iceTone = vec3(0.0); iceSpark = 0.0;
        if (iceSnow < 0.97) {
          // Layers of many winters: white with bubbles, clear and blue, and now and then a dirty summer.
          float d = P.y + slow.x * 11.0 + slow2.x * 2.6 + (mid.r - 0.5) * 0.5 + G.y * 0.25 + dot(P.xz, vec2(0.11, 0.067)), layer = texture2D(uNoise, vec2(d * 0.047, 0.31)).r, thin = texture2D(uNoise, vec2(d * 0.23, 0.77)).r;
          float dense = clamp(mix(smoothstep(0.3, 0.72, layer * 0.62 + thin * 0.34 + wide.r * 0.12), smoothstep(0.3, 0.7, wide.r * 0.5 + mid.r * 0.3 + layer * 0.25), smoothstep(-0.12, 0.14, slow2.x + slow.x * 0.6) * 0.75) + wet * 0.35 - max(P.y - 6.0, 0.0) * 0.012 * (1.0 - wet) + drowned * 0.4, 0.0, 1.0) * mix(0.62, 0.8, wet);
          // Deep in a hollow light has come a long way through the ice, and only blue is left.
          dense = clamp(dense + (0.5 - high) * mix(0.55, 0.5, wet), 0.0, 1.0);
          iceTone = mix(uLight, uDeep, dense);
          G *= 1.0 - icePolish * 0.85;
          iceTone *= 1.0 - crack * mix(vec3(0.42, 0.26, 0.18), vec3(0.0), wet);
          // Looking into it: old fractures stand in the ice as bright planes, bubbles hang in strings, and the deeper the light has gone the bluer it comes back.
          { vec3 g, bent = refract(-V, normalize(N + G * 0.3), 0.763); bent /= max(0.4, -dot(bent, N)); float veined = smoothstep(0.38, 0.6, mid.r * 0.55 + wide.r * 0.5) * mix(1.0, 0.75, wet) + 0.12, shine = 0.0, left = 1.0, scale = 0.36 * uSize; vec3 ix = dFdx(P) * scale, iy = dFdy(P) * scale;
            float seen = uClear * (1.0 - uLite) * smoothstep(55.0, 20.0, far);
            for (int n = 0; n < 7; n++) { float f = float(n), d = n < 5 ? 0.012 + f * f * 0.014 : f * 0.13 - 0.22; vec3 at = (P + bent * d / uSize * min(1.0, seen + 0.2)) * scale; vec4 c = read(uInside, n < 5 ? at : at * 0.7 + 0.31, ix, iy, n < 5 ? vec2(0.94, 0.342) : vec2(0.6, 0.8), g);
              float white = c.r * (n < 5 ? 0.3 : 0.55) * veined + c.g * 0.2 + c.b * (n < 5 ? 0.05 : 0.24); shine += white * left * mix(1.0, 0.75, f / 6.0); left *= (1.0 - white * 0.5) * 0.93; if (seen < 0.02 && n > 0) break; }
            vec3 depth = iceTone * mix(vec3(0.42, 0.66, 0.8), vec3(1.0), 1.0 - 0.75 * seen * left); iceTone = mix(depth, uLight * 1.08, clamp(shine * mix(0.55, 0.95, dense) * (0.35 + 0.65 * iceNear), 0.0, 0.92)); }
          ${sea ? 'iceTone = mix(iceTone, iceTone * vec3(0.3, 0.42, 0.46), icePolish);' : 'iceTone = mix(iceTone, iceTone * vec3(0.55, 0.68, 0.74), icePolish);'}
          float white = 0.0;
          float dirt = smoothstep(0.5, 0.68, thin) * smoothstep(0.84, 0.7, thin) * smoothstep(0.5, 0.7, layer + mid.r * 0.25) * uLook.w * (0.45 + 0.55 * iceNear) * (1.0 - drowned);
          iceTone = mix(iceTone, iceTone * vec3(0.42, 0.4, 0.38) + vec3(0.012, 0.01, 0.007), dirt * 0.8);
          color = iceTone; iceG = G * mix(0.55, 0.42, wet);
          iceRough = mix(mix(0.42, 0.78, mid.r * 0.6 + white * 0.4), mix(0.1, 0.34, mid.r) + white * 0.12, wet); iceRough = mix(iceRough, 0.09 + mid.r * 0.1, icePolish);
          if (iceNear > 0.4 && uLite < 0.5) { vec3 g; read(uGrain, P * 0.9, dFdx(P) * 0.9, dFdy(P) * 0.9, vec2(1.0, 0.0), g); iceG += g * (iceNear - 0.4) * mix(0.55, 0.06, wet) * (1.0 - icePolish * 0.9); }
        }
        if (iceSnow > 0.03) {
          // Packed by the wind, with low ridges along it.
          vec3 s1 = P, sx = dFdx(P), sy = dFdy(P), g, h = vec3(0.0), k;
          read(uDrift, s1 * 0.075, sx * 0.075, sy * 0.075, wind, g); if (fine > 0.0 && level < 1.0) { read(uDrift, s1 * 0.31, sx * 0.31, sy * 0.31, vec2(0.97, 0.24), h); h *= fine; }
          vec3 lie = g * mix(0.85, 0.4, level) + h * 0.75 * (1.0 - level);
          if (iceNear > 0.3 && uLite < 0.5 && level < 1.0) { read(uGrain, P * 0.55, sx * 0.55, sy * 0.55, vec2(0.6, 0.8), k); lie += k * (iceNear - 0.3) * 0.9 * (1.0 - level); }
          vec3 snow = mix(vec3(0.7, 0.775, 0.85), vec3(0.85, 0.87, 0.89), smoothstep(0.25, 0.7, mid.r * 0.5 + wide.r * 0.3 + (pack.b - 0.45) * 0.35 + 0.15)) * mix(vec3(0.72, 0.82, 0.93), vec3(1.0), pack.a);
          float rs = 0.86; lie = lie * 1.5 + rut * 1.15;
          // Single crystals that catch the sun.
          if (far < 14.0 && uLite < 0.5) { vec3 c = floor(P * 140.0), f = fract(sin(vec3(dot(c, vec3(12.9, 78.2, 37.7)), dot(c, vec3(39.3, 11.1, 83.2)), dot(c, vec3(73.2, 52.2, 9.1)))) * 43758.5);
            iceSpark = smoothstep(0.993, 1.0, dot(normalize(f - 0.5 + vec3(0.0, 0.35, 0.0)), normalize(V + uSun))) * smoothstep(12.0, 4.0, far) * iceSnow; }
          snow *= mix(vec3(1.0), vec3(0.73, 0.93, 1.05), cave * (1.0 - drowned));
          color = mix(color, snow, iceSnow); iceG = mix(iceG, lie, iceSnow); iceRough = mix(iceRough, rs, iceSnow);
        }
        iceWave = vec3(0.0);
        // Light that the surface of the water bends into moving nets.
        if (drowned > 0.0) { vec2 l = P.xz * 0.16 + P.y * vec2(0.05, 0.08); float a = texture2D(uCups, l + uTime * vec2(0.012, 0.009)).b, b = texture2D(uCups, l.yx * 1.3 - uTime * vec2(0.01, 0.014)).b; iceWave = vec3(0.22, 0.5, 0.48) * pow(max(a, b) * 0.5 + a * b * 0.6, 2.5) * drowned * 0.5; }
        iceThin *= 1.0 - iceSnow * 0.7;
        diffuseColor.rgb *= color * mix(0.72, 1.0, iceAo);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(iceRough + (1.0 - iceNear) * 0.12, 0.06, 1.0);')
      .replace('#include <normal_fragment_maps>', 'normal = leaning(normal, iceG * mix(0.55, 1.0, iceNear));')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += (iceTone * uLook.y * (0.5 + 1.6 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5)) + vec3(0.1, 0.24, 0.31) * iceThin * 0.05) * (1.0 - iceSnow) + iceWave;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= iceAo * (1.0 - 0.38 * clamp(vAir.y, 0.0, 1.0)); reflectedLight.indirectSpecular *= iceAo * iceAo; reflectedLight.directDiffuse *= mix(1.0, iceAo, 0.4); reflectedLight.directSpecular *= iceAo;
        reflectedLight.directDiffuse *= mix(1.0, iceShade, iceSnow); reflectedLight.indirectDiffuse *= mix(1.0, 0.86 + 0.14 * iceShade, iceSnow);
        // Light that goes in on one side comes out on the other, blue: near lamps and at thin edges.
        #if NUM_POINT_LIGHTS > 0
        for (int n = 0; n < NUM_POINT_LIGHTS; n++) { vec3 way = pointLights[n].position + vViewPosition; float d = length(way), wrap = clamp((dot(normal, way / d) + 0.7) / 1.7, 0.0, 1.0); reflectedLight.indirectDiffuse += pointLights[n].color * getDistanceAttenuation(d, pointLights[n].distance, pointLights[n].decay) * wrap * wrap * iceTone * vec3(0.25, 0.75, 1.0) * 0.2 * (1.0 - iceSnow) * iceAo; }
        #endif
        #if NUM_DIR_LIGHTS > 0
        { vec3 to = directionalLights[0].direction; float through = pow(clamp(dot(geometryViewDir, -to) * 0.5 + 0.5, 0.0, 1.0), 3.0) + 0.25; reflectedLight.indirectDiffuse += directionalLights[0].color * iceTone * vec3(0.2, 0.62, 0.8) * through * iceAo * iceAo * (iceThin * 0.16 + 0.09 * uClear) * (1.0 - iceSnow) * (1.0 - clamp(vAir.y, 0.0, 1.0)); }
        #endif
        ${own ? '' : `if (icePolish > 0.0 && uMirrorOn > 0.0 && abs(vP.y - uMirrorHigh) < 0.25) { vec4 m = uMirrorAt * vec4(vP, 1.0); vec2 u = m.xy / m.w + (viewMatrix * vec4(iceG, 0.0)).xy * vec2(0.05, 0.12); float shine = 0.03 + 0.97 * pow(1.0 - max(dot(normal, geometryViewDir), 0.0), 5.0);
          vec3 seen = (texture2D(uMirrorMap, u).rgb * 2.0 + texture2D(uMirrorMap, u + vec2(0.0035, 0.005)).rgb + texture2D(uMirrorMap, u - vec2(0.0035, -0.008)).rgb) * 0.25; reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, min(seen, vec3(6.0)) * (0.1 + shine * 0.9), icePolish); }`}
        reflectedLight.directSpecular += iceSpark * reflectedLight.directDiffuse * 5.0;`);
  };
  return m;
}

/** Up to eight pieces of ice whose edges the water touches: middle x and z, half width and half depth. */
export type Shores = Vector4[];
/** A flat wall that the water mirrors: z, left, right, top. */
export interface WaterLook { opacity?: number; color?: number; shores?: Shores; mirror?: Vector4; mirrorColor?: number; calm?: number; /** How fast red, green and blue are lost with each metre. */ murk?: [number, number, number] }

/** Cold water that ripples and mirrors; `uFreeze` turns it into snow-covered ice. */
export function waterMaterial(noise: Texture, opacity = 1, look: WaterLook = {}): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: look.color ?? 0x0a2c38, roughness: 0.07, metalness: 0, transparent: opacity < 1, opacity, side: DoubleSide, forceSinglePass: true }), shores = [...look.shores ?? []];
  while (shores.length < 8) shores.push(new Vector4(9999, 0, 0, 0));
  const uniforms = { uNoise: { value: noise }, uSlope: { value: slopeOf(noise) }, uCups: { value: reliefs().cups }, uInside: COOKED.inside, uTime: TIDE, uFreeze: { value: 0 }, uShores: { value: shores }, uMirror: { value: look.mirror ?? new Vector4(9999, 0, 0, 0) }, uMirrorColor: { value: new Color(look.mirrorColor ?? 0x5b7f92) }, uCalm: { value: look.calm ?? 1 }, uDay: { value: 1 }, uDepthK: { value: new Vector3(...(look.murk ?? [0.5, 0.17, 0.13])) },
    uMirrorMap: MIRROR.map, uMirrorAt: MIRROR.matrix, uMirrorOn: MIRROR.on, uMirrorHigh: MIRROR.high, uBelow: MIRROR.below, uBelowDepth: MIRROR.depth, uScreen: MIRROR.screen, uBack: MIRROR.back, uSees: MIRROR.sees };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld;').replace('#include <project_vertex>', '#include <project_vertex>\n vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld; uniform sampler2D uNoise, uSlope, uCups, uInside; uniform float uTime, uFreeze, uCalm, uDay; uniform vec4 uShores[8], uMirror; uniform vec3 uMirrorColor, uDepthK; uniform sampler2D uMirrorMap, uBelow, uBelowDepth; uniform mat4 uMirrorAt, uScreen, uBack; uniform float uMirrorOn, uMirrorHigh, uSees; vec3 seaBelow; float seaClear, seaMirror; float froze, foam, seaFar; vec2 seaG;
        vec2 tip(vec2 p) { return 1.004 - texture2D(uSlope, p).rg * 2.0; }${LEAN}`)
      .replace('#include <map_fragment>', `
        vec2 p = vWorld.xz; float t = uTime; seaFar = length(vViewPosition);
        float swell = texture2D(uNoise, p * 0.021 + t * vec2(0.006, 0.004)).r, patchy = texture2D(uNoise, p * 0.009 - t * 0.0012).r;
        vec4 still = texture2D(uNoise, p * 0.03), crack = texture2D(uNoise, p * 0.012 + (textureLod(uNoise, p * 0.03, 4.0).r - 0.5) * 0.12), fine = texture2D(uNoise, p * 0.31 + t * vec2(0.01, -0.007));
        seaMirror = uMirrorOn * step(abs(vWorld.y - uMirrorHigh), 0.06);
        froze = smoothstep(0.0, 0.25, uFreeze * 1.25 - still.r * 0.9);
        float shore = 99.0; vec2 off = vec2(0.0); for (int n = 0; n < 8; n++) { vec2 c = p - uShores[n].xy, d = abs(c) - uShores[n].zw; float l = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); if (l < shore) { shore = l; off = d.x > 0.0 && d.y > 0.0 ? max(d, 0.0) * sign(c) / max(l, 1e-3) : d.x > d.y ? vec2(sign(c.x), 0.0) : vec2(0.0, sign(c.y)); } } float edge = shore;
        shore += (still.r - 0.5) * 1.4 + (fine.r - 0.5) * 0.9;
        // The foot of the ice shines green through the water; slush and small bits gather along the edge.
        float foot = exp(-max(shore, 0.0) * 1.3);
        vec4 lace = texture2D(uInside, p * 0.31 + t * vec2(0.006, 0.004)), lace2 = texture2D(uInside, p.yx * 0.83 - t * 0.009); float net = smoothstep(0.42, 0.72, lace.a * 0.55 + lace2.a * 0.45 + lace.r * 0.2 + lace.b * 0.15);
        foam = smoothstep(0.5, 0.0, shore + sin(t * 0.8 + p.x * 0.7 + p.y) * 0.12) * net * 0.8 + smoothstep(0.6, 0.78, patchy) * smoothstep(0.55, 0.8, lace.a * 0.6 + lace2.a * 0.4) * 0.12;
        // Thin lines of foam where the swell laps at the ice.
        { float lap = edge + (fine.r - 0.5) * 0.5 - 0.1 - 0.09 * sin(t * 0.9 + p.x * 0.4 - p.y * 0.3); foam += (smoothstep(0.07, 0.0, abs(lap)) * 0.7 * (0.3 + net) + smoothstep(0.05, 0.0, abs(lap - 0.42 - still.r * 0.3)) * 0.4 * smoothstep(0.45, 0.6, fine.r)) * uCalm; }
        foam *= (1.0 - smoothstep(18.0, 60.0, seaFar)) * smoothstep(0.3, 0.35, uCalm);
        vec3 deep = diffuseColor.rgb * (0.75 + swell * 0.5) + vec3(0.022, 0.095, 0.1) * foot;
        deep = mix(deep, vec3(0.6, 0.7, 0.76), clamp(foam, 0.0, 1.0) * 0.8);
        vec3 ice = mix(vec3(0.74, 0.8, 0.86), vec3(0.13, 0.24, 0.31), smoothstep(0.4, 0.95, max(crack.g, still.g * 0.5)) * 0.8); ice *= 0.86 + still.r * 0.25;
        diffuseColor.rgb = mix(deep, ice, froze); diffuseColor.a = mix(max(diffuseColor.a, foam), 1.0, froze);
        // Smaller waves drown in the distance, or they would flicker.
        float gust = smoothstep(0.35, 0.65, patchy), n1 = exp(-seaFar * 0.012), n2 = exp(-seaFar * 0.045);
        seaG = (tip(p * vec2(0.021, 0.027) + t * vec2(0.006, 0.004)) * 0.13 + tip(p.yx * vec2(0.071, 0.052) - t * vec2(0.012, 0.016)) * 0.16 * n1 + tip(p * 0.19 + t * vec2(-0.028, 0.021)) * (0.08 + 0.13 * gust) * n1 + tip(p.yx * 0.62 + t * vec2(0.05, 0.06)) * 0.14 * gust * n2) * uCalm;
        // Rings that go out from the ice as it bobs.
        seaG += off * (sin(edge * 7.0 - t * 2.6) + 0.5 * sin(edge * 12.0 - t * 3.7 + still.r * 6.0)) * exp(-max(edge, 0.0) * 0.75) * 0.085 * n2;
        seaG = mix(seaG, tip(p * 0.06) * 0.2 + tip(p * 0.31) * 0.12, froze);
        // What lies below, bent by the waves; colour is lost on the way.
        seaBelow = vec3(0.0); seaClear = 0.0;
        if (gl_FrontFacing && uSees * seaMirror > 0.0) { vec4 s = uScreen * vec4(vWorld, 1.0); vec2 u0 = s.xy / s.w, u = u0 + (viewMatrix * vec4(seaG.x, 0.0, seaG.y, 0.0)).xy * 0.35 / (1.0 + seaFar * 0.12); float z = texture2D(uBelowDepth, u).r; vec4 b = uBack * vec4(u, z, 1.0); b /= b.w;
          if (b.y > vWorld.y + 0.02) { z = texture2D(uBelowDepth, u0).r; b = uBack * vec4(u0, z, 1.0); b /= b.w; u = u0; }
          float thick = z >= 0.99999 ? 99.0 : length(b.xyz - vWorld); vec3 kept = exp(-uDepthK * thick); seaBelow = min(texture2D(uBelow, u).rgb, vec3(4.0)) * kept * (1.0 - froze) * (1.0 - clamp(foam, 0.0, 1.0)); seaClear = kept.g * (1.0 - froze) * (1.0 - clamp(foam, 0.0, 1.0));
          foam += smoothstep(0.16, 0.02, thick) * 0.35 * smoothstep(0.3, 0.35, uCalm) * smoothstep(0.35, 0.6, fine.r) * (1.0 - froze); diffuseColor.rgb *= 1.0 - seaClear; diffuseColor.a = 1.0; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness + foam * 0.7 + min(seaFar * 0.0016, 0.16), 0.8, froze);')
      .replace('#include <emissivemap_fragment>', `// From below the whole sky fits in one bright window; outside it the surface mirrors the deep.
        if (!gl_FrontFacing) totalEmissiveRadiance += mix(vec3(0.01, 0.06, 0.07), vec3(0.5, 0.95, 1.0), smoothstep(0.5, 0.74, abs(dot(normal, normalize(vViewPosition))))) * (0.5 + 0.5 * uDay);`)
      .replace('#include <normal_fragment_maps>', 'normal = leaning(normal, vec3(seaG.x, 0.0, seaG.y) * (gl_FrontFacing ? 1.0 : -1.0));')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { // The ice cliff in the water: what the mirrored line of sight meets.
          vec3 eye = normalize(vViewPosition), back = inverseTransformDirection(reflect(-eye, normal), viewMatrix); float way = (uMirror.x - vWorld.z) / back.z, top = vWorld.y + back.y * way, x = vWorld.x + back.x * way, F = 0.02 + 0.98 * pow(1.0 - max(dot(normal, eye), 0.0), 5.0);
          if (seaMirror > 0.0 && gl_FrontFacing) { vec4 m = uMirrorAt * vec4(vWorld, 1.0); vec2 lean = (viewMatrix * vec4(seaG.x, 0.0, seaG.y, 0.0)).xy; vec2 u = m.xy / m.w + vec2(lean.x * 0.3, abs(lean.y) * 0.5) / (1.0 + seaFar * 0.05); vec3 seen = min(texture2D(uMirrorMap, clamp(u, 0.002, 0.998)).rgb, vec3(8.0)); reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, seen * F, (1.0 - froze) * (1.0 - clamp(foam, 0.0, 1.0) * 0.8)); reflectedLight.indirectDiffuse += seaBelow * (1.0 - F); }
          else {
          float hit = step(0.0, way) * smoothstep(uMirror.w + 1.5, uMirror.w - 1.5, top) * smoothstep(uMirror.y - 2.0, uMirror.y + 1.0, x) * smoothstep(uMirror.z + 2.0, uMirror.z - 1.0, x) * (1.0 - froze);
          float shine = 0.02 + 0.98 * pow(1.0 - max(dot(normal, eye), 0.0), 5.0); vec4 rock = texture2D(uNoise, vec2(x * 0.05, top * 0.03));
          reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, uMirrorColor * (0.55 + rock.r * 0.9) * shine * uDay, hit * 0.9); } }`);
  };
  return m;
}

/** Painted ship's steel: plates with seams and rivets, rust, and snow on what lies in the open. */
export function hullMaterial(noise: Texture): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.6, metalness: 0.35 });
  m.shadowSide = DoubleSide;
  const uniforms = { uNoise: { value: noise } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld; varying vec3 vWorldN;').replace('#include <worldpos_vertex>', WORLD_VERTEX);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld; varying vec3 vWorldN; uniform sampler2D uNoise; float hullSnow, hullRust;')
      .replace('#include <map_fragment>', `
        vec3 q = vWorld, a = abs(vWorldN); vec2 uv = a.y > 0.5 ? q.xz : a.x > 0.5 ? q.zy : q.xy;
        vec4 n1 = texture2D(uNoise, uv * 0.06), n2 = texture2D(uNoise, uv * vec2(0.5, a.y > 0.5 ? 0.5 : 0.09));
        bool room = abs(q.x) < 8.6 && q.z > 13.0 && q.z < 69.0 && q.y < 8.99 || q.y > 16.9 && q.y < 20.6 && abs(q.x) < 6.5 && q.z > 46.5 && q.z < 69.0 || q.y > 8.99 && q.y < 17.0 && q.x > -2.1 && q.x < 6.1 && q.z > 63.9 && q.z < 68.1;
        vec3 paint = room ? mix(vec3(0.2, 0.3, 0.3), vec3(0.56, 0.6, 0.56), step(a.y > 0.5 ? 99.0 : 1.5, mod(q.y - 1.0, 8.0))) : q.y > 9.01 ? vec3(0.72, 0.7, 0.64) : mix(vec3(0.42, 0.075, 0.045), vec3(0.055, 0.075, 0.1), step(4.6, q.y));
        if (a.y > 0.5 && vWorldN.y > 0.0) paint = room ? vec3(0.13, 0.15, 0.155) : vec3(0.1, 0.19, 0.17);
        vec2 plate = vec2(2.0, 1.5), f = fract(uv / plate) * plate, e = min(f, plate - f); float w = fwidth(uv.x) + fwidth(uv.y);
        float seam = 1.0 - smoothstep(0.012, 0.025 + w, min(e.x, e.y));
        vec2 r = abs(fract(uv / 0.25) - 0.5) * 0.25; float rivet = (1.0 - smoothstep(0.016, 0.026, length(r))) * step(min(e.x, e.y), 0.11) * (1.0 - smoothstep(0.01, 0.05, w));
        hullRust = smoothstep(0.56, 0.78, n1.r * 0.55 + n2.r * 0.55 + seam * 0.1);
        hullSnow = room ? 0.0 : smoothstep(0.62, 0.9, vWorldN.y) * smoothstep(0.3, 0.62, n1.r + n2.r * 0.25);
        paint = mix(paint * (0.8 + n1.r * 0.4), vec3(0.27, 0.105, 0.045) * (0.6 + n2.r), hullRust * 0.85);
        paint *= 1.0 - seam * 0.55; paint += rivet * 0.08;
        diffuseColor.rgb = mix(paint, vec3(0.66, 0.74, 0.82), hullSnow);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.42, 0.85, hullRust), 0.95, hullSnow);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * (1.0 - hullSnow) * (1.0 - hullRust);');
  };
  return m;
}
