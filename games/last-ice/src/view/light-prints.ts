import { AddEquation, CustomBlending, DynamicDrawUsage, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PlaneGeometry, ShaderMaterial, WebGLRenderTarget, type WebGLRenderer } from 'three';
import type { V3 } from '../sim/solid';
import { NOTHING } from './light-screen';
import { SHARE } from './light-shade';

const MOST = 420, WIDE = 30, SIZE = 2048, LASTS = 75;

/** Everything she presses into the snow, as a map of depths around her that all snow reads: R height in metres, G wetness, B height of the ground, A how much of a mark there is. */
export class Prints {
  private readonly target = new WebGLRenderTarget(SIZE, SIZE, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  private readonly view = new OrthographicCamera(-WIDE / 2, WIDE / 2, WIDE / 2, -WIDE / 2, 0, 1);
  private readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly place = new Float32Array(MOST * 4); private readonly kind = new Float32Array(MOST * 4); private readonly born = new Float32Array(MOST).fill(-1e9);
  private next = 0; private fresh = true; private drawn = 0; private time = 0;
  constructor() {
    const g = new InstancedBufferGeometry(), p = new PlaneGeometry(1, 1); g.index = p.index; g.setAttribute('position', p.attributes.position!);
    const put = (name: string, a: Float32Array, n: number) => { const b = new InstancedBufferAttribute(a, n); b.setUsage(DynamicDrawUsage); g.setAttribute(name, b); }; put('place', this.place, 4); put('kind', this.kind, 4); put('born', this.born, 1); g.instanceCount = MOST;
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { middle: SHARE.printAt, now: { value: 0 } }, depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      // place: x, height of the ground, z, direction; kind: 0 paw, 1 scuff, 2 dragged claws; metres wide; metres deep; wetness (below 0 for a left paw)
      vertexShader: `attribute vec4 place, kind; attribute float born; uniform vec3 middle; uniform float now; varying vec2 q; varying vec4 k; varying float y, left;
        void main() { float s = sin(place.w), c = cos(place.w); vec2 l = position.xy * kind.y * (kind.x > 1.5 ? vec2(1.0, 2.4) : vec2(1.6)), w = place.xz + vec2(l.x * c + l.y * s, l.y * c - l.x * s) - middle.xy;
          q = position.xy * (kind.x > 1.5 ? vec2(1.0, 2.4) : vec2(1.6)) * 2.0; k = kind; y = place.y; left = smoothstep(${LASTS}.0, ${LASTS * 0.45}, now - born) * step(born, now); gl_Position = left > 0.0 ? vec4(w / middle.z * 2.0, 0.0, 1.0) : vec4(9.0); }`,
      fragmentShader: `varying vec2 q; varying vec4 k; varying float y, left;
        float round_(vec2 p, vec2 at, vec2 r) { return length((p - at) / r); }
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float value(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
        void main() {
          vec2 p = q; p.x *= k.w < 0.0 ? -1.0 : 1.0; float wet = abs(k.w) > 1.0 ? abs(k.w) - 1.0 : 0.0, hollow = 0.0, rim = 0.0, film = 0.0, rough = value(p * 5.0 + y * 9.0 + k.y * 40.0);
          if (k.x < 0.5) {
            float pad = round_(p, vec2(0.0, -0.22), vec2(0.8, 0.62)), toes = 9.0, claws = 9.0;
            for (int n = 0; n < 5; n++) { float a = (float(n) - 2.0) * 0.42 + 0.04; vec2 t = vec2(sin(a) * 0.82, cos(a) * 0.95 - 0.24); toes = min(toes, round_(p, t, vec2(0.2, 0.25))); claws = min(claws, round_(p, t * 1.27 + vec2(0.0, 0.04), vec2(0.06, 0.14))); }
            hollow = max(smoothstep(1.06, 0.7, pad) * 0.92, max(smoothstep(1.15, 0.55, toes), smoothstep(1.0, 0.3, claws) * 0.55)); hollow = max(hollow, smoothstep(1.22, 0.75, round_(p, vec2(0.0, 0.05), vec2(1.02, 1.05))) * 0.36);
            film = max(smoothstep(1.0, 0.85, pad), smoothstep(1.0, 0.8, toes)); float out_ = round_(p, vec2(0.0, 0.03), vec2(1.22, 1.24)); rim = smoothstep(0.75, 0.95, out_) * smoothstep(1.32, 1.02, out_) * (0.25 + rough * 0.9);
          } else if (k.x < 1.5) { float r = length(p) + (rough - 0.5) * 0.5; hollow = smoothstep(1.1, 0.4, r) * (0.55 + rough * 0.6); rim = smoothstep(0.8, 1.05, r) * smoothstep(1.4, 1.1, r) * rough * 1.3; film = smoothstep(0.9, 0.7, r); }
          else { float l = p.y / 2.4; hollow = 0.0; for (int n = 0; n < 4; n++) hollow = max(hollow, smoothstep(0.16, 0.03, abs(p.x - (float(n) - 1.5) * 0.4 + (rough - 0.5) * 0.12))); hollow *= smoothstep(1.0, 0.3, abs(l)) * (0.5 + rough * 0.7); rim = smoothstep(1.0, 0.4, abs(p.x)) * smoothstep(1.0, 0.4, abs(l)) * 0.2 * rough; }
          float a = clamp(max(hollow, rim) * 2.0, 0.0, 1.0) * left; if (a < 0.004) discard;
          gl_FragColor = vec4((rim * 0.32 * (1.0 - hollow) - hollow) * k.z * left, film * wet * left, y * a, a);
        }`,
    }));
    this.mesh.frustumCulled = false;
  }
  /** Presses something into the ground at a place. `side` -1 for a left paw. */
  press(kind: 'paw' | 'scuff' | 'drag', at: V3, turn: number, wide: number, deep: number, wet = 0, side = 1) {
    const n = this.next; this.next = (n + 1) % MOST; this.place.set([at[0], at[1], at[2], turn], n * 4); this.kind.set([kind === 'paw' ? 0 : kind === 'scuff' ? 1 : 2, wide, deep, side * (1 + wet)], n * 4); this.born[n] = this.time; this.fresh = true;
  }
  /** Draws the map again when something was pressed or she has walked away from its middle. */
  draw(renderer: WebGLRenderer, time: number, her: V3) {
    this.time = time; const middle = SHARE.printAt.value, away = Math.hypot(her[0] - middle.x, her[2] - middle.y) > 4 || middle.z !== WIDE;
    if (!this.fresh && !away && time - this.drawn < 1.5) return;
    // Steps of one point of the map, or the prints would swim.
    if (away) { const step = WIDE / SIZE * 8; middle.set(Math.round(her[0] / step) * step, Math.round(her[2] / step) * step, WIDE); }
    this.fresh = false; this.drawn = time; const g = this.mesh.geometry.attributes; g.place!.needsUpdate = g.kind!.needsUpdate = g.born!.needsUpdate = true; this.mesh.material.uniforms.now!.value = time;
    const before = renderer.getClearAlpha(), count = renderer.info.render.frame; renderer.setClearAlpha(0); renderer.setRenderTarget(this.target); renderer.render(this.mesh, this.view); renderer.setRenderTarget(null); renderer.setClearAlpha(before); SHARE.prints.value = this.target.texture;
    if (renderer.info.render.frame === count) this.fresh = true; // The picture was left out.
  }
  dispose() { this.target.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); if (SHARE.prints.value === this.target.texture) SHARE.prints.value = NOTHING; SHARE.printAt.value.z = 1; }
}
