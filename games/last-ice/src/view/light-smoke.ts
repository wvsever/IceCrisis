import { AdditiveBlending, CustomBlending, DoubleSide, DynamicDrawUsage, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, RenderTarget, Vector3, type Color, type Texture } from 'three';
import { NodeMaterial, type WebGPURenderer } from 'three/webgpu';
import type { V3 } from '../sim/solid';
import { CULL } from './light-cull';
import { Step } from './light-screen';
import { LAMPS, SHARE, softly, sunDepth } from './light-shade';
import { fogColor, fogDensity, through } from './nature-sky';
import { abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, Discard, dot, exp, float, floor, Fn, fract, If, int, length, Loop, max, mix, mod, normalize, positionGeometry, pow, select, sin, smoothstep, sqrt, step, texture, uniform, uniformArray, varyingProperty, vec2, vec3, vec4, type N } from './tsl';

/** Frames across the picture of smoke: each pair of rows is one cloud that swells, curls and thins out. */
const ACROSS = 8, LAST = ACROSS * 2 - 1, SIZE = 1024;
const hash = (at: N): N => { const p = fract(at.mul(0.3183099).add(vec3(0.1, 0.27, 0.43))).mul(17).toVar(); return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z))); };
const value = Fn(([x]: N[]) => {
  const i = floor(x).toVar(), f = fract(x).toVar(); f.assign(f.mul(f).mul(float(3).sub(f.mul(2)))); const h = (a: number, b: number, c: number) => hash(i.add(vec3(a, b, c)));
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y), mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y), f.z);
}).setLayout({ name: 'smokeValue', type: 'float', inputs: [{ name: 'x', type: 'vec3' }] });
let kept: Texture | undefined;
/** Clouds of vapour, worked out once on the graphics card: RG the way the surface faces, B how deep inside the cloud its light is lost, A how dense. */
export function smokeAtlas(renderer: WebGPURenderer): Texture {
  if (kept) return kept;
  const make = () => new RenderTarget(SIZE, SIZE, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }), a = make(), b = make();
  // First how dense and how near the cloud is, marching through curling noise; then its slopes.
  const march = new Step({}, (_, at) => {
    const g = at.mul(ACROSS).toVar(), cell = floor(g).toVar(), p = fract(g).mul(2).sub(1).mul(1.08).toVar(), kind = floor(cell.y.mul(0.5)).toVar(), age = cell.x.add(mod(cell.y, 2).mul(ACROSS)).div(LAST).toVar();
    const left = float(1).toVar(), near = float(0).toVar(), wide = mix(0.5, 0.86, sqrt(age)).toVar(), long = 2 / 18;
    Loop(18, ({ i }: N) => {
      const q = vec3(p, float(1).sub(float(i).add(0.5).mul(long))).toVar(), r = length(q).toVar();
      If(r.lessThanEqual(1), () => {
        const s = q.div(wide).mul(1.35).add(vec3(kind.mul(7.3), kind.mul(3.1).sub(age.mul(0.55)), age.mul(0.9))).toVar(), t = s.mul(1.3).toVar(); s.addAssign(vec3(value(t.add(9)), value(t.add(31)), value(t.add(57))).sub(0.5).mul(0.9));
        const fold = (n: N) => abs(value(n).mul(2).sub(1)), curl = fold(s.mul(1.7)).mul(0.5).add(fold(s.mul(3.6).add(4)).mul(0.28)).add(fold(s.mul(7.7).add(8)).mul(0.1)).toVar();
        const d = smoothstep(0, mix(0.55, 0.42, age), wide.mul(curl.mul(0.72).add(0.62)).sub(r).sub(age.mul(age).mul(curl).mul(0.35))).mul(smoothstep(0.8, 0.98, length(p)).oneMinus());
        const lost = exp(d.mul(long).mul(mix(5, 2.2, age)).negate()).oneMinus().toVar(); near.addAssign(left.mul(lost).mul(q.z)); left.mulAssign(lost.oneMinus());
      });
    });
    const dense = left.oneMinus().toVar(); return vec4(select(dense.greaterThan(0.001), near.div(max(dense, 0.001)), 0), 0, 0, dense);
  });
  const lean = new Step({ from: a.texture }, ({ from }, at) => {
    const cell = floor(at.mul(ACROSS)).toVar(), high = (x: number, y: number) => { const c = from.sample(clamp(at.add(vec2(x, y).div(SIZE)), cell.add(0.02).div(ACROSS), cell.add(0.98).div(ACROSS))).level(0).toVar(); return c.r.mul(smoothstep(0, 0.3, c.a)).add(c.a.mul(0.5)); };
    const c = from.sample(at).level(0).toVar(), s = vec2(high(-1.5, 0).sub(high(1.5, 0)), high(0, -1.5).sub(high(0, 1.5))).mul(4.2), q = fract(at.mul(ACROSS)).mul(2).sub(1), n = normalize(vec3(s.add(q.mul(0.55)), 1));
    return vec4(n.xy.mul(0.5).add(0.5), smoothstep(-0.2, 0.7, c.r), c.a);
  });
  march.draw(renderer, a); lean.draw(renderer, b); renderer.setRenderTarget(null); march.dispose(); lean.dispose(); a.dispose();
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

const at = attribute('at', 'vec3'), tint = attribute('tint', 'vec3'), /** Size, density, turn, age from 0 to 1. */ look = attribute('look', 'vec4'), /** Speed and how many seconds of it are drawn. */ way = attribute('way', 'vec4');
const vColor = varyingProperty('vec4', 'vPuff'), vQ = varyingProperty('vec2', 'vPuffQ'), vTurn = varyingProperty('vec2', 'vPuffTurn'), vAge = varyingProperty('float', 'vPuffAge'), vKind = varyingProperty('float', 'vPuffKind'), vAt = varyingProperty('vec3', 'vPuffAt');
const vSun = varyingProperty('vec3', 'vPuffSun'), vLamp = varyingProperty('vec3', 'vPuffLamp'), vLampWay = varyingProperty('vec3', 'vPuffLampWay'), vSunWay = varyingProperty('vec3', 'vPuffSunWay');
const seen = (v: N): N => cameraViewMatrix.mul(vec4(v, 0)).xyz;
/** Whether the sun reaches a place, 0 to 4: asked at four points close around it. */
const sunAt = (at: N): N => { const lit = float(0).toVar(); for (const [x, y, z] of [[0, 0, 0.3], [0.3, 0, 0], [-0.3, 0, 0], [0, 0.35, 0]] as const) { const p = SHARE.cascade[0].mul(vec4(at.add(vec3(x, y, z)), 1)).xyz.toVar(), out = abs(p.xy.sub(0.5)); lit.addAssign(select(max(out.x, out.y).greaterThan(0.49), 1, step(p.z.sub(0.0004), sunDepth(int(0), p.xy)))); } return lit; };
/** The light in the air at a place, from the sky, the sun and the lamps, for what is as good as white and has no side of its own. */
export const airAt = (at: N): N => Fn(() => {
  const lamp = vec3(0).toVar(); Loop(LAMPS, ({ i }: N) => { const d = AIR.lampAt.element(i).xyz.sub(at).toVar(), r = dot(d, d).toVar(); lamp.addAssign(AIR.lampTone.element(i).xyz.mul(pow(max(0, r.div(289).oneMinus()), 2).div(r.add(1.2)))); });
  return AIR.allTone.add(AIR.sunTone.mul(sunAt(at)).mul(0.25 * 0.85)).add(lamp);
})();
/** Turns each small picture to the camera and works out the light that falls on it. */
const stand = (bright: boolean): N => Fn(() => {
  const clip = vec4(0, 0, 9, 1).toVar(), middle = cameraViewMatrix.mul(vec4(at, 1)).xyz.toVar(), q = positionGeometry.xy, s = sin(look.z).toVar(), c = cos(look.z).toVar();
  vColor.assign(vec4(tint, look.y.mul(smoothstep(0.25, 1.5, middle.z.negate())))); vQ.assign(q.add(0.5)); vTurn.assign(vec2(c, s)); vAge.assign(look.w); vKind.assign(floor(fract(look.z.mul(3.7)).mul(4))); vAt.assign(middle);
  if (!bright) { vSun.assign(vec3(0)); vLamp.assign(vec3(0)); vLampWay.assign(vec3(0, 0, 0.001)); vSunWay.assign(seen(SHARE.toSun)); }
  If(look.y.greaterThan(0), () => {
    const off = vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).mul(look.x).toVar();
    If(way.w.greaterThan(0), () => { const l = seen(way.xyz).xy.mul(way.w).toVar(), far = length(l).toVar(), d = select(far.greaterThan(0.001), l.div(max(far, 0.001)), vec2(0, 1)).toVar(); off.assign(vec2(d.y, d.x.negate()).mul(q.x).mul(look.x).add(d.mul(q.y).mul(look.x.add(far))));
      // The cloud is turned inside its picture instead, or all of a jet would show the same four clouds upright; the light turns with it.
      vQ.assign(vec2(q.x.mul(c).add(q.y.mul(s)), q.y.mul(c).sub(q.x.mul(s))).add(0.5)); vTurn.assign(vec2(c.mul(d.y).add(s.mul(d.x)), s.mul(d.y).sub(c.mul(d.x)))); });
    middle.xy.addAssign(off); vAt.assign(middle);
    if (!bright) {
      const lit = sunAt(at);
      // Vapour shines when the light comes from behind it.
      vSun.assign(AIR.sunTone.mul(lit).mul(0.25).mul(pow(max(dot(normalize(middle), seen(SHARE.toSun)), 0), 3).mul(1.1).add(0.75)));
      const lamp = vec3(0).toVar(), from = vec3(0, 0, 0.001).toVar();
      Loop(LAMPS, ({ i }: N) => { const d = AIR.lampAt.element(i).xyz.sub(at).toVar(), r = dot(d, d).toVar(), w = pow(max(0, r.div(289).oneMinus()), 2).div(r.add(1.2)), t = AIR.lampTone.element(i).xyz.mul(w).toVar(); lamp.addAssign(t); from.addAssign(d.div(sqrt(max(r, 1e-6))).mul(t.r.add(t.g).add(t.b))); });
      vLamp.assign(lamp); vLampWay.assign(seen(from));
    }
    clip.assign(cameraProjectionMatrix.mul(vec4(middle, 1)));
  });
  return clip;
})();
/** The colour is multiplied by how dense it is, except for sparks. */
const paint = (smoke: Texture | null, bright: boolean, fade: number): N => Fn(() => {
  const a = vColor.a.mul(softly(fade, vAt.z.negate())).toVar(), c = vColor.rgb.toVar(), up = seen(vec3(0, 1, 0)).toVar(); Discard(a.lessThan(0.003));
  if (smoke) {
    const map = texture(smoke), frame = (n: N) => { const f = clamp(n, 0, LAST).toVar(); return map.sample(vec2(mod(f, ACROSS), vKind.mul(2).add(floor(f.div(ACROSS)))).add(clamp(vQ, 0.01, 0.99)).div(ACROSS)).level(0); };
    const f = vAge.mul(0.78).add(0.22).mul(LAST).toVar(), m = mix(frame(floor(f)), frame(floor(f).add(1)), fract(f)).toVar(); a.mulAssign(m.a); Discard(a.lessThan(0.003));
    const t = m.xy.mul(2).sub(1).toVar(), n = vec3(t.x.mul(vTurn.x).sub(t.y.mul(vTurn.y)), t.x.mul(vTurn.y).add(t.y.mul(vTurn.x)), sqrt(max(0, dot(t, t).oneMinus()))).toVar();
    // Light seeps through, so the far side is dim and never black.
    const sun = dot(n, vSunWay).mul(0.5).add(0.5).toVar(), lamp = dot(n, normalize(vLampWay)).mul(0.5).add(0.5).toVar(), hollow = mix(0.62, 1, m.b).toVar();
    c.mulAssign(AIR.allTone.mul(dot(n, up).mul(0.22).add(0.8)).mul(hollow).add(vSun.mul(mix(0.2, 1, sun.mul(sun))).mul(hollow)).add(vLamp.mul(mix(0.25, 1, lamp.mul(lamp)))));
  } else {
    a.mulAssign(smoothstep(0.25, 1, length(vQ.sub(0.5)).mul(2)).oneMinus()); if (!bright) c.mulAssign(AIR.allTone.add(vSun.mul(0.8)).add(vLamp));
  }
  if (bright) return vec4(c, a);
  return vec4(mix(fogColor, c, through(fogDensity, dot(up, vAt).add(cameraPosition.y), length(vAt))).mul(a), a);
})();

/** Particles as small pictures that face the camera: vapour with real shading, drops and flakes, or sparks of light. */
export class Pool {
  readonly mesh: Mesh<InstancedBufferGeometry, NodeMaterial>;
  private readonly at: Float32Array; private readonly look: Float32Array; private readonly tint: Float32Array; private readonly way: Float32Array;
  private readonly v: Float32Array; private readonly life: Float32Array;
  private next = 0;
  /** `smoke`: curling clouds; otherwise round grains. `fade`: metres in which it dissolves where it meets a surface. */
  constructor(private readonly count: number, smoke: Texture | null, bright: boolean, fade: number) {
    const g = new InstancedBufferGeometry(), plane = new PlaneGeometry(1, 1); g.index = plane.index; g.setAttribute('position', plane.attributes.position!);
    this.at = new Float32Array(count * 3); this.look = new Float32Array(count * 4); this.tint = new Float32Array(count * 3); this.way = new Float32Array(count * 4); this.v = new Float32Array(count * SPEED); this.life = new Float32Array(count * 2);
    const put = (name: string, a: Float32Array, n: number) => { const b = new InstancedBufferAttribute(a, n); b.setUsage(DynamicDrawUsage); g.setAttribute(name, b); };
    put('at', this.at, 3); put('look', this.look, 4); put('tint', this.tint, 3); put('way', this.way, 4); g.instanceCount = count;
    const material = Object.assign(new NodeMaterial(), { transparent: true, depthWrite: false, side: DoubleSide, /* They always face the camera, so there is no back to draw first. */ forceSinglePass: true, fog: false, lights: false, vertexNode: stand(bright), fragmentNode: paint(smoke, bright, fade), ...(bright ? { blending: AdditiveBlending } : { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }) });
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  emit(p: Puff) {
    const n = this.next; this.next = (n + 1) % this.count;
    this.at.set(p.at, n * 3); this.v.set([...p.v, p.weight ?? 0, p.grow ?? 0, p.drag ?? 0, p.dense ?? 1, (Math.random() - 0.5) * 0.7, p.long ?? 0], n * SPEED); this.life[n * 2] = this.life[n * 2 + 1] = p.seconds;
    this.look.set([p.size, 0, Math.random() * 6.283, 0], n * 4); this.tint.set([p.color.r, p.color.g, p.color.b], n * 3); this.way.set([...p.v, p.long ?? 0], n * 4);
  }
  update(dt: number, alpha: number) {
    const { v, look, at, way, life } = this; let any = false;
    for (let n = 0; n < this.count; n++) {
      const left = life[n * 2]!, k = n * SPEED;
      if (left <= 0) { look[n * 4 + 1] = 0; continue; }
      any = true; life[n * 2] = left - dt; v[k + 1]! -= v[k + 3]! * dt; const slow = Math.exp(-v[k + 5]! * dt);
      for (let a = 0; a < 3; a++) { v[k + a]! *= slow; at[n * 3 + a]! += v[k + a]! * dt; way[n * 4 + a] = v[k + a]!; }
      const t = 1 - left / life[n * 2 + 1]!;
      look[n * 4]! += v[k + 4]! * dt * (1.4 - t * 0.8); look[n * 4 + 2]! += v[k + 7]! * dt; look[n * 4 + 3] = t;
      look[n * 4 + 1] = alpha * v[k + 6]! * Math.min(1, (1 - t) * 2, t * 12 + 0.3);
    }
    // An empty pool costs nothing, once the picture after its last one is gone. While a level is prepared it stays, to have its program.
    if (!any && !this.mesh.visible) return; this.mesh.visible = any || CULL.off;
    for (const name of ['at', 'look', 'tint', 'way']) this.mesh.geometry.attributes[name]!.needsUpdate = true;
  }
}
