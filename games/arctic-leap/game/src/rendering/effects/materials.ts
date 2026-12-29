import { DoubleSide, ShaderMaterial, Vector4, type IUniform, type Texture } from 'three';
import { DAYLIGHT, dimmed, type LightProfile } from '../light';
import { WATER_SURFACE_GLSL } from '../water-surface';
import { Vector2 } from 'three';

/** Shared by all effects, so one assignment moves them all. */
export interface EffectUniforms extends Record<string, IUniform> {
  uTime: IUniform<number>;
  uWaterOrigin: IUniform<Vector2>;
  /** Drawn pixels in the height of the view, which keeps distant specks from flickering. */
  uPixels: IUniform<number>;
  uSprites: IUniform<Texture>;
}

const v = (n: { toArray(): number[] }) => `vec3(${n.toArray().slice(0, 3).map((x) => x.toFixed(4)).join(', ')})`;

const lightGlsl = (light: LightProfile) => /* glsl */ `
/** What a white, evenly scattering speck returns under this sun and sky. */
const vec3 WHITE = ${v(light.sun.color)} * 0.50 + vec3(0.20, 0.28, 0.38)${dimmed(light)};
vec3 haze(vec3 color, float distance) { return mix(color, ${v(light.haze)}, smoothstep(40.0, 420.0, distance)); }`;

const WIND = 'const vec3 WIND = vec3(0.45, 0.0, 0.18);';

const make = (uniforms: Record<string, IUniform>, vertexShader: string, fragmentShader: string, defines = {}) =>
  new ShaderMaterial({ uniforms, vertexShader, fragmentShader, defines, transparent: true, depthWrite: false, side: DoubleSide });

export const DROP = 0, SNOW = 1, POWDER = 2, SPRAY = 3, BREATH = 4;

/** Drops, snow and vapour in the air. from: place, birth. go: velocity, life. look: size at the start and end, kind, opacity. more: ground height, drag, turn. */
export const airMaterial = (uniforms: EffectUniforms, light: LightProfile = DAYLIGHT) => make(uniforms, /* glsl */ `
${WIND}
${WATER_SURFACE_GLSL}
uniform float uPixels;
uniform vec2 uWaterOrigin;
attribute vec4 from, go, look, more;
varying vec2 vUv;
varying float vAlpha, vKind, vLit, vHigh, vDistance;
varying vec2 vTorn; // place in the pattern that tears spray, and how far it is torn
void main() {
  float age = uTime - from.w, u = age / max(go.w, 1e-4), k = more.y;
  vKind = look.z;
  vTorn = vec2(more.z, u);
  vUv = uv;
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  if (age < 0.0 || u >= 1.0) return;
  // Exact flight with air resistance: heavy drops keep going, powder stops and hangs. Breath is warm and rises.
  float fall = vKind > 3.5 ? -0.5 : 9.81, slow = (1.0 - exp(-k * age)) / k;
  vec3 end = WIND - vec3(0.0, fall / k, 0.0);
  vec3 at = from.xyz + (go.xyz - end) * slow + end * age, velocity = (go.xyz - end) * exp(-k * age) + end;
  float grown = 1.0 - (1.0 - u) * (1.0 - u), size = mix(look.x, look.y, grown);
  vAlpha = look.w * (vKind < 0.5 ? 1.0 - smoothstep(0.7, 1.0, u) : (1.0 - u * u) * smoothstep(0.0, vKind > 3.5 ? 0.2 : 0.04, u));
  // Clip water particles against the cosmetic surface, never the ice/snow particles.
  float ground = more.x;
  if ((vKind < 0.5 || (vKind > 2.5 && vKind < 3.5)) && ground == 0.0) ground = waterSurface(at.xz, uWaterOrigin);
  vAlpha *= smoothstep(-0.03, 0.02, at.y - ground);
  vec4 view = viewMatrix * vec4(at, 1.0);
  vDistance = -view.z;
  // Never thinner than a pixel and a half: fainter instead.
  float least = 1.5 * vDistance * 2.0 / (projectionMatrix[1][1] * uPixels), wide = max(size, least);
  vAlpha *= size / wide;
  vLit = position.x * sin(more.z) + position.y * cos(more.z) + 0.5;
  vec2 along = vec2(cos(more.z), sin(more.z)), corner = position.xy * wide;
  if (vKind < 0.5) {
    // Drops are drawn out along their path, as a camera would see them.
    vec2 path = (viewMatrix * vec4(velocity, 0.0)).xy;
    float speed = length(path);
    if (speed > 0.05) along = path / speed;
    corner.x += position.x * speed * 0.016;
  }
  // Spray is a sheet of water flung along its path.
  else if (vKind > 2.5 && vKind < 3.5) {
    vec2 path = (viewMatrix * vec4(velocity, 0.0)).xy;
    float speed = length(path);
    if (speed > 0.05) along = path / speed;
    corner.x += position.x * speed * 0.05;
  }
  vec2 off = along * corner.x + vec2(-along.y, along.x) * corner.y;
  view.xy += off;
  vHigh = at.y + dot(viewMatrix[1].xy, off) - ground;
  gl_Position = projectionMatrix * view;
}`, /* glsl */ `
${lightGlsl(light)}
uniform sampler2D uSprites;
varying vec2 vUv;
varying float vAlpha, vKind, vLit, vHigh, vDistance;
varying vec2 vTorn; // place in the pattern that tears spray, and how far it is torn
void main() {
  vec4 t = texture2D(uSprites, vUv);
  float shape = vKind < 1.5 ? t.r : t.g;
  // The upper side of a drop or clump faces the light.
  vec3 color = WHITE * 0.95;
  if (vKind < 0.5) color *= vec3(0.92, 0.98, 1.0) * (0.85 + 0.25 * vUv.y);
  // Snow in the air is seen against snow, so its shaded side has to show.
  else if (vKind < 1.5) color = mix(vec3(0.42, 0.60, 0.86)${dimmed(light)}, WHITE, smoothstep(0.35, 0.85, vLit));
  else if (vKind < 2.5) color = mix(vec3(0.62, 0.80, 1.02)${dimmed(light)}, WHITE, 0.7 * smoothstep(0.35, 0.95, vLit));
  else if (vKind < 3.5) color = WHITE * vec3(0.90, 1.0, 1.06) * (0.92 + 0.18 * vLit);
  if (vKind > 2.5 && vKind < 3.5) {
    // It tears into threads and drops on its way, instead of thinning out like smoke.
    float web = texture2D(uSprites, vUv * vec2(0.55, 1.3) + vTorn.x).b, torn = mix(0.30, 0.62, vTorn.y);
    shape *= smoothstep(torn - 0.10, torn + 0.10, web + 0.22 * shape);
  }
  float alpha = shape * vAlpha;
  // Large soft puffs fade out where they meet the ground, instead of being cut by it.
  if (vKind > 1.5) alpha *= smoothstep(0.0, 0.14, vHigh);
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(haze(color, vDistance), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`);

/** Pieces of foam lying on the water. from: place, birth. go: drift, life. look: size, turn, place in the pattern, opacity. */
export const foamMaterial = (uniforms: EffectUniforms, light: LightProfile = DAYLIGHT) => make(uniforms, /* glsl */ `
${WATER_SURFACE_GLSL}
uniform vec2 uWaterOrigin;
attribute vec4 from, go, look;
varying vec2 vUv, vPattern;
varying float vAge, vAlpha, vDistance;
void main() {
  float age = uTime - from.w;
  vAge = age / max(go.w, 1e-4);
  vAlpha = look.w;
  vUv = uv * 2.0 - 1.0;
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  if (age < 0.0 || vAge >= 1.0) return;
  float slow = (1.0 - exp(-2.2 * age)) / 2.2, c = cos(look.y), s = sin(look.y), size = look.x * (0.55 + 0.45 * sqrt(vAge));
  // go.y is an optional longitudinal aspect; ordinary splash foam stores zero.
  vec2 corner = position.xy * size * vec2(1.0, max(1.0, go.y));
  vec3 drift = vec3(go.x, 0.0, go.z);
  vec3 at = from.xyz + drift * slow + vec3(c * corner.x - s * corner.y, 0.0, s * corner.x + c * corner.y);
  // Displace each corner so the patch follows the same swell as the ocean.
  at.y += waterSurface(at.xz, uWaterOrigin);
  vPattern = look.z * vec2(1.0, 1.7) + position.xy * look.x * 0.75;
  vec4 view = viewMatrix * vec4(at, 1.0);
  vDistance = -view.z;
  gl_Position = projectionMatrix * view;
}`, /* glsl */ `
${lightGlsl(light)}
uniform sampler2D uSprites;
varying vec2 vUv, vPattern;
varying float vAge, vAlpha, vDistance;
void main() {
  // The pattern is eaten away from the outside and with age, so there is never an outline.
  float net = texture2D(uSprites, vPattern).b * 0.65 + texture2D(uSprites, vPattern * 2.7 + 0.3).b * 0.35;
  float r = length(vUv), gone = 0.40 + 0.34 * r * r + 0.42 * vAge * vAge;
  float alpha = smoothstep(gone, gone + 0.16, net) * smoothstep(1.0, 0.6, r) * smoothstep(1.0, 0.7, vAge) * smoothstep(0.0, 0.06, vAge) * vAlpha;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(haze(vec3(1.00, 1.18, 1.30)${dimmed(light)}, vDistance), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`);

/** Paw prints that ride on their floe. from: place on the floe, birth. go: floe, length, turn, life. look: opacity, width, mirrored. */
export const printMaterial = (uniforms: EffectUniforms, floes: Vector4[], light: LightProfile = DAYLIGHT) => make({ ...uniforms, uFloes: { value: floes } }, /* glsl */ `
uniform float uTime;
uniform vec4 uFloes[FLOES];
attribute vec4 from, go, look;
varying vec2 vUv, vSun;
varying float vAlpha, vDistance;
vec2 ride(vec4 floe, vec2 p) { return vec2(p.x * floe.z + p.y * floe.w, -p.x * floe.w + p.y * floe.z); }
void main() {
  float age = uTime - from.w, u = age / max(go.w, 1e-4), c = cos(go.z), s = sin(go.z);
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  if (age < 0.0 || u >= 1.0) return;
  vAlpha = look.x * (1.0 - smoothstep(0.45, 1.0, u)) * smoothstep(0.0, 0.1, age);
  // The plane's y points along the paw.
  vUv = vec2(position.x * look.z, position.y) + 0.5;
  vec2 corner = position.xy * vec2(look.y, go.y);
  vec4 floe = uFloes[int(go.x + 0.5)];
  vec2 turned = ride(floe, vec2(corner.x * c + corner.y * s, -corner.x * s + corner.y * c)), at = floe.xy + ride(floe, from.xz) + turned;
  // Direction of the sun across the print, for a dark near side and a bright far side.
  vec2 sun = ${`vec2(${light.sun.direction.x.toFixed(4)}, ${light.sun.direction.z.toFixed(4)})`}, across = ride(floe, vec2(c, -s)), forward = ride(floe, vec2(s, c));
  vSun = vec2(dot(sun, across) * look.z, dot(sun, forward));
  vec4 view = viewMatrix * vec4(at.x, from.y, at.y, 1.0);
  vDistance = -view.z;
  gl_Position = projectionMatrix * view;
  // Lies on snow that is not perfectly flat: compare depth as if a little closer to the eye.
  vec4 closer = projectionMatrix * (view * vec4(vec3(1.0 - 0.07 / max(vDistance, 0.5)), 1.0));
  gl_Position.z = closer.z / closer.w * gl_Position.w;
}`, /* glsl */ `
${lightGlsl(light)}
uniform sampler2D uSprites;
varying vec2 vUv, vSun;
varying float vAlpha, vDistance;
void main() {
  float deep = texture2D(uSprites, vUv).a, slope = texture2D(uSprites, vUv - vSun * 0.08).a - texture2D(uSprites, vUv + vSun * 0.08).a;
  // The wall nearest the sun lies in shade; the opposite wall catches it. The bottom gets less of the sky.
  float shade = clamp(deep * 0.62 - slope * 0.8, 0.0, 1.0), lit = clamp(slope * 1.1 - deep * 0.25, 0.0, 1.0), alpha = min(1.0, shade + lit) * vAlpha;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(haze(mix(vec3(0.26, 0.43, 0.70)${dimmed(light)}, WHITE * 1.12, lit / max(shade + lit, 1e-3)), vDistance), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`, { FLOES: floes.length });

/** Snow falling through a box ahead of the camera. `from` is a place in the box and a size. */
export const snowfallMaterial = (uniforms: EffectUniforms, light: LightProfile = DAYLIGHT) => make({ ...uniforms, uSnowGust: { value: new Vector2() } }, /* glsl */ `
${WIND}
const vec3 BOX = vec3(17.0, 7.0, 17.0);
uniform float uTime, uPixels;
uniform vec2 uSnowGust;
attribute vec4 from;
varying vec2 vUv;
varying float vAlpha, vDistance;
void main() {
  float own = fract(from.x * 7.31 + from.z * 3.17), size = from.w;
  vec3 drift = WIND * (0.8 + 0.6 * own) - vec3(0.0, 0.55 + 0.5 * own, 0.0);
  vec3 sway = 0.22 * vec3(sin(uTime * (0.7 + own) + own * 40.0), 0.0, cos(uTime * (0.9 - 0.4 * own) + own * 17.0));
  // The box lies ahead of the eye, where the flakes are seen.
  vec2 ahead = -vec2(viewMatrix[0].z, viewMatrix[2].z);
  vec3 center = cameraPosition + vec3(ahead.x * 6.0, -0.5, ahead.y * 6.0);
  vec3 gust = vec3(uSnowGust.x, 0.0, uSnowGust.y) * (0.85 + 0.30 * own);
  vec3 off = mod(from.xyz * BOX + drift * uTime + sway + gust - center, BOX) - 0.5 * BOX, at = center + off;
  float away = distance(at, cameraPosition);
  vUv = uv;
  // Faint at the walls of the box, where flakes jump to the other side, and gone before they reach the lens or the water.
  vec3 edge = smoothstep(vec3(0.5), vec3(0.40), abs(off) / BOX);
  vAlpha = 0.95 * edge.x * edge.y * edge.z * smoothstep(2.0, 3.6, away) * smoothstep(0.0, 0.3, at.y);
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  if (vAlpha <= 0.0) return;
  vec4 view = viewMatrix * vec4(at, 1.0);
  vDistance = -view.z;
  float least = 2.6 * vDistance * 2.0 / (projectionMatrix[1][1] * uPixels), wide = max(size, least);
  vAlpha *= max(size / wide, 0.75);
  view.xy += position.xy * wide;
  gl_Position = projectionMatrix * view;
}`, /* glsl */ `
${lightGlsl(light)}
uniform sampler2D uSprites;
varying vec2 vUv;
varying float vAlpha, vDistance;
void main() {
  float alpha = texture2D(uSprites, vUv).r * vAlpha;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(haze(WHITE, vDistance), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`);
