import { AddEquation, AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CustomBlending, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, Points, Quaternion, ShaderMaterial, Shape, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TUNE, type Game } from '../sim/game';
import type { V3 } from '../sim/solid';
import { glowTexture } from './effects';
import type { Stage } from './stage';
import { turned } from './station-gear';
import { PAINT, sign, thing, Tone, type Kit, type Parts } from './station-steel';
import { ring } from './station-tower';

const P = PAINT, ARM = 0.86, BLADE = 0.4;
const rotors = [0, 1, 2, 3].map((n): [number, number] => [Math.cos(n * 1.571 + 0.785) * ARM, Math.sin(n * 1.571 + 0.785) * ARM]);
/** Woven carbon, the scarred paint of the shell, and the company's colour. */
const CARBON = new Tone(0x101214, 0.34, 0.25, 0), SHELL = new Tone(0x2f3532, 0.5, 0.12, 0.2), MARK = new Tone(0xa87a1e, 0.5, 0.05, 0.27);

/** Light lies over the picture and brightens it, so it shows on white snow as well as in the dark. */
const OVER = { transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const;
/** The beam as a volume: every line of sight is followed through the cone, past drifting ice dust. */
const beam = (noise: Texture) => new ShaderMaterial({
  ...OVER, side: DoubleSide, uniforms: { tone: { value: new Color() }, time: { value: 0 }, day: { value: 1 }, noise: { value: noise }, lamp: { value: new Vector3() }, high: { value: 1 }, wide: { value: TUNE.sight }, inside: { value: 0 }, power: { value: 1 } },
  vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
  fragmentShader: `varying vec3 w; uniform vec3 tone, lamp; uniform float time, day, high, wide, inside, power; uniform sampler2D noise;
    void main(){
      if (gl_FrontFacing == (inside > .5)) discard;
      vec3 d = w - cameraPosition; float here = length(d); d /= here; float k = wide / high; vec3 o = cameraPosition - lamp; float from = inside > .5 ? 0. : here, to = inside > .5 ? here : 99.;
      if (inside < .5) { float a = dot(d.xz, d.xz) - k * k * d.y * d.y, b = dot(o.xz, d.xz) - k * k * o.y * d.y, c = dot(o.xz, o.xz) - k * k * o.y * o.y, q = b * b - a * c; if (q > 0.) { q = sqrt(q); for (float s = -1.; s < 2.; s += 2.) { float t = (-b + s * q) / a; if (t > from + .02 && o.y + d.y * t < 0.) to = min(to, t); } } if (d.y < -1e-3) to = min(to, (-high - o.y) / d.y); if (to > 98.) discard; }
      float sum = 0., n = 16., step_ = (to - from) / n, jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5);
      for (float s = 0.; s < 16.; s++) { vec3 p = o + d * (from + (s + jitter) * step_); float down = -p.y; if (down < 0. || down > high) continue; float r = length(p.xz) / (k * down + .05);
        // Brightest in the middle and near the glass; its rim is soft.
        float core = exp(-r * r * 1.7) * smoothstep(1.02, .5, r), fall = 1.5 * exp(-down * 1.25) + .3 * exp(-down * .13);
        vec3 q = p + lamp; float dust = texture2D(noise, q.xy * vec2(.19, .12) + vec2(time * .02, time * .028)).r * texture2D(noise, q.zy * vec2(.27, .16) + vec2(-time * .024, time * .02)).r * 3.4;
        sum += core * fall * (.35 + dust) * step_; }
      float a = (1. - exp(-sum * .5)) * (inside > .5 ? .5 : smoothstep(.15, 1.6, here)) * power; gl_FragColor = vec4(tone * a * mix(.6, 1.25, day), a * mix(.2, .62, day));
    }`,
});
/** The light where it falls: hot in the middle, uneven like all old lenses, with an edge that one can read. */
const pool = (noise: Texture) => new ShaderMaterial({
  ...OVER, side: DoubleSide, uniforms: { tone: { value: new Color() }, time: { value: 0 }, day: { value: 1 }, noise: { value: noise }, power: { value: 1 } },
  vertexShader: 'varying vec2 q; varying vec3 w; void main(){ q = uv * 2. - 1.; vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
  fragmentShader: `varying vec2 q; varying vec3 w; uniform vec3 tone; uniform float time, day, power; uniform sampler2D noise;
    void main(){ float n = texture2D(noise, w.xz * .43).r, n2 = texture2D(noise, w.xz * 2.7).r, r = length(q) + (n - .5) * .035, ang = atan(q.y, q.x), glass = .93 + .07 * sin(ang * 3. + 1.) * sin(r * 9.);
      float edge = smoothstep(1., .86, r), a = edge * (.17 + .4 * exp(-r * r * 3.6) + .4 * pow(smoothstep(.55, .93, r), 2.)) * glass * (.82 + .24 * n + .14 * n2);
      a *= power; gl_FragColor = vec4(tone * a * mix(.75, 1.22, day), a * mix(.12, .95, day)); }`,
});
/** Snow that the rotors blow outward over the ground, and ice dust that glints in the beam. All of it moves in the vertex shader. */
function flurry(kind: 'ground' | 'beam', count: number, map: Texture) {
  const g = new BufferGeometry(), seed = Array.from({ length: count * 4 }, (_, n) => { const v = Math.sin(n * 91.17 + 3.1) * 43758.5; return v - Math.floor(v); });
  g.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3)); g.setAttribute('seed', new Float32BufferAttribute(seed, 4));
  const m = new ShaderMaterial({ transparent: true, depthWrite: false, ...(kind === 'beam' ? { blending: AdditiveBlending } : {}), uniforms: { map: { value: map }, time: { value: 0 }, tone: { value: new Color() }, base: { value: new Vector3() }, high: { value: 1 }, wide: { value: TUNE.sight }, power: { value: 1 } },
    vertexShader: `attribute vec4 seed; uniform float time, high, wide, power; uniform vec3 base; varying float a; void main(){ vec3 p; float size;
      ${kind === 'ground' ? `float life = 1.1 + seed.x * 1.3, t = fract(time / life + seed.y), ang = seed.z * 6.283 + t * (.7 + seed.w) + floor(time / life + seed.y) * 2.4, r = .35 + (1. - pow(1. - t, 2.)) * (1.9 + 2.2 * seed.w);
        p = base + vec3(cos(ang) * r, .05 + t * t * (.25 + 1.1 * seed.x) + .03, sin(ang) * r); size = .07 + t * (.22 + .5 * seed.w); a = smoothstep(0., .12, t) * pow(1. - t, 1.4) * .42 * power * smoothstep(9.5, 3.5, high);`
      : `float down = pow(fract(seed.x + time * (.018 + .03 * seed.w)), .8) * high, r = sqrt(seed.y) * wide * down / high, ang = seed.z * 6.283 + time * (.25 + seed.w * .5); p = base + vec3(cos(ang) * r, high - down, sin(ang) * r); p.x += sin(time * .9 + seed.w * 40.) * .08;
        size = .012 + .018 * seed.w; float q = r / (wide * down / high + .01); a = (1. - q * q) * (.35 + 1.4 * exp(-down * .6)) * (.25 + .75 * pow(.5 + .5 * sin(time * (3. + seed.w * 6.) + seed.z * 50.), 6.)) * power;`}
      vec4 e = viewMatrix * vec4(p, 1.); a *= smoothstep(.3, 1.6, -e.z); gl_Position = projectionMatrix * e; gl_PointSize = clamp(size * 1100. / max(.2, -e.z), ${kind === 'beam' ? '1.4, 9.' : '1., 240.'}); }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 tone; varying float a; void main(){ float k = texture2D(map, gl_PointCoord).a * a; if (k < .004) discard; gl_FragColor = vec4(tone, k); }` });
  const p = new Points(g, m); p.frustumCulled = false; p.renderOrder = 4; return { points: p, u: m.uniforms };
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
export function floorBelow(game: Game, p: V3) { let y = -8; for (const b of game.level.boxes) if (b.on && p[0] > b.min[0] && p[0] < b.max[0] && p[2] > b.min[2] && p[2] < b.max[2] && b.max[1] < p[1]) y = Math.max(y, b.max[1]); return y; }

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
  const { game, scene } = stage, map = smeared(), glow = glowTexture(), blur = new MeshStandardMaterial({ map, transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.5 });
  const discs = mergeGeometries(rotors.flatMap(([x, z]): BufferGeometry[] => [0.178, 0.2].map((y, n) => new CircleGeometry(BLADE, 36).rotateX(-Math.PI / 2).rotateY(n * 1.1 + x).translate(x, y, z))));
  const all = game.level.drones.map(() => {
    const body = new Group(), eye = new MeshStandardMaterial({ color: 0x100a04, emissive: 0xffd9a0, emissiveIntensity: 5 }), iris = new MeshStandardMaterial({ color: 0x080303, emissive: 0xffd9a0, emissiveIntensity: 2, roughness: 0.1 });
    body.add(thing(kit, (p) => frame(kit, p)));
    const lens = new Mesh(new SphereGeometry(0.104, 22, 8, 0, 7, 1.57, 1.6), eye), blades = new Mesh(discs, blur); lens.position.set(0, -0.343, -0.08); lens.scale.y = 0.4;
    const still = thing(kit, (p) => { for (const [n, [x, z]] of rotors.entries()) for (const k of [0, 1]) p.put(CARBON, new CircleGeometry(1, 3).rotateX(-Math.PI / 2).scale(BLADE * 0.92, 1, 0.035), new Matrix4().makeRotationY(n * 0.9 + k * Math.PI).setPosition(x, 0.185, z)); }, false);
    // The yoke turns, the head in it nods. A thin line of light at the brow shows the mood.
    const yoke = new Group(), ball = new Group(); yoke.position.set(0, -0.12, 0.36); yoke.add(thing(kit, (p) => { p.rod(P.dark, [0, 0.1, 0], [0, 0.05, 0], 0.06, 16).box(CARBON, [0.28, 0.022, 0.06], [0, 0.045, 0]); for (const x of [-1, 1]) p.box(CARBON, [0.02, 0.15, 0.055], [x * 0.13, -0.02, 0]).rod(P.zinc, [x * 0.1, -0.05, 0], [x * 0.145, -0.05, 0], 0.024, 10); }));
    ball.position.y = -0.05; ball.add(thing(kit, head)); const pupil = new Mesh(new SphereGeometry(0.042, 16, 8, 0, 7, 0, 1.2).rotateX(Math.PI / 2), iris), brow = new Mesh(mergeGeometries([-1, 1].map((x) => new CircleGeometry(1, 3).scale(0.06, 0.008, 1).translate(x * 0.05, 0.106, 0.0))), iris); pupil.position.z = 0.096; brow.position.z = 0.062; ball.add(pupil, brow); yoke.add(ball);
    body.add(lens, blades, still, yoke);
    // Its mood also runs along the edge of the hull.
    const strips = new Mesh(mergeGeometries([-1, 1].flatMap((x) => [new BoxGeometry(0.006, 0.01, 0.24).translate(x * 0.2715, -0.02, 0.02), new BoxGeometry(0.006, 0.01, 0.2).rotateY(-x * 0.375).translate(x * 0.213, -0.02, 0.3), new BoxGeometry(0.05, 0.004, 0.012).translate(x * 0.1, -0.077, 0.34)])), iris); body.add(strips);
    const cone = new Mesh(new ConeGeometry(TUNE.sight, 1, 64, 1, true), beam(stage.noise)), spot = new Mesh(new CircleGeometry(TUNE.sight, 72), pool(stage.noise)); spot.rotation.x = -Math.PI / 2;
    const halo = new Sprite(new SpriteMaterial({ map: glow, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.4 })), gust = flurry('ground', 150, glow), dust = flurry('beam', 260, glow); halo.scale.setScalar(0.9);
    cone.renderOrder = 3; spot.renderOrder = 2; scene.add(body, cone, spot, halo, gust.points, dust.points); const light = new Vector3(); stage.lamp(light, 0xffcf94, 5);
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
      const top = s.at[1] - 0.37, h = Math.max(0.1, top - ground), visible = d.power > 0.02 && h > 0.6; d.cone.visible = d.spot.visible = d.dust.points.visible = d.halo.visible = visible; d.gust.points.visible = !off && h < 9;
      d.cone.scale.y = h; d.cone.position.set(s.at[0], ground + h / 2, s.at[2]); d.spot.position.set(s.at[0], ground + 0.075, s.at[2]); d.halo.position.set(s.at[0], top + 0.02, s.at[2]); d.halo.material.color.copy(d.tone); d.halo.material.opacity = 0.42 * d.power * beat;
      const c = (d.cone.material as ShaderMaterial).uniforms, down = top - eye.y, r = Math.hypot(eye.x - s.at[0], eye.z - s.at[2]);
      for (const m of [d.cone, d.spot]) { const u = (m.material as ShaderMaterial).uniforms; u.tone!.value.copy(d.tone).multiplyScalar(sees ? 1.35 : 1); u.time!.value = time + n * 9; u.day!.value = day; u.power!.value = d.power * beat; }
      (c.lamp!.value as Vector3).set(s.at[0], top, s.at[2]); c.high!.value = h; c.inside!.value = down > -0.05 && down < h && r < (TUNE.sight * down) / h + 0.12 ? 1 : 0;
      for (const f of [d.gust, d.dust]) { f.u.time!.value = time + n * 5; (f.u.base!.value as Vector3).set(s.at[0], ground, s.at[2]); f.u.high!.value = h; }
      d.gust.u.tone!.value.copy(SNOW).multiplyScalar(0.25 + 0.75 * day).lerp(d.tone, 0.18); d.gust.u.power!.value = stun ? 0.4 : 1; d.dust.u.tone!.value.copy(d.tone).multiplyScalar(1.6); d.dust.u.power!.value = d.power;
      if (stun && Math.random() < 0.4) effects.sparkle(s.at, new Color(0x80c8ff), 1);
    });
  });
}
