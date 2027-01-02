import { AddEquation, AdditiveBlending, BoxGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CustomBlending, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Quaternion, Shape, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type BufferGeometry, type Texture } from 'three';
import { NodeMaterial } from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TUNE, type Game } from '../sim/game';
import type { V3 } from '../sim/solid';
import { glowTexture } from './effects';
import { SHARE } from './light-shade';
import { own, Solid } from './solid';
import type { Stage } from './stage';
import { turned } from './station-gear';
import { PAINT, sign, thing, Tone, type Kit, type Parts } from './station-steel';
import { ring } from './station-tower';
import { atan, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dFdx, dFdy, Discard, dot, exp, float, floor, Fn, fract, frontFacing, If, length, Loop, max, min, mix, positionGeometry, positionWorld, pow, screenCoordinate, select, sin, smoothstep, sqrt, uv, varying, varyingProperty, vec2, vec3, vec4, type N } from './tsl';

const P = PAINT, ARM = 0.86, BLADE = 0.4;
const rotors = [0, 1, 2, 3].map((n): [number, number] => [Math.cos(n * 1.571 + 0.785) * ARM, Math.sin(n * 1.571 + 0.785) * ARM]);
/** Woven carbon, the scarred paint of the shell, and the company's colour. */
const CARBON = new Tone(0x101214, 0.34, 0.25, 0), SHELL = new Tone(0x2f3532, 0.5, 0.12, 0.2), MARK = new Tone(0xa87a1e, 0.5, 0.05, 0.27);

/** Light and drifting snow. What differs from one drone to the next stands in `own`, so all of them share their shaders. */
type Glow = NodeMaterial & { own: Record<string, N> };
/** Light lies over the picture and brightens it, so it shows on white snow as well as in the dark. */
const OVER = { side: DoubleSide, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const;
const glowing = (look: object, values: Record<string, N>): Glow => Object.assign(new NodeMaterial(), { transparent: true, depthWrite: false, forceSinglePass: true, fog: false, lights: false }, look, { own: { tone: new Color(), time: 0, power: 1, ...values } });
const tone = own('tone', 'color'), time = own('time', 'float'), day = own('day', 'float'), power = own('power', 'float'), high = own('high', 'float'), wide = own('wide', 'float'), base = own('base', 'vec3'), noise = own('noise', 'texture');

/** The beam as a volume: every line of sight is followed through the cone, past drifting ice dust. */
const BEAM = Fn(() => {
  const inside = own('inside', 'float').greaterThan(0.5).toVar(), lamp = own('lamp', 'vec3'); Discard(frontFacing.equal(inside));
  const way = positionWorld.sub(cameraPosition).toVar(), here = length(way).toVar(), d = way.div(here).toVar(), k = wide.div(high).toVar(), o = cameraPosition.sub(lamp).toVar(), from = select(inside, 0, here).toVar(), to = select(inside, here, 99).toVar();
  If(inside.not(), () => {
    const kk = k.mul(k), a = dot(d.xz, d.xz).sub(kk.mul(d.y).mul(d.y)).toVar(), b = dot(o.xz, d.xz).sub(kk.mul(o.y).mul(d.y)).toVar(), c = dot(o.xz, o.xz).sub(kk.mul(o.y).mul(o.y)), q = b.mul(b).sub(a.mul(c)).toVar();
    If(q.greaterThan(0), () => { for (const s of [-1, 1]) { const t = sqrt(q).mul(s).sub(b).div(a).toVar(); If(t.greaterThan(from.add(0.02)).and(o.y.add(d.y.mul(t)).lessThan(0)), () => { to.assign(min(to, t)); }); } });
    If(d.y.lessThan(-1e-3), () => { to.assign(min(to, high.negate().sub(o.y).div(d.y))); });
    Discard(to.greaterThan(98));
  });
  const sum = float(0).toVar(), stride = to.sub(from).div(16).toVar(), jitter = fract(sin(dot(screenCoordinate.xy, vec2(12.99, 78.23))).mul(43758.5)), first = d.mul(from.add(jitter.mul(stride))).toVar(), each = d.mul(stride).toVar();
  // How far the dust moves from one point of the picture to the next: it has to be asked outside the loop, and grows evenly with each stride.
  const x0 = dFdx(first).toVar(), y0 = dFdy(first).toVar(), x1 = dFdx(each).toVar(), y1 = dFdy(each).toVar();
  Loop(16, ({ i }: N) => {
    const s = float(i).toVar(), p = o.add(first).add(each.mul(s)).toVar(), down = p.y.negate().toVar();
    If(down.greaterThanEqual(0).and(down.lessThanEqual(high)), () => {
      const r = length(p.xz).div(k.mul(down).add(0.05)).toVar(), q = p.add(lamp).toVar(), dx = x0.add(x1.mul(s)).toVar(), dy = y0.add(y1.mul(s)).toVar();
      // Brightest in the middle and near the glass; its rim is soft.
      const core = exp(r.mul(r).mul(-1.7)).mul(smoothstep(0.5, 1.02, r).oneMinus()), fall = exp(down.mul(-1.25)).mul(1.5).add(exp(down.mul(-0.13)).mul(0.3));
      const a = vec2(0.19, 0.12), b = vec2(0.27, 0.16), dust = noise.sample(q.xy.mul(a).add(vec2(time.mul(0.02), time.mul(0.028)))).grad(dx.xy.mul(a), dy.xy.mul(a)).r.mul(noise.sample(q.zy.mul(b).add(vec2(time.mul(-0.024), time.mul(0.02)))).grad(dx.zy.mul(b), dy.zy.mul(b)).r).mul(3.4);
      sum.addAssign(core.mul(fall).mul(dust.add(0.35)).mul(stride));
    });
  });
  const a = exp(sum.mul(-0.5)).oneMinus().mul(select(inside, 0.5, smoothstep(0.15, 1.6, here))).mul(power).toVar(); return vec4(tone.mul(a).mul(mix(0.6, 1.25, day)), a.mul(mix(0.2, 0.62, day)));
})();
/** The light where it falls: hot in the middle, uneven like all old lenses, with an edge that one can read. */
const POOL = Fn(() => {
  const q = uv().mul(2).sub(1).toVar(), n = noise.sample(positionWorld.xz.mul(0.43)).r.toVar(), n2 = noise.sample(positionWorld.xz.mul(2.7)).r, r = length(q).add(n.sub(0.5).mul(0.035)).toVar(), glass = sin(atan(q.y, q.x).mul(3).add(1)).mul(sin(r.mul(9))).mul(0.07).add(0.93);
  const a = smoothstep(0.86, 1, r).oneMinus().mul(exp(r.mul(r).mul(-3.6)).mul(0.4).add(pow(smoothstep(0.55, 0.93, r), 2).mul(0.4)).add(0.17)).mul(glass).mul(n.mul(0.24).add(n2.mul(0.14)).add(0.82)).mul(power).toVar();
  return vec4(tone.mul(a).mul(mix(0.75, 1.22, day)), a.mul(mix(0.12, 0.95, day)));
})();

const seed = attribute('seed', 'vec4'), faint = varyingProperty('float', 'vFaint');
/** One grain: a small picture that faces the camera, `size` metres wide but never fewer or more pixels than `least` and `most`. */
const grain = (move: () => { p: N; size: N; a: N }, least: number, most: number) => Fn(() => {
  const { p, size, a } = move(), e = cameraViewMatrix.mul(vec4(p, 1)).toVar(), at = cameraProjectionMatrix.mul(e).toVar(); faint.assign(a.mul(smoothstep(0.3, 1.6, e.z.negate())));
  at.xy.addAssign(positionGeometry.xy.mul(clamp(size.mul(1100).div(max(0.2, e.z.negate())), least, most)).mul(2).div(SHARE.size).mul(at.w)); return at;
})();
const GRAIN = Fn(() => { const k = own('map', 'texture').sample(varying(positionGeometry.xy.add(0.5))).a.mul(faint).toVar(); Discard(k.lessThan(0.004)); return vec4(tone, k); })();
const FLURRY = {
  ground: { fragmentNode: GRAIN, vertexNode: grain(() => {
    const age = time.div(seed.x.mul(1.3).add(1.1)).add(seed.y).toVar(), t = fract(age).toVar(), ang = seed.z.mul(6.283).add(t.mul(seed.w.add(0.7))).add(floor(age).mul(2.4)).toVar(), r = pow(t.oneMinus(), 2).oneMinus().mul(seed.w.mul(2.2).add(1.9)).add(0.35).toVar();
    return { p: base.add(vec3(cos(ang).mul(r), t.mul(t).mul(seed.x.mul(1.1).add(0.25)).add(0.08), sin(ang).mul(r))), size: t.mul(seed.w.mul(0.5).add(0.22)).add(0.07), a: smoothstep(0, 0.12, t).mul(pow(t.oneMinus(), 1.4)).mul(0.42).mul(power).mul(smoothstep(3.5, 9.5, high).oneMinus()) };
  }, 1, 240) },
  beam: { blending: AdditiveBlending, fragmentNode: GRAIN, vertexNode: grain(() => {
    const down = pow(fract(seed.x.add(time.mul(seed.w.mul(0.03).add(0.018)))), 0.8).mul(high).toVar(), rim = wide.mul(down).div(high).toVar(), r = sqrt(seed.y).mul(rim).toVar(), ang = seed.z.mul(6.283).add(time.mul(seed.w.mul(0.5).add(0.25))).toVar(), q = r.div(rim.add(0.01)).toVar();
    return { p: base.add(vec3(cos(ang).mul(r).add(sin(time.mul(0.9).add(seed.w.mul(40))).mul(0.08)), high.sub(down), sin(ang).mul(r))), size: seed.w.mul(0.018).add(0.012), a: q.mul(q).oneMinus().mul(exp(down.mul(-0.6)).mul(1.4).add(0.35)).mul(pow(sin(time.mul(seed.w.mul(6).add(3)).add(seed.z.mul(50))).mul(0.5).add(0.5), 6).mul(0.75).add(0.25)).mul(power) };
  }, 1.4, 9) },
};
/** Snow that the rotors blow outward over the ground, and ice dust that glints in the beam. All of it moves in the vertex shader. */
function flurry(kind: 'ground' | 'beam', count: number, map: Texture) {
  const g = new InstancedBufferGeometry(), plane = new PlaneGeometry(1, 1), seeds = Float32Array.from({ length: count * 4 }, (_, n) => { const v = Math.sin(n * 91.17 + 3.1) * 43758.5; return v - Math.floor(v); });
  g.index = plane.index; g.setAttribute('position', plane.attributes.position!); g.setAttribute('seed', new InstancedBufferAttribute(seeds, 4)); g.instanceCount = count;
  const m = glowing({ name: `drone ${kind}`, ...FLURRY[kind] }, { map, base: new Vector3(), high: 1, wide: TUNE.sight }), grains = new Mesh(g, m); grains.frustumCulled = false; grains.renderOrder = 4; return { grains, own: m.own };
}

let smear: CanvasTexture | undefined;
/** A turning rotor as the eye and a shutter see it: a faint disc, two blades drawn out into arcs, a brighter rim where the tips are painted. */
function smeared(): CanvasTexture {
  if (smear) return smear;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d')!, d = x.createImageData(S, S);
  for (let n = 0; n < S * S; n++) {
    const a = (n % S) - S / 2 + 0.5, b = Math.floor(n / S) - S / 2 + 0.5, r = Math.hypot(a, b) / (S / 2 - 1), t = ((Math.atan2(b, a) / Math.PI + 2) % 1), arc = Math.max(0, 1 - t / 0.42) ** 1.6, lead = Math.exp(-(((t > 0.5 ? t - 1 : t) / 0.02) ** 2)), tip = r > 0.93 && r < 1 ? 1 : 0;
    const v = 60 + 60 * tip + 90 * lead; d.data[n * 4] = v + tip * 80; d.data[n * 4 + 1] = v + tip * 50; d.data[n * 4 + 2] = v; d.data[n * 4 + 3] = r > 1 ? 0 : (26 + arc * 78 + lead * 70 + tip * 34) * Math.min(1, r * 6) * Math.min(1, (1 - r) * 40);
  }
  x.putImageData(d, 0, 0); smear = new CanvasTexture(c); smear.colorSpace = SRGBColorSpace; smear.center.set(0.5, 0.5); smear.anisotropy = 4; return smear;
}

/** Height of the floor under a point. */
export function floorBelow(game: Game, p: V3) { let y = -8; for (const b of game.level.boxes) if (b.on && p[0] > b.min[0] && p[0] < b.max[0] && p[2] > b.min[2] && p[2] < b.max[2] && b.max[1] < p[1]) y = Math.max(y, b.max[1]); return Math.max(y, game.level.land?.at(p[0], p[2]) ?? y); }

/** A plate with bevelled edges from its outline in X and Z (the right half, from the tail to the nose), between two heights. */
function slab(p: Parts, tone: Tone, half: [number, number][], y0: number, y1: number, bevel: number) {
  const s = new Shape(); half.forEach(([x, z], n) => (n ? s.lineTo(x, z) : s.moveTo(x, z))); [...half].reverse().forEach(([x, z]) => s.lineTo(-x, z)); s.closePath();
  const g = new ExtrudeGeometry(s, { depth: Math.max(0.002, y1 - y0 - bevel * 2), bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2 }).rotateX(Math.PI / 2).translate(0, y1 - bevel, 0);
  const at = g.attributes.position!, wear = Array.from({ length: at.count }, (_, n) => (Math.abs(at.getY(n) - (y0 + y1) / 2) < (y1 - y0) / 2 - bevel * 0.4 ? 0.18 : 0)); g.setAttribute('wear', new Float32BufferAttribute(wear, 1)); p.put(tone, g);
}
/** The airframe. */
function frame(kit: Kit, p: Parts) {
  slab(p, CARBON, [[0.15, -0.5], [0.24, -0.4], [0.27, -0.12], [0.27, 0.16], [0.16, 0.44], [0.1, 0.48]], -0.075, 0.03, 0.016);
  slab(p, SHELL, [[0.12, -0.44], [0.2, -0.34], [0.23, -0.1], [0.225, 0.12], [0.12, 0.4]], 0.02, 0.13, 0.03); slab(p, SHELL, [[0.05, -0.16], [0.13, -0.06], [0.13, 0.08], [0.05, 0.3]], 0.115, 0.185, 0.026);
  slab(p, MARK, [[0.135, -0.06], [0.236, -0.04], [0.232, 0.03], [0.135, 0.01]], 0.06, 0.1325, 0.004); slab(p, CARBON, [[0.02, -0.5], [0.035, -0.2], [0.03, 0.1]], 0.13, 0.215, 0.012);
  // Battery with its latch and charge lights, cooling ribs, screws along the seam.
  p.box(CARBON, [0.26, 0.12, 0.24], [0, 0.1, -0.34]).box(P.zinc, [0.16, 0.012, 0.03], [0, 0.165, -0.42]).box(MARK, [0.08, 0.02, 0.05], [0, 0.166, -0.27]); for (let n = 0; n < 4; n++) p.box(n < 3 ? P.green.light() : P.orange.light(0.5), [0.014, 0.006, 0.006], [-0.03 + n * 0.02, 0.12, -0.462]);
  for (let n = 0; n < 7; n++) for (const x of [-1, 1]) p.box(P.dark, [0.012, 0.045, 0.02], [x * 0.243, -0.02, -0.26 + n * 0.045]); for (const x of [-1, 1]) for (const [a, z] of [[0.2, -0.32], [0.218, -0.12], [0.212, 0.1], [0.15, 0.32]] as const) p.rod(P.zinc, [x * (a - 0.02), 0.12, z], [x * (a - 0.02), 0.134, z], 0.009, 6);
  for (const x of [-1, 1]) for (let n = 0; n < 5; n++) p.box(P.black, [0.05, 0.004, 0.009], [x * 0.09, 0.1855, 0.0 + n * 0.022]);
  for (const [n, [x, z]] of rotors.entries()) {
    const l = Math.hypot(x, z), ux = x / l, uz = z / l, side = (k: number, r: number): [number, number] => [ux * r - uz * k, uz * r + ux * k];
    // Folding arm: a joint, a flat carbon tube, the motor and its guard on struts.
    p.rod(P.dark, [ux * 0.3, -0.045, uz * 0.3], [ux * 0.3, 0.06, uz * 0.3], 0.052, 14).rod(P.zinc, [ux * 0.3, 0.06, uz * 0.3], [ux * 0.3, 0.075, uz * 0.3], 0.024, 6); p.beam(CARBON, [ux * 0.26, 0.005, uz * 0.26], [ux * (l - 0.02), 0.03, uz * (l - 0.02)], 0.058, 0.036).beam(MARK, [ux * 0.5, 0.0165, uz * 0.5], [ux * 0.56, 0.019, uz * 0.56], 0.062, 0.04);
    p.cable(P.rubber, [ux * 0.24, -0.03, uz * 0.24], [ux * 0.8, -0.005, uz * 0.8], 0.007, 0.025, 5); for (const r of [0.4, 0.55, 0.7]) { const [a, b] = side(0, r); p.box(P.black, [0.012, 0.05, 0.075], [a, 0.012 + r * 0.02, b], Math.atan2(ux, uz) + Math.PI / 2); }
    turned(p, P.dark, [x, -0.07, z], [0, 1, 0], [[0.001, 0], [0.05, 0.005], [0.066, 0.03], [0.07, 0.1], [0.078, 0.105], [0.078, 0.118], [0.066, 0.122], [0.066, 0.2], [0.05, 0.215], [0.02, 0.22], [0.02, 0.26], [0.001, 0.265]], 22); for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; p.box(P.brass, [0.012, 0.05, 0.004], [x + Math.cos(a) * 0.0675, 0.09, z + Math.sin(a) * 0.0675], -a + Math.PI / 2); }
    ring(p, CARBON, [x, 0.145, z], [0, 1, 0], BLADE + 0.035, 0.011, 34); ring(p, CARBON, [x, 0.09, z], [0, 1, 0], BLADE + 0.03, 0.006, 34); for (let k = 0; k < 5; k++) { const a = k * 1.2566 + Math.atan2(z, x) + 0.6, c = Math.cos(a), s = Math.sin(a); p.rod(CARBON, [x + c * 0.06, 0.03, z + s * 0.06], [x + c * (BLADE + 0.03), 0.09, z + s * (BLADE + 0.03)], 0.007, 5).rod(CARBON, [x + c * (BLADE + 0.03), 0.09, z + s * (BLADE + 0.03)], [x + c * (BLADE + 0.035), 0.145, z + s * (BLADE + 0.035)], 0.007, 5); }
    p.box((z < 0 ? P.white : x > 0 ? P.red : P.green).light(n === 0 ? 0 : 0.15 + n * 0.2), [0.03, 0.012, 0.03], [x, -0.078, z]);
  }
  // Bent legs, dart barrels, aerials with a dome, and the drum of the searchlight with its cooling fins.
  for (const x of [-1, 1]) { for (const z of [-0.22, 0.2]) p.rod(CARBON, [x * 0.2, -0.06, z], [x * 0.3, -0.27, z * 1.15], 0.014, 8).rod(CARBON, [x * 0.3, -0.27, z * 1.15], [x * 0.33, -0.44, z * 1.4], 0.012, 8); p.rod(CARBON, [x * 0.33, -0.44, -0.42], [x * 0.33, -0.44, 0.38], 0.013, 8).rod(P.rubber, [x * 0.33, -0.44, -0.42], [x * 0.33, -0.44, -0.32], 0.02, 8).rod(P.rubber, [x * 0.33, -0.44, 0.28], [x * 0.33, -0.44, 0.38], 0.02, 8); }
  for (const x of [-1, 1]) { p.rod(P.black, [x * 0.09, 0.12, -0.44], [x * 0.17, 0.42, -0.56], 0.006, 5, 0.003).rod(P.dark, [x * 0.09, 0.1, -0.44], [x * 0.1, 0.16, -0.455], 0.014, 8); p.rod(P.dark, [x * 0.12, -0.12, 0.02], [x * 0.12, -0.12, 0.5], 0.021, 12).rod(P.black, [x * 0.12, -0.12, 0.5], [x * 0.12, -0.12, 0.53], 0.026, 12).box(P.steel, [0.035, 0.05, 0.2], [x * 0.12, -0.1, 0.1]).rod(P.brass, [x * 0.12, -0.12, 0.528], [x * 0.12, -0.12, 0.534], 0.012, 8); }
  turned(p, P.white, [0, 0.2, -0.12], [0, 1, 0], [[0.05, 0], [0.052, 0.02], [0.04, 0.04], [0.001, 0.048]], 18); turned(p, P.dark, [0, -0.35, -0.08], [0, 1, 0], [[0.105, 0], [0.128, 0], [0.128, 0.05], [0.11, 0.07], [0.11, 0.2], [0.06, 0.26], [0.05, 0.3]], 28); for (let n = 0; n < 4; n++) ring(p, P.steel, [0, -0.265 + n * 0.03, -0.08], [0, 1, 0], 0.116, 0.007, 26);
  for (const x of [-1, 1]) { p.box(P.dark, [0.02, 0.16, 0.06], [x * 0.135, -0.2, -0.08]).rod(P.zinc, [x * 0.12, -0.27, -0.08], [x * 0.15, -0.27, -0.08], 0.022, 8); sign(kit, p, 'nine', [x * 0.2362, 0.075, -0.13], [x, 0.18, 0], 0.07); }
}
/** The head that looks for her: a ball with one large lens, two small ones and a microphone. */
function head(p: Parts) {
  p.put(CARBON, new SphereGeometry(0.105, 24, 16)).rod(P.dark, [0, 0, 0.05], [0, 0, 0.125], 0.074, 22).rod(P.black, [0, 0, 0.12], [0, 0, 0.127], 0.064, 22); p.box(MARK, [0.09, 0.012, 0.05], [0, 0.103, -0.02]); ring(p, P.zinc, [0, 0, 0.127], [0, 0, 1], 0.07, 0.006, 24);
  for (const x of [-1, 1]) p.rod(P.dark, [x * 0.062, 0.062, 0.04], [x * 0.062, 0.062, 0.115], 0.022, 12).rod(P.black, [x * 0.062, 0.062, 0.112], [x * 0.062, 0.062, 0.118], 0.017, 12); p.rod(P.zinc, [0, -0.075, 0.03], [0, -0.075, 0.13], 0.011, 8);
}

/** The company's guard drones, each with its searchlight. */
export function drones(stage: Stage, kit: Kit) {
  const { game, scene } = stage, map = smeared(), glow = glowTexture(), blur = new Solid({ name: 'drone blades', map, transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.5 });
  const discs = mergeGeometries(rotors.flatMap(([x, z]): BufferGeometry[] => [0.178, 0.2].map((y, n) => new CircleGeometry(BLADE, 36).rotateX(-Math.PI / 2).rotateY(n * 1.1 + x).translate(x, y, z))));
  const all = game.level.drones.map(() => {
    const body = new Group(), eye = new Solid({ name: 'drone lamp', color: 0x100a04, emissive: 0xffd9a0, emissiveIntensity: 5 }), iris = new Solid({ name: 'drone eye', color: 0x080303, emissive: 0xffd9a0, emissiveIntensity: 2, roughness: 0.1 });
    body.add(thing(kit, (p) => frame(kit, p)));
    const lens = new Mesh(new SphereGeometry(0.104, 22, 8, 0, 7, 1.57, 1.6), eye), blades = new Mesh(discs, blur); lens.position.set(0, -0.343, -0.08); lens.scale.y = 0.4;
    const still = thing(kit, (p) => { for (const [n, [x, z]] of rotors.entries()) for (const k of [0, 1]) p.put(CARBON, new CircleGeometry(1, 3).rotateX(-Math.PI / 2).scale(BLADE * 0.92, 1, 0.035), new Matrix4().makeRotationY(n * 0.9 + k * Math.PI).setPosition(x, 0.185, z)); }, false);
    // The yoke turns, the head in it nods. A thin line of light at the brow shows the mood.
    const yoke = new Group(), ball = new Group(); yoke.position.set(0, -0.12, 0.36); yoke.add(thing(kit, (p) => { p.rod(P.dark, [0, 0.1, 0], [0, 0.05, 0], 0.06, 16).box(CARBON, [0.28, 0.022, 0.06], [0, 0.045, 0]); for (const x of [-1, 1]) p.box(CARBON, [0.02, 0.15, 0.055], [x * 0.13, -0.02, 0]).rod(P.zinc, [x * 0.1, -0.05, 0], [x * 0.145, -0.05, 0], 0.024, 10); }));
    ball.position.y = -0.05; ball.add(thing(kit, head)); const pupil = new Mesh(new SphereGeometry(0.042, 16, 8, 0, 7, 0, 1.2).rotateX(Math.PI / 2), iris), brow = new Mesh(mergeGeometries([-1, 1].map((x) => new CircleGeometry(1, 3).scale(0.06, 0.008, 1).translate(x * 0.05, 0.106, 0.0))), iris); pupil.position.z = 0.096; brow.position.z = 0.062; ball.add(pupil, brow); yoke.add(ball);
    body.add(lens, blades, still, yoke);
    // Its mood also runs along the edge of the hull.
    const strips = new Mesh(mergeGeometries([-1, 1].flatMap((x) => [new BoxGeometry(0.006, 0.01, 0.24).translate(x * 0.2715, -0.02, 0.02), new BoxGeometry(0.006, 0.01, 0.2).rotateY(-x * 0.375).translate(x * 0.213, -0.02, 0.3), new BoxGeometry(0.05, 0.004, 0.012).translate(x * 0.1, -0.077, 0.34)])), iris); body.add(strips);
    const cone = new Mesh(new ConeGeometry(TUNE.sight, 1, 64, 1, true), glowing({ name: 'drone beam', ...OVER, fragmentNode: BEAM }, { day: 1, noise: stage.noise, lamp: new Vector3(), high: 1, wide: TUNE.sight, inside: 0 })), spot = new Mesh(new CircleGeometry(TUNE.sight, 72), glowing({ name: 'drone spot', ...OVER, fragmentNode: POOL }, { day: 1, noise: stage.noise })); spot.rotation.x = -Math.PI / 2;
    const halo = new Sprite(new SpriteMaterial({ name: 'halo', map: glow, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.4 })), gust = flurry('ground', 150, glow), dust = flurry('beam', 260, glow); halo.scale.setScalar(0.9);
    cone.renderOrder = 3; spot.renderOrder = 2; scene.add(body, cone, spot, halo, gust.grains, dust.grains); const light = new Vector3(); stage.lamp(light, 0xffcf94, 5);
    return { body, light, lamp: stage.lamps.at(-1)!, cone, spot, blades, still, eye, iris, yoke, ball, halo, gust, dust, power: 1, last: [0, 0] as [number, number], yaw: 0, lean: 0, tone: new Color(0xffb45a), look: [0, 0] as [number, number] };
  });
  const colors = { stun: new Color(0x5aa8e0), sees: new Color(0xff1c0a), watch: new Color(0xffa640) }, q = new Quaternion(), to = new Vector3(), SNOW = new Color(0.8, 0.87, 0.95), { damp } = MathUtils;
  stage.each(({ time, seconds, eye, focus, effects }) => {
    map.rotation = (time * 23) % 6.283; const day = Math.min(1, scene.environmentIntensity * 2.6);
    all.forEach((d, n) => {
      const s = game.drones[n]!, off = game.powerOff, stun = s.stun > 0, sees = s.sees > 0, ground = floorBelow(game, s.at), dx = s.at[0] - d.last[0], dz = s.at[2] - d.last[1];
      d.last = [s.at[0], s.at[2]]; d.tone.lerp(stun ? colors.stun : sees ? colors.sees : colors.watch, 1 - Math.exp(-seconds * (sees ? 16 : 5)));
      const speed = seconds > 0 ? Math.min(4, Math.hypot(dx, dz) / seconds) : 0, turn = (want: number, k: number) => { const a = want - d.yaw; d.yaw += Math.atan2(Math.sin(a), Math.cos(a)) * (1 - Math.exp(-seconds * k)); };
      if (sees) turn(Math.atan2(focus[0] - s.at[0], focus[2] - s.at[2]), 4); else if (speed > 0.3) turn(Math.atan2(dx, dz), 2.5);
      d.lean = damp(d.lean, off || stun ? 0 : speed * 0.06, 3, seconds); const shake = off || stun ? 0 : 1;
      d.body.position.set(s.at[0], s.at[1] + shake * (Math.sin(time * 3 + n) * 0.05 + Math.sin(time * 71) * 0.0025), s.at[2]); d.body.rotation.set(d.lean, d.yaw, stun ? Math.sin(time * 22) * 0.2 : off ? 0.25 : Math.sin(time * 1.3 + n * 2) * 0.03, 'YXZ');
      // The head: it finds her early and then does not let go; alone it searches in jerks.
      const near = Math.hypot(focus[0] - s.at[0], focus[1] - s.at[1], focus[2] - s.at[2]) < 15; let look: [number, number] = [0, 0.9];
      if (!off && !stun) { if (near) { to.set(focus[0], focus[1] + 0.7, focus[2]).sub(d.body.position).applyQuaternion(q.copy(d.body.quaternion).invert()); look = [Math.max(-2.4, Math.min(2.4, Math.atan2(to.x, to.z))), Math.atan2(-to.y, Math.hypot(to.x, to.z))]; } else { const t = time * 0.55 + n * 3, k = Math.floor(t), a = Math.sin(k * 7.3 + n), b = Math.sin((k + 1) * 7.3 + n); look = [(a + (b - a) * MathUtils.smoothstep(t - k, 0.55, 0.85)) * 1.1, 0.55 + 0.25 * Math.sin(k * 3.1)]; } }
      d.look[0] = damp(d.look[0], look[0], near ? 9 : 14, seconds); d.look[1] = damp(d.look[1], look[1], off ? 2 : 9, seconds); d.yoke.rotation.y = d.look[0]; d.ball.rotation.x = d.look[1];
      const live = off || stun ? 0 : 1; d.power = damp(d.power, live, live ? 6 : 12, seconds); const beat = sees ? 0.86 + 0.14 * Math.sin(time * 26) : 1, flicker = stun ? Math.random() * 0.5 : 1;
      d.light.set(s.at[0], s.at[1] - 1.3, s.at[2]); d.lamp.color.copy(d.tone); // Under it, or the lamp would burn out its own housing.
      d.blades.visible = !off; d.still.visible = off; d.eye.emissive.copy(d.tone); d.eye.emissiveIntensity = off ? 0 : 6.5 * Math.max(d.power * beat, 0.1 * flicker); d.iris.emissive.copy(d.tone); d.iris.emissiveIntensity = off ? 0 : (sees ? 7 : 2.4) * flicker;
      const top = s.at[1] - 0.37, h = Math.max(0.1, top - ground), visible = d.power > 0.02 && h > 0.6; d.cone.visible = d.spot.visible = d.dust.grains.visible = d.halo.visible = visible; d.gust.grains.visible = !off && h < 9;
      d.cone.scale.y = h; d.cone.position.set(s.at[0], ground + h / 2, s.at[2]); d.spot.position.set(s.at[0], ground + 0.075, s.at[2]); d.halo.position.set(s.at[0], top + 0.02, s.at[2]); d.halo.material.color.copy(d.tone); d.halo.material.opacity = 0.42 * d.power * beat;
      const c = d.cone.material.own, down = top - eye.y, r = Math.hypot(eye.x - s.at[0], eye.z - s.at[2]);
      for (const { material: { own } } of [d.cone, d.spot]) { own.tone.copy(d.tone).multiplyScalar(sees ? 1.35 : 1); own.time = time + n * 9; own.day = day; own.power = d.power * beat; }
      c.lamp.set(s.at[0], top, s.at[2]); c.high = h; c.inside = down > -0.05 && down < h && r < (TUNE.sight * down) / h + 0.12 ? 1 : 0;
      for (const f of [d.gust, d.dust]) { f.own.time = time + n * 5; f.own.base.set(s.at[0], ground, s.at[2]); f.own.high = h; }
      d.gust.own.tone.copy(SNOW).multiplyScalar(0.25 + 0.75 * day).lerp(d.tone, 0.18); d.gust.own.power = stun ? 0.4 : 1; d.dust.own.tone.copy(d.tone).multiplyScalar(1.6); d.dust.own.power = d.power;
      if (stun && Math.random() < 0.4) effects.sparkle(s.at, new Color(0x80c8ff), 1);
    });
  });
}
