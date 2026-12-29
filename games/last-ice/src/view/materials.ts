import { Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, RGBAFormat, type Texture } from 'three';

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
  const t = noise.clone(); t.image = { data: out, width: size, height: size }; t.needsUpdate = true;
  return t;
}
const slopes = new WeakMap<Texture, Texture>();
const slopeOf = (noise: Texture) => { let t = slopes.get(noise); if (!t) slopes.set(noise, t = slopeTexture(noise)); return t; };

const WORLD_VERTEX = '#include <worldpos_vertex>\n vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vWorldN = normalize(mat3(modelMatrix) * objectNormal);';
/** Tilts a normal in view space against a slope given in the world. */
const TILT = 'vec3 tilted(vec3 n, vec3 g) { vec3 v = (viewMatrix * vec4(g, 0.0)).xyz; return normalize(n - (v - dot(v, n) * n)); }';

/** Ice where it is steep, snow where it is flat, from the position in the world; needs no texture coordinates. */
export function iceMaterial(noise: Texture, look: { snow?: number; deep?: number; light?: number; glow?: number; frost?: number } = {}): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.5, metalness: 0 });
  m.shadowSide = DoubleSide;
  const uniforms = {
    uNoise: { value: noise }, uSlope: { value: slopeOf(noise) }, uSnow: { value: look.snow ?? 1 }, uGlow: { value: look.glow ?? 0.05 },
    uDeep: { value: new Color(look.deep ?? 0x1c5f86) }, uLight: { value: new Color(look.light ?? 0xa9d8e6) },
  };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld; varying vec3 vWorldN;').replace('#include <worldpos_vertex>', WORLD_VERTEX);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld; varying vec3 vWorldN; uniform sampler2D uNoise, uSlope; uniform float uSnow, uGlow; uniform vec3 uDeep, uLight; float iceSnow; vec3 iceTone, iceW;
        vec4 tri(vec3 p, vec3 w) { return texture2D(uNoise, p.zy) * w.x + texture2D(uNoise, p.xz) * w.y + texture2D(uNoise, p.xy) * w.z; }
        vec3 slope(vec3 p, vec3 w) { vec2 a = texture2D(uSlope, p.zy).rg * 2.0 - 1.004, b = texture2D(uSlope, p.xz).rg * 2.0 - 1.004, c = texture2D(uSlope, p.xy).rg * 2.0 - 1.004; return vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z; }${TILT}`)
      .replace('#include <map_fragment>', `
        vec3 wn = normalize(vWorldN), w = pow(abs(wn), vec3(4.0)); w /= w.x + w.y + w.z; iceW = w;
        vec4 big = tri(vWorld * vec3(0.045, 0.07, 0.045), w), mid = tri(vWorld * 0.13, w);
        float strata = 0.5 + 0.5 * sin(vWorld.y * 2.6 + big.r * 16.0 + mid.r * 3.0);
        float tone = smoothstep(0.28, 0.78, big.r * 0.68 + mid.r * 0.2 + strata * 0.14);
        iceTone = mix(uDeep, uLight, tone);
        iceTone = mix(iceTone, uLight * 1.15, max(big.g * 0.7, mid.g * 0.22) * 0.6);
        iceSnow = uSnow * smoothstep(0.42, 0.78, wn.y + (mid.r - 0.5) * 0.7);
        vec3 snow = mix(vec3(0.56, 0.68, 0.8), vec3(0.8, 0.85, 0.9), 0.2 + mid.r);
        diffuseColor.rgb *= mix(iceTone, snow, iceSnow);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.24 + mid.r * 0.4, 0.92, iceSnow);')
      .replace('#include <normal_fragment_maps>', 'normal = tilted(normal, (slope(vWorld * 0.13, iceW) * mix(1.0, 0.6, iceSnow) + slope(vWorld * 0.71, iceW) * mix(0.42, 0.34, iceSnow)) * exp(-length(vViewPosition) * 0.016));')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += iceTone * uGlow * (1.0 - iceSnow) * (0.6 + pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0));');
  };
  return m;
}

/** Water that ripples; `uFreeze` turns it into snow-covered ice. */
export function waterMaterial(noise: Texture, opacity = 1): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0x0b3346, roughness: 0.08, metalness: 0, transparent: opacity < 1, opacity, side: DoubleSide });
  const uniforms = { uNoise: { value: noise }, uSlope: { value: slopeOf(noise) }, uTime: { value: 0 }, uFreeze: { value: 0 } };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld; uniform sampler2D uNoise, uSlope; uniform float uTime, uFreeze; float froze; vec2 seaG;
        vec2 lean(vec2 p) { return texture2D(uSlope, p).rg * 2.0 - 1.004; }${TILT}`)
      .replace('#include <map_fragment>', `
        vec2 p = vWorld.xz;
        float a = texture2D(uNoise, p * 0.021 + uTime * vec2(0.006, 0.004)).r, b = texture2D(uNoise, p * 0.067 - uTime * vec2(0.011, 0.015)).r;
        vec4 still = texture2D(uNoise, p * 0.03), crack = texture2D(uNoise, p * 0.012);
        froze = smoothstep(0.0, 0.25, uFreeze * 1.25 - still.r * 0.9 + 0.0);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.6 + a * 0.6 + b * 0.4), mix(vec3(0.78, 0.88, 0.95), vec3(0.3, 0.6, 0.72), max(crack.g, still.g * 0.5) * 0.8), froze);
        seaG = mix(lean(p * 0.021 + uTime * vec2(0.006, 0.004)) * 0.16 + lean(p * 0.067 - uTime * vec2(0.011, 0.015)) * 0.2 + lean(p * 0.23 + uTime * vec2(-0.03, 0.02)) * 0.16, lean(p * 0.06) * 0.3, froze);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.7, froze);')
      .replace('#include <normal_fragment_maps>', 'normal = tilted(normal, vec3(seaG.x, 0.0, seaG.y));');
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
