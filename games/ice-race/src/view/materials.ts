/** Ice and noise as in Last Ice. */
import { Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, RGBAFormat, Vector4, type Texture } from 'three';
import { LASTS, WAVE } from '../sim/calving.ts';

/** The waves of falling ice, as in the rules: `uFalls` holds place, seconds since the impact and height of up to six. */
export const SWELL = { uFalls: { value: Array.from({ length: 6 }, () => new Vector4(0, 0, -1, 0)) } };
const SWELL_CODE = `uniform vec4 uFalls[6];
  vec3 swell(vec2 p, float room) {
    vec3 w = vec3(0.0);
    for (int n = 0; n < 6; n++) {
      vec4 f = uFalls[n]; if (f.z <= 0.0) continue;
      vec2 d = p - f.xy; float r = length(d), u = r - ${WAVE.speed.toFixed(1)} * f.z; if (abs(u) > ${(WAVE.wide * 2.6).toFixed(1)}) continue;
      float size = f.w * exp(-f.z / ${WAVE.fade.toFixed(1)}) * min(1.0, (${LASTS.toFixed(1)} - f.z) / 1.5) * min(1.0, f.z * 1.8) * exp(-u * u / ${(WAVE.wide ** 2).toFixed(1)}) / sqrt(1.0 + r / ${WAVE.spread.toFixed(1)});
      w.x += size * cos(${WAVE.tight} * u); w.yz += d / max(r, 0.5) * size * (-2.0 * u / ${(WAVE.wide ** 2).toFixed(1)} * cos(${WAVE.tight} * u) - ${WAVE.tight} * sin(${WAVE.tight} * u));
    }
    return w * mix(${WAVE.edge}, 1.0, smoothstep(0.0, ${WAVE.shoal.toFixed(1)}, room));
  }`;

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

// Three's transformedNormal already applies the inverse-scale instance and model normal transforms.
// Rotate it from view space to world space so tall instanced cliffs do not collect snow on vertical faces.
const WORLD_VERTEX = `#include <worldpos_vertex>
#ifdef USE_INSTANCING
 vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vWorldN = normalize(transformedNormal * mat3(viewMatrix));
#else
 vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vWorldN = normalize(transformedNormal * mat3(viewMatrix));
#endif`;
/** Tilts a normal in view space against a slope given in the world. */
const TILT = 'vec3 tilted(vec3 n, vec3 g) { vec3 v = (viewMatrix * vec4(g, 0.0)).xyz; return normalize(n - (v - dot(v, n) * n)); }';

/** Ice where it is steep, snow where it is flat, from the position in the world; needs no texture coordinates. */
export function iceMaterial(noise: Texture, look: { snow?: number; deep?: number; light?: number; glow?: number; /** Least roughness where there is no snow. */ rough?: number; /** Below 1 for things far away and large. */ scale?: number; /** Loose ice that the waves lift. */ floats?: boolean; /** Ground without snow where the attribute `bare` is above zero. */ bare?: boolean; /** Distinct surface character for rock and glacial ice; other ice keeps its existing look. */ geology?: 'rock' | 'glacier' } = {}): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.5, metalness: 0 });
  m.shadowSide = DoubleSide;
  // Without this, three.js takes all kinds of ice for the same program.
  m.customProgramCacheKey = () => `ice ${look.floats ?? false} ${look.bare ?? false} ${look.geology ?? 'ice'}`;
  const uniforms = {
    uNoise: { value: noise }, uSlope: { value: slopeOf(noise) }, uSnow: { value: look.snow ?? 1 }, uGlow: { value: look.glow ?? 0.05 }, uRough: { value: look.rough ?? 0.24 }, uScale: { value: look.scale ?? 1 },
    uDeep: { value: new Color(look.deep ?? 0x1c5f86) }, uLight: { value: new Color(look.light ?? 0xa9d8e6) },
  };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld; varying vec3 vWorldN;').replace('#include <worldpos_vertex>', WORLD_VERTEX);
    if (look.floats) {
      s.uniforms.uFalls = SWELL.uFalls;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SWELL_CODE}`).replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += swell((instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz, 1.2).x / length(instanceMatrix[1].xyz);');
    }
    if (look.bare) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float bare; varying float vBare;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vBare = bare;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${look.bare ? 'varying float vBare;' : ''} float iceBare = 0.0; varying vec3 vWorld; varying vec3 vWorldN; uniform sampler2D uNoise, uSlope; uniform float uSnow, uGlow, uRough, uScale; uniform vec3 uDeep, uLight; float iceSnow; vec3 iceTone, iceW;
        vec4 tri(vec3 p, vec3 w) { return texture2D(uNoise, p.zy) * w.x + texture2D(uNoise, p.xz) * w.y + texture2D(uNoise, p.xy) * w.z; }
        vec3 slope(vec3 p, vec3 w) { vec2 a = texture2D(uSlope, p.zy).rg * 2.0 - 1.004, b = texture2D(uSlope, p.xz).rg * 2.0 - 1.004, c = texture2D(uSlope, p.xy).rg * 2.0 - 1.004; return vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z; }${TILT}`)
      .replace('#include <map_fragment>', `
        vec3 wn = normalize(vWorldN), w = pow(abs(wn), vec3(4.0)); w /= w.x + w.y + w.z; iceW = w;
        vec4 big = tri(vWorld * vec3(0.045, 0.07, 0.045) * uScale, w), mid = tri(vWorld * 0.13 * uScale, w);
        float strata = 0.5 + 0.5 * sin(vWorld.y * 2.6 * uScale + big.r * 16.0 + mid.r * 3.0);
        float tone = smoothstep(0.28, 0.78, big.r * 0.68 + mid.r * 0.2 + strata * 0.14);
        iceTone = mix(uDeep, uLight, tone);
        iceTone = mix(iceTone, uLight * 1.15, max(big.g * 0.7, mid.g * 0.22) * 0.6);
        iceSnow = uSnow * smoothstep(0.42, 0.78, wn.y + (mid.r - 0.5) * 0.7);
        vec3 snow = mix(vec3(0.56, 0.68, 0.8), vec3(0.8, 0.85, 0.9), 0.2 + mid.r);
        ${look.geology === 'glacier' ? `
        // Stretched vertical ice grain, darker narrow crevasses, and pale compressed layers.
        vec4 flow = tri(vWorld * vec3(0.19, 0.025, 0.19) * uScale, w);
        vec4 layers = tri(vWorld * vec3(0.018, 0.22, 0.018) * uScale, w);
        float veins = smoothstep(0.55, 0.82, flow.g) * (0.25 + 0.75 * mid.r);
        float bands = smoothstep(0.37, 0.7, layers.r + (big.r - 0.5) * 0.22);
        iceTone = mix(uDeep, uLight, clamp(0.28 + 0.43 * flow.r + 0.27 * bands, 0.0, 1.0));
        iceTone *= 1.0 - 0.32 * veins;
        iceTone = mix(iceTone, uLight * 1.06, 0.15 * layers.g);
        iceSnow = uSnow * smoothstep(0.48, 0.83, wn.y + (mid.r - 0.5) * 0.35);
        ` : look.geology === 'rock' ? `
        // Low-chroma weathered rock with horizontal mineral bands and snow on actual ledges.
        vec4 beds = tri(vWorld * vec3(0.055, 0.22, 0.055) * uScale, w);
        float mineral = smoothstep(0.25, 0.8, 0.65 * big.r + 0.35 * beds.r);
        iceTone = mix(uDeep, uLight, mineral) * (0.88 + 0.24 * mid.r);
        iceTone *= 1.0 - 0.18 * smoothstep(0.65, 0.95, beds.g);
        iceSnow = uSnow * smoothstep(0.48, 0.78, wn.y + (mid.r - 0.5) * 0.3);
        ` : ''}
        ${look.bare ? `// Gravel with ochre and rust-red plants, and snow left in the hollows.
        iceBare = smoothstep(0.0, 0.16, vBare - 0.24 - mid.r * 0.6 - big.r * 0.35); vec4 grit = texture2D(uNoise, vWorld.xz * 0.6);
        vec3 earth = mix(vec3(0.075, 0.07, 0.066), vec3(0.2, 0.185, 0.17), grit.r); earth = mix(earth, mix(vec3(0.3, 0.17, 0.045), vec3(0.24, 0.075, 0.035), smoothstep(0.4, 0.65, big.g + (grit.g - 0.5) * 0.4)) * (0.5 + grit.r * 0.9), smoothstep(0.45, 0.62, mid.g * 0.5 + big.r * 0.6) * smoothstep(0.5, 1.1, vWorld.y));
        snow = mix(snow, earth, iceBare); iceTone = mix(iceTone, earth, iceBare); iceSnow = max(iceSnow, iceBare);` : ''}
        diffuseColor.rgb *= mix(iceTone, snow, iceSnow);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(uRough + mid.r * 0.4, 0.92, iceSnow);')
      .replace('#include <normal_fragment_maps>', `normal = tilted(normal, (slope(vWorld * 0.13 * uScale, iceW) * mix(${look.geology === 'glacier' ? '0.48' : look.geology === 'rock' ? '0.72' : '1.0'}, 0.6, iceSnow) + slope(vWorld * 0.71 * uScale, iceW) * mix(0.42, 0.34, iceSnow)) * exp(-length(vViewPosition) * 0.016 * uScale * uScale));`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += iceTone * uGlow * (1.0 - iceSnow) * (0.6 + pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0));');
  };
  return m;
}

/** A map of how far the ice is, for the water: 0 at the ice, 1 at `far` metres or more. Red counts all ice, green only the banks. */
export interface Shore { map: Texture; /** Corner and size of the map in the world. */ x: number; z: number; w: number; h: number; far: number }

/** Open water that ripples and mirrors the sky. Near ice it is clear and turquoise, with foam that laps at the edge. */
export function waterMaterial(noise: Texture, shore: Shore): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0x0d3f56, roughness: 0.12, metalness: 0 });
  const uniforms = { uNoise: { value: noise }, uSlope: { value: slopeOf(noise) }, uTime: { value: 0 }, uShore: { value: shore.map }, uArea: { value: new Vector4(shore.x, shore.z, shore.w, shore.h) }, uFar: { value: shore.far }, uFalls: SWELL.uFalls };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    const room = `float roomAt(vec2 p) { vec2 at = (p - uArea.xy) / uArea.zw; return at.x > 0.0 && at.y > 0.0 && at.x < 1.0 && at.y < 1.0 ? texture2D(uShore, at).g * uFar : uFar; }`;
    // The water lies flat in the model, so its height is z there.
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWorld; uniform sampler2D uShore; uniform vec4 uArea; uniform float uFar;\n${SWELL_CODE}\n${room}`).replace('#include <begin_vertex>', '#include <begin_vertex>\n { vec2 p = (modelMatrix * vec4(position, 1.0)).xz; transformed.z += swell(p, roomAt(p)).x; }').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld; uniform sampler2D uNoise, uSlope, uShore; uniform float uTime, uFar; uniform vec4 uArea; float foam; vec3 wave;
        vec2 lean(vec2 p) { return texture2D(uSlope, p).rg * 2.0 - 1.004; }${TILT}\n${SWELL_CODE}\n${room}`)
      .replace('#include <map_fragment>', `
        vec2 p = vWorld.xz; float a = texture2D(uNoise, p * 0.021 + uTime * vec2(0.006, 0.004)).r, b = texture2D(uNoise, p * 0.067 - uTime * vec2(0.011, 0.015)).r;
        diffuseColor.rgb *= 0.6 + a * 0.6 + b * 0.4;
        vec2 at = (p - uArea.xy) / uArea.zw; float ice = all(greaterThan(at, vec2(0.0))) && all(lessThan(at, vec2(1.0))) ? texture2D(uShore, at).r * uFar : uFar;
        float fine = texture2D(uNoise, p * 0.31 + uTime * vec2(0.012, -0.009)).r, lap = 0.75 + 0.35 * sin(uTime * 1.1 + a * 14.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.36, 0.43) * (0.75 + b * 0.5), pow(1.0 - smoothstep(0.0, uFar, ice), 1.6) * 0.85);
        foam = smoothstep(0.34, 0.62, fine + 0.42 * (1.0 - ice / lap)) * (1.0 - smoothstep(lap * 0.7, lap * 1.7, ice));
        foam = max(foam, smoothstep(0.6, 0.72, fine) * smoothstep(0.52, 0.66, a) * 0.3 * (1.0 - smoothstep(1.0, uFar, ice)));
        // Falling ice: green light through the crests, white tops, and churned water where it went in.
        wave = swell(p, roomAt(p)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.34, 0.4), clamp(wave.x * 0.55, 0.0, 0.7));
        foam = max(foam, smoothstep(0.25, 0.6, fine + 0.4 * (smoothstep(0.35, 1.5, wave.x) - 0.75)) * smoothstep(0.35, 1.1, wave.x));
        for (int n = 0; n < 6; n++) { vec4 f = uFalls[n]; if (f.z <= 0.0) continue; float d = length(p - f.xy) / (3.0 + 7.0 * (1.0 - exp(-f.z * 0.9))); foam = max(foam, smoothstep(0.22, 0.6, fine + 0.55 * (1.0 - d) - f.z * 0.055) * (1.0 - smoothstep(0.8, 1.15, d)) * (1.0 - smoothstep(4.5, 7.5, f.z))); }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.93, 0.96), foam * 0.85);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.9, foam);')
      .replace('#include <normal_fragment_maps>', `
        vec2 g = lean(p * 0.021 + uTime * vec2(0.006, 0.004)) * 0.2 + lean(p * 0.067 - uTime * vec2(0.011, 0.015)) * 0.26 + lean(p * 0.23 + uTime * vec2(-0.03, 0.02)) * 0.2;
        g *= 1.0 / (1.0 + length(vViewPosition) * 0.012);
        normal = tilted(normal, vec3(g.x + wave.y, 0.0, g.y + wave.z));`);
  };
  return m;
}
