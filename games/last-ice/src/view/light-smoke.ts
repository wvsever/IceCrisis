import { AdditiveBlending, CustomBlending, DynamicDrawUsage, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, NoToneMapping, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, WebGLRenderTarget, type Color, type Texture, type WebGLRenderer } from 'three';
import type { V3 } from '../sim/solid';
import { LAMPS, SHARE } from './light-shade';
import { uniform, uniformArray } from './tsl';
const LIGHT_SHARE = '', SOFT = '', SUN_TILE = '';
import { Step } from './light-screen';

/** Frames across the picture of smoke: each pair of rows is one cloud that swells, curls and thins out. */
const ACROSS = 8, SIZE = 1024;
const VALUE = /* glsl */`
float hash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.27, 0.43)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float value(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`;
let kept: Texture | undefined;
/** Clouds of vapour, worked out once on the graphics card: RG the way the surface faces, B how deep inside the cloud its light is lost, A how dense. */
export function smokeAtlas(renderer: WebGLRenderer): Texture {
  if (kept) return kept;
  const tone = renderer.toneMapping; renderer.toneMapping = NoToneMapping;
  const make = () => new WebGLRenderTarget(SIZE, SIZE, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }), a = make(), b = make();
  // First how dense and how near the cloud is, marching through curling noise; then its slopes.
  new Step({}, /* glsl */`${VALUE}
    void main() {
      vec2 g = uv_ * ${ACROSS}.0, cell = floor(g), p = (fract(g) * 2.0 - 1.0) * 1.08; float kind = floor(cell.y * 0.5), age = (cell.x + mod(cell.y, 2.0) * ${ACROSS}.0) / ${ACROSS * 2 - 1}.0;
      float through = 1.0, near = 0.0, wide = mix(0.5, 0.86, sqrt(age)), step_ = 2.0 / 18.0;
      for (int n = 0; n < 18; n++) {
        vec3 q = vec3(p, 1.0 - (float(n) + 0.5) * step_); float r = length(q); if (r > 1.0) continue;
        vec3 s = q / wide * 1.35 + vec3(kind * 7.3, kind * 3.1 - age * 0.55, age * 0.9); s += (vec3(value(s * 1.3 + 9.0), value(s * 1.3 + 31.0), value(s * 1.3 + 57.0)) - 0.5) * 0.9;
        float curl = abs(value(s * 1.7) * 2.0 - 1.0) * 0.5 + abs(value(s * 3.6 + 4.0) * 2.0 - 1.0) * 0.28 + abs(value(s * 7.7 + 8.0) * 2.0 - 1.0) * 0.1;
        float d = smoothstep(0.0, mix(0.55, 0.42, age), wide * (0.62 + curl * 0.72) - r - age * age * curl * 0.35) * smoothstep(0.98, 0.8, length(p));
        float a = 1.0 - exp(-d * step_ * mix(5.0, 2.2, age)); near += through * a * q.z; through *= 1.0 - a;
      }
      float dense = 1.0 - through; gl_FragColor = vec4(dense > 0.001 ? near / dense : 0.0, 0.0, 0.0, dense);
    }`).draw(renderer, a);
  new Step({ from: a.texture }, /* glsl */`uniform sampler2D from; const float E = 1.0 / ${SIZE}.0;
    float high(vec2 o) { vec4 c = texture2D(from, clamp(uv_ + o * E, (floor(uv_ * ${ACROSS}.0) + 0.02) / ${ACROSS}.0, (floor(uv_ * ${ACROSS}.0) + 0.98) / ${ACROSS}.0)); return c.r * smoothstep(0.0, 0.3, c.a) + c.a * 0.5; }
    void main() { vec4 c = texture2D(from, uv_); vec2 s = vec2(high(vec2(-1.5, 0.0)) - high(vec2(1.5, 0.0)), high(vec2(0.0, -1.5)) - high(vec2(0.0, 1.5))) * 4.2, q = fract(uv_ * ${ACROSS}.0) * 2.0 - 1.0;
      vec3 n = normalize(vec3(s + q * 0.55, 1.0)); gl_FragColor = vec4(n.xy * 0.5 + 0.5, smoothstep(-0.2, 0.7, c.r), c.a); }`).draw(renderer, b, { from: a.texture });
  renderer.setRenderTarget(null); renderer.toneMapping = tone; a.dispose();
  return kept = b.texture;
}

/** What lights the air: shared by all pools. */
export const AIR = { sunTone: uniform(new Vector3()), allTone: uniform(new Vector3(0.3, 0.35, 0.4)), /** The lamps near her: W is 1 while one shines. */ lampAt: SHARE.lampAt, lampTone: uniformArray(Array.from({ length: LAMPS }, () => new Vector3()), 'vec3') };

export interface Puff {
  at: V3; v: V3; size: number; seconds: number; color: Color;
  /** Falls (above 0) or rises (below 0), metres per second squared. */ weight?: number;
  /** Metres of width gained per second. */ grow?: number;
  /** How fast the air stops it. */ drag?: number;
  /** 0 to 1. */ dense?: number;
  /** Drawn long along its way: seconds of flight. */ long?: number;
}
const SPEED = 9;

/** Particles as small pictures that face the camera: vapour with real shading, drops and flakes, or sparks of light. */
export class Pool {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly at: Float32Array; private readonly look: Float32Array; private readonly tint: Float32Array; private readonly way: Float32Array;
  private readonly v: Float32Array; private readonly life: Float32Array;
  private next = 0;
  /** `smoke`: curling clouds; otherwise round grains. `fade`: metres in which it dissolves where it meets a surface. */
  constructor(private readonly count: number, smoke: Texture | null, bright: boolean, fade: number) {
    const g = new InstancedBufferGeometry(), plane = new PlaneGeometry(1, 1); g.index = plane.index; g.setAttribute('position', plane.attributes.position!);
    this.at = new Float32Array(count * 3); this.look = new Float32Array(count * 4); this.tint = new Float32Array(count * 3); this.way = new Float32Array(count * 4); this.v = new Float32Array(count * SPEED); this.life = new Float32Array(count * 2);
    const put = (name: string, a: Float32Array, n: number) => { const b = new InstancedBufferAttribute(a, n); b.setUsage(DynamicDrawUsage); g.setAttribute(name, b); };
    put('at', this.at, 3); put('look', this.look, 4); put('tint', this.tint, 3); put('way', this.way, 4); g.instanceCount = count;
    const uniforms = { ...UniformsUtils.clone(UniformsLib.fog), ...AIR, map: { value: smoke }, lightShare: { value: SHARE }, fade: { value: fade } };
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms, fog: true, transparent: true, depthWrite: false, defines: { ...(smoke ? { SMOKE: '' } : {}), ...(bright ? { BRIGHT: '' } : {}) },
      ...(bright ? { blending: AdditiveBlending } : { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }),
      vertexShader: /* glsl */`
        attribute vec3 at, tint; attribute vec4 look, way; // look: size, density, turn, age from 0 to 1; way: speed and how many seconds of it are drawn
        ${LIGHT_SHARE} ${SUN_TILE} uniform sampler2D sunMap; uniform vec3 sunTone, lampAt[${LAMPS}], lampTone[${LAMPS}];
        varying vec4 vC; varying vec2 vQ; varying vec2 vTurn; varying float vAge, vSoftZ, vKind; varying vec3 vSun, vLamp, vLampWay, vSunWay;
        #include <fog_pars_vertex>
        void main() {
          vec4 mvPosition = viewMatrix * vec4(at, 1.0); vec2 q = position.xy; float s = sin(look.z), c = cos(look.z);
          vec2 off = vec2(q.x * c - q.y * s, q.x * s + q.y * c) * look.x;
          if (way.w > 0.0) { vec2 l = (viewMatrix * vec4(way.xyz, 0.0)).xy * way.w; float far = length(l); vec2 d = far > 0.001 ? l / far : vec2(0.0, 1.0); off = vec2(d.y, -d.x) * q.x * look.x + d * q.y * (look.x + far); }
          mvPosition.xy += off; vSoftZ = -mvPosition.z; vQ = q + 0.5; vTurn = vec2(c, s); vAge = look.w; vKind = floor(fract(look.z * 3.7) * 4.0);
          vC = vec4(tint, look.y * smoothstep(0.25, 1.5, -mvPosition.z)); if (look.y <= 0.0) { gl_Position = vec4(0.0, 0.0, 9.0, 1.0); return; }
          vSun = vec3(0.0); vLamp = vec3(0.0); vLampWay = vec3(0.0, 0.0, 0.001); vSunWay = (viewMatrix * vec4(lightShare.toSun, 0.0)).xyz;
          #ifndef BRIGHT
            float lit = 0.0; for (int n = 0; n < 4; n++) { vec3 p = (lightShare.cascade[0] * vec4(at + vec3(n == 1 ? 0.3 : n == 2 ? -0.3 : 0.0, n == 3 ? 0.35 : 0.0, n == 0 ? 0.3 : 0.0), 1.0)).xyz; lit += any(greaterThan(abs(p.xy - 0.5), vec2(0.49))) ? 1.0 : step(p.z - 0.0004, textureLod(sunMap, sunTile(0, p.xy), 0.0).r); }
            // Vapour shines when the light comes from behind it.
            vec3 eye = normalize(mvPosition.xyz); vSun = sunTone * lit * 0.25 * (0.75 + 1.1 * pow(max(dot(eye, vSunWay), 0.0), 3.0));
            for (int n = 0; n < ${LAMPS}; n++) { vec3 d = lampAt[n] - at; float r = dot(d, d), w = pow(max(0.0, 1.0 - r / 289.0), 2.0) / (r + 1.2); vec3 t = lampTone[n] * w; vLamp += t; vLampWay += normalize(d) * (t.r + t.g + t.b); }
            vLampWay = (viewMatrix * vec4(vLampWay, 0.0)).xyz;
          #endif
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        ${SOFT} uniform sampler2D map; uniform vec3 allTone; uniform float fade; varying vec4 vC; varying vec2 vQ, vTurn; varying float vAge, vKind; varying vec3 vSun, vLamp, vLampWay, vSunWay;
        #include <fog_pars_fragment>
        vec4 frame(float f) { f = clamp(f, 0.0, ${ACROSS * 2 - 1}.0); vec2 cell = vec2(mod(f, ${ACROSS}.0), vKind * 2.0 + floor(f / ${ACROSS}.0)); return texture2D(map, (cell + clamp(vQ, 0.01, 0.99)) / ${ACROSS}.0); }
        void main() {
          float a = vC.a * softly(fade); if (a < 0.003) discard;
          #ifdef SMOKE
            float f = (0.22 + 0.78 * vAge) * ${ACROSS * 2 - 1}.0; vec4 m = mix(frame(floor(f)), frame(floor(f) + 1.0), fract(f)); a *= m.a; if (a < 0.003) discard;
            vec2 t = m.xy * 2.0 - 1.0; vec3 n = vec3(t.x * vTurn.x - t.y * vTurn.y, t.x * vTurn.y + t.y * vTurn.x, sqrt(max(0.0, 1.0 - dot(t, t))));
            // Light seeps through, so the far side is dim and never black.
            float sun = dot(n, vSunWay) * 0.5 + 0.5, lamp = dot(n, normalize(vLampWay)) * 0.5 + 0.5, hollow = mix(0.62, 1.0, m.b), up = dot(n, viewMatrix[1].xyz) * 0.22 + 0.8;
            vec3 c = vC.rgb * (allTone * up * hollow + vSun * mix(0.2, 1.0, sun * sun) * hollow + vLamp * mix(0.25, 1.0, lamp * lamp));
          #else
            float r = length(vQ - 0.5) * 2.0; a *= smoothstep(1.0, 0.25, r); vec3 c = vC.rgb;
            #ifndef BRIGHT
              c *= allTone + vSun * 0.8 + vLamp;
            #endif
          #endif
          #ifdef BRIGHT
            gl_FragColor = vec4(c, a);
          #else
            #include <fog_fragment_plain>
            gl_FragColor = vec4(c * a, a);
          #endif
        }`.replace('#include <fog_fragment_plain>', `float high = dot(viewMatrix[1].xyz, vFogAt) + cameraPosition.y, far = length(vFogAt), low = fogDensity * (0.6 + 0.6 * exp(-max(high, 0.0) * 0.11)); c = mix(fogColor, c, exp(-low * low * far * far));`),
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  emit(p: Puff) {
    const n = this.next; this.next = (n + 1) % this.count;
    this.at.set(p.at, n * 3); this.v.set([...p.v, p.weight ?? 0, p.grow ?? 0, p.drag ?? 0, p.dense ?? 1, (Math.random() - 0.5) * 0.7, p.long ?? 0], n * SPEED); this.life[n * 2] = this.life[n * 2 + 1] = p.seconds;
    this.look.set([p.size, 0, Math.random() * 6.283, 0], n * 4); this.tint.set([p.color.r, p.color.g, p.color.b], n * 3); this.way.set([...p.v, p.long ?? 0], n * 4);
  }
  update(dt: number, alpha: number) {
    const { v, look, at, way, life } = this;
    for (let n = 0; n < this.count; n++) {
      const left = life[n * 2]!, k = n * SPEED;
      if (left <= 0) { look[n * 4 + 1] = 0; continue; }
      life[n * 2] = left - dt; v[k + 1]! -= v[k + 3]! * dt; const slow = Math.exp(-v[k + 5]! * dt);
      for (let a = 0; a < 3; a++) { v[k + a]! *= slow; at[n * 3 + a]! += v[k + a]! * dt; way[n * 4 + a] = v[k + a]!; }
      const t = 1 - left / life[n * 2 + 1]!;
      look[n * 4]! += v[k + 4]! * dt * (1.4 - t * 0.8); look[n * 4 + 2]! += v[k + 7]! * dt; look[n * 4 + 3] = t;
      look[n * 4 + 1] = alpha * v[k + 6]! * Math.min(1, (1 - t) * 2, t * 12 + 0.3);
    }
    for (const name of ['at', 'look', 'tint', 'way']) this.mesh.geometry.attributes[name]!.needsUpdate = true;
  }
}
