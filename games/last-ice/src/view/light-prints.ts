import { AddEquation, CustomBlending, DoubleSide, DynamicDrawUsage, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PlaneGeometry, RenderTarget } from 'three';
import { NodeMaterial, type WebGPURenderer } from 'three/webgpu';
import type { V3 } from '../sim/solid';
import { NOTHING } from './light-screen';
import { SHARE } from './light-shade';
import { abs, attribute, clamp, cos, Discard, dot, float, floor, Fn, fract, If, length, max, min, mix, positionGeometry, select, sin, smoothstep, step, uniform, varyingProperty, vec2, vec4, type N } from './tsl';

const MOST = 420, WIDE = 30, SIZE = 2048, LASTS = 75;

/** X, height of the ground, z, direction. */
const place = attribute('place', 'vec4');
/** 0 paw, 1 scuff, 2 dragged claws; metres wide; metres deep; 1 and its wetness, below 0 for a left paw. */
const kind = attribute('kind', 'vec4');
const born = attribute('born', 'float'), vQ = varyingProperty('vec2', 'vMarkQ'), vKind = varyingProperty('vec4', 'vMarkKind'), vHigh = varyingProperty('float', 'vMarkHigh'), vLeft = varyingProperty('float', 'vMarkLeft');
/** Lays each mark into the map; z runs down in it, as it does where the snow reads it. */
const lay = (now: N): N => Fn(() => {
  const s = sin(place.w), c = cos(place.w), q = positionGeometry.xy.mul(select(kind.x.greaterThan(1.5), vec2(1, 2.4), vec2(1.6))).toVar(), l = q.mul(kind.y).toVar(), w = place.xz.add(vec2(l.x.mul(c).add(l.y.mul(s)), l.y.mul(c).sub(l.x.mul(s)))).sub(SHARE.printAt.xy);
  const left = smoothstep(LASTS * 0.45, LASTS, now.sub(born)).oneMinus().mul(step(born, now)).toVar(); vQ.assign(q.mul(2)); vKind.assign(kind); vHigh.assign(place.y); vLeft.assign(left);
  return select(left.greaterThan(0), vec4(w.div(SHARE.printAt.z).mul(vec2(2, -2)), 0, 1), vec4(9));
})();
const hash = (p: N): N => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453));
const noise = (p: N): N => { const i = floor(p).toVar(), f = fract(p).toVar(); f.mulAssign(f.mul(float(3).sub(f.mul(2)))); return mix(mix(hash(i), hash(i.add(vec2(1, 0))), f.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(1)), f.x), f.y); };
/** 1 up to `from` and 0 from `to` on. */
const until = (from: number, to: number, v: N): N => smoothstep(from, to, v).oneMinus();
/** The shape of one mark. */
const dent = (): N => Fn(() => {
  const k = vKind, p = vec2(vQ.x.mul(select(k.w.lessThan(0), -1, 1)), vQ.y).toVar(), wet = max(abs(k.w).sub(1), 0), hollow = float(0).toVar(), rim = float(0).toVar(), film = float(0).toVar(), rough = noise(p.mul(5).add(vHigh.mul(9)).add(k.y.mul(40))).toVar();
  const round = (x: number, y: number, wide: number, tall: number) => length(p.sub(vec2(x, y)).div(vec2(wide, tall)));
  If(k.x.lessThan(0.5), () => {
    const pad = round(0, -0.22, 0.8, 0.62).toVar(), toes = float(9).toVar(), claws = float(9).toVar();
    for (let n = 0; n < 5; n++) { const a = (n - 2) * 0.42 + 0.04, x = Math.sin(a) * 0.82, y = Math.cos(a) * 0.95 - 0.24; toes.assign(min(toes, round(x, y, 0.2, 0.25))); claws.assign(min(claws, round(x * 1.27, y * 1.27 + 0.04, 0.06, 0.14))); }
    hollow.assign(max(max(until(0.7, 1.06, pad).mul(0.92), max(until(0.55, 1.15, toes), until(0.3, 1, claws).mul(0.55))), until(0.75, 1.22, round(0, 0.05, 1.02, 1.05)).mul(0.36)));
    film.assign(max(until(0.85, 1, pad), until(0.8, 1, toes))); const out = round(0, 0.03, 1.22, 1.24).toVar(); rim.assign(smoothstep(0.75, 0.95, out).mul(until(1.02, 1.32, out)).mul(rough.mul(0.9).add(0.25)));
  }).ElseIf(k.x.lessThan(1.5), () => { const r = length(p).add(rough.sub(0.5).mul(0.5)).toVar(); hollow.assign(until(0.4, 1.1, r).mul(rough.mul(0.6).add(0.55))); rim.assign(smoothstep(0.8, 1.05, r).mul(until(1.1, 1.4, r)).mul(rough).mul(1.3)); film.assign(until(0.7, 0.9, r)); })
    .Else(() => { const l = abs(p.y.div(2.4)).toVar(); for (let n = 0; n < 4; n++) hollow.assign(max(hollow, until(0.03, 0.16, abs(p.x.sub((n - 1.5) * 0.4).add(rough.sub(0.5).mul(0.12)))))); hollow.mulAssign(until(0.3, 1, l).mul(rough.mul(0.7).add(0.5))); rim.assign(until(0.4, 1, abs(p.x)).mul(until(0.4, 1, l)).mul(0.2).mul(rough)); });
  const a = clamp(max(hollow, rim).mul(2), 0, 1).mul(vLeft).toVar(); Discard(a.lessThan(0.004));
  return vec4(rim.mul(0.32).mul(hollow.oneMinus()).sub(hollow).mul(k.z).mul(vLeft), film.mul(wet).mul(vLeft), vHigh.mul(a), a);
})();

/** Everything she presses into the snow, as a map of depths around her that all snow reads: R height in metres, G wetness, B height of the ground, A how much of a mark there is. */
export class Prints {
  private readonly target = new RenderTarget(SIZE, SIZE, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  private readonly view = new OrthographicCamera(-WIDE / 2, WIDE / 2, WIDE / 2, -WIDE / 2, 0, 1);
  private readonly mesh: Mesh<InstancedBufferGeometry, NodeMaterial>; private readonly now = uniform(0);
  private readonly place = new Float32Array(MOST * 4); private readonly kind = new Float32Array(MOST * 4); private readonly born = new Float32Array(MOST).fill(-1e9);
  private next = 0; private fresh = true; private drawn = 0; private time = 0;
  constructor() {
    const g = new InstancedBufferGeometry(), p = new PlaneGeometry(1, 1); g.index = p.index; g.setAttribute('position', p.attributes.position!);
    const put = (name: string, a: Float32Array, n: number) => { const b = new InstancedBufferAttribute(a, n); b.setUsage(DynamicDrawUsage); g.setAttribute(name, b); }; put('place', this.place, 4); put('kind', this.kind, 4); put('born', this.born, 1); g.instanceCount = MOST;
    this.mesh = new Mesh(g, Object.assign(new NodeMaterial(), { vertexNode: lay(this.now), fragmentNode: dent(), side: DoubleSide, fog: false, lights: false, depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }));
    this.mesh.frustumCulled = false;
  }
  /** Presses something into the ground at a place. `side` -1 for a left paw. */
  press(kind: 'paw' | 'scuff' | 'drag', at: V3, turn: number, wide: number, deep: number, wet = 0, side = 1) {
    const n = this.next; this.next = (n + 1) % MOST; this.place.set([at[0], at[1], at[2], turn], n * 4); this.kind.set([kind === 'paw' ? 0 : kind === 'scuff' ? 1 : 2, wide, deep, side * (1 + wet)], n * 4); this.born[n] = this.time; this.fresh = true;
  }
  /** Draws the map again when something was pressed or she has walked away from its middle. */
  draw(renderer: WebGPURenderer, time: number, her: V3) {
    this.time = time; const middle = SHARE.printAt.value, away = Math.hypot(her[0] - middle.x, her[2] - middle.y) > 4 || middle.z !== WIDE;
    if (!this.fresh && !away && time - this.drawn < 1.5) return;
    // Steps of one point of the map, or the prints would swim.
    if (away) { const step = WIDE / SIZE * 8; middle.set(Math.round(her[0] / step) * step, Math.round(her[2] / step) * step, WIDE); }
    this.fresh = false; this.drawn = time; const g = this.mesh.geometry.attributes; g.place!.needsUpdate = g.kind!.needsUpdate = g.born!.needsUpdate = true; this.now.value = time;
    const before = renderer.getClearAlpha(), count = renderer.info.calls; renderer.setClearAlpha(0); renderer.setRenderTarget(this.target); renderer.render(this.mesh, this.view); renderer.setRenderTarget(null); renderer.setClearAlpha(before); SHARE.prints.value = this.target.texture;
    if (renderer.info.calls === count) this.fresh = true; // The picture was left out.
  }
  dispose() { this.target.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); if (SHARE.prints.value === this.target.texture) SHARE.prints.value = NOTHING; SHARE.printAt.value.z = 1; }
}
