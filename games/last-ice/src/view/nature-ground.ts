import { AdditiveBlending, BufferAttribute, Color, DoubleSide, Mesh, PlaneGeometry, Quaternion, Vector3, type BufferGeometry, type Material, type Texture } from 'three';
import { NodeMaterial } from 'three/webgpu';
import type { V3 } from '../sim/solid';
import { flowstone, frostFlower } from './nature-carve';
import { many, spread } from './nature-dressing';
import { chance } from './nature-relief';
import type { Stage } from './stage';
import { chunk, icicle, rough, type Spot } from './terrain';
import { Discard, dot, exp, Fn, positionView, positionWorld, pow, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4, type N } from './tsl';

const UP = new Vector3(0, 1, 0);
type Places = Parameters<typeof many>[3];
/** Snow and ice that is drawn many times has the same `air` everywhere: hidden, cave, covered with snow. */
const still = (g: BufferGeometry, air: V3) => { const n = g.attributes.position!.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) a.set(air, k * 3); g.setAttribute('air', new BufferAttribute(a, 3)); return g; };
/** A floor where loose snow lies: x, z from and to, height, cave. */
export type Floor = readonly [number, number, number, number, number, boolean];

/** Crumbs and small lumps of snow, too low to notice when she walks through them. */
export function crumbs(stage: Stage, floors: readonly Floor[], snow: Material, each: number) {
  const random = chance(301);
  for (const cave of [false, true]) {
    const places: Places = [];
    for (const [x0, x1, z0, z1, y, dark] of floors) {
      if (dark !== cave) continue;
      for (let n = 0; n < (x1 - x0) * (z1 - z0) * each; n++) {
        const x = x0 + 0.15 + random() * (x1 - x0 - 0.3), z = z0 + 0.15 + random() * (z1 - z0 - 0.3); if (random() > (rough(x * 1.4, 3, z * 1.4) - 0.36) * 2.6) continue;
        // Each heap has one larger piece and what broke off it.
        const big = 0.03 + random() ** 4 * 0.15; for (let k = 0; k < 4; k++) { const s = k ? big * (0.15 + random() * 0.4) : big, a = random() * 6.3, r = k ? big * (0.7 + random() * 2.5) : 0; places.push({ at: new Vector3(x + Math.cos(a) * r, y + s * 0.06, z + Math.sin(a) * r), turn: new Quaternion().set(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize(), size: new Vector3(s, s * 0.6, s) }); }
      }
    }
    for (const big of [true, false]) { const some = places.filter((p) => p.size.x > 0.055 === big); if (some.length) spread(stage, still(chunk(9, big ? 1 : 0), [0.1, cave ? 1 : 0, 1]), snow, some, false, 15); }
  }
}

/** Small icicles under the lip of every ledge; they hang where the wall has worn back. */
export function drips(stage: Stage, lips: readonly Spot[], ice: Material) {
  const random = chance(83), places: Places = [];
  for (const e of lips) {
    if (rough(e.at[0] * 2.1, e.at[1], e.at[2] * 2.1) < 0.46) continue;
    const l = Math.hypot(...e.out), n = 1 + Math.floor(random() * 3);
    for (let k = 0; k < n; k++) { const long = Math.min(0.55, e.high * 0.6) * (0.2 + random() ** 1.6 * 0.8), w = 0.16 + long * 0.35, slide = (random() - 0.5) * 0.34, back = 0.03 + random() * 0.05;
      places.push({ at: new Vector3(e.at[0] - (e.out[0] / l) * back + (e.out[1] / l) * slide, e.at[1] + 0.03, e.at[2] - (e.out[1] / l) * back + (e.out[0] / l) * slide), turn: new Quaternion().setFromAxisAngle(UP, random() * 6.3), size: new Vector3(w, long, w) }); }
  }
  if (places.length) spread(stage, icicle(5, 4), ice, places, false);
}

/** Frozen waterfalls on the walls of the caves. x, height of the top, z, height of the foot, width, and the way they face. */
export function falls(stage: Stage, list: readonly (readonly [number, number, number, number, number, number])[], ice: Material) {
  for (const [n, [x, top, z, foot, wide, face]] of list.entries()) { const m = new Mesh(still(flowstone(wide, top - foot, n + 1), [0.12, 1, 0]), ice); m.position.set(x, top, z); m.rotation.y = face; stage.add(m); }
}

/** Frost feathers that grow where the sea has just frozen. */
export function flowers(stage: Stage, places: readonly V3[], ice: Material) {
  const random = chance(61);
  spread(stage, frostFlower(), ice, places.map((p) => { const s = 0.05 + random() * 0.09; return { at: new Vector3(...p), turn: new Quaternion().setFromAxisAngle(UP, random() * 6.3), size: new Vector3(s, s * 0.8, s) }; }), false);
}

/** Loose snow that the wind drives over the ground in long veils. */
export class Drift {
  private readonly u = { time: uniform(0), show: uniform(0), color: uniform(new Color(0xdfeaf2)), high: uniform(0) };
  private readonly sheets: Mesh[] = [];
  constructor(stage: Stage) {
    const { time, show, color, high } = this.u, noise = texture(stage.noise), read = (p: N) => noise.sample(p).r;
    const m = Object.assign(new NodeMaterial(), { name: 'drifting snow', transparent: true, depthWrite: false, fog: false, lights: false, fragmentNode: Fn(() => {
      const w = positionWorld, far = positionView.z.negate(), up = w.y.sub(high), p = vec2(dot(w.xz, vec2(0.86, 0.51)), dot(w.xz, vec2(-0.51, 0.86))).toVar(); p.y.addAssign(sin(p.x.mul(0.35).add(time.mul(0.4))).mul(0.25));
      const gust = smoothstep(0.42, 0.68, read(p.mul(vec2(0.012, 0.021)).sub(vec2(time.mul(0.05), 0)))), a = read(p.mul(vec2(0.05, 0.33)).sub(vec2(time.mul(up.mul(0.5).add(0.33)), up))), b = read(p.mul(vec2(0.13, 0.9)).sub(vec2(time.mul(0.71), up.mul(3))));
      const k = smoothstep(0.42, 0.85, a.mul(0.65).add(b.mul(0.4))).mul(gust).mul(show).mul(exp(up.mul(-6))).mul(smoothstep(1, 3, far)).mul(smoothstep(14, 34, far).oneMinus()).toVar(); Discard(k.lessThan(0.004)); return vec4(color, k);
    })() });
    for (const y of [0.04, 0.09, 0.16, 0.26]) { const s = new Mesh(new PlaneGeometry(70, 70), m); s.rotation.x = -Math.PI / 2; s.userData.up = y; s.frustumCulled = false; stage.scene.add(s); this.sheets.push(s); }
  }
  update(time: number, eye: Vector3, high: number, show: number, color: Color) {
    this.u.time.value = time; this.u.show.value = show; this.u.high.value = high; this.u.color.value.copy(color);
    for (const s of this.sheets) { s.visible = show > 0.01; s.position.set(eye.x, high + (s.userData.up as number), eye.z); }
  }
}

/** Shafts of light and drifting specks in the flooded rooms, seen while she dives. */
export function shafts(stage: Stage, noise: Texture, places: readonly V3[], long: number): (show: number) => void {
  const time = uniform(0), shown = uniform(0), picture = texture(noise);
  const m = Object.assign(new NodeMaterial(), { name: 'light through ice', transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, forceSinglePass: true, fog: false, lights: false, fragmentNode: Fn(() => {
    const u = uv(), far = positionView.z.negate(), k = smoothstep(0.42, 0.8, picture.sample(vec2(u.x.mul(0.22).add(time.mul(0.013)), u.y.mul(0.05).add(time.mul(0.01)))).r.mul(0.6).add(picture.sample(vec2(u.x.mul(0.5).sub(time.mul(0.017)), 0.3)).r.mul(0.5)));
    return vec4(vec3(0.25, 0.75, 0.72).mul(k).mul(0.17).mul(shown).mul(pow(u.y.max(0), 1.3)).mul(smoothstep(0.94, 1, u.y).oneMinus()).mul(smoothstep(0, 0.25, u.x)).mul(smoothstep(0.75, 1, u.x).oneMinus()).mul(smoothstep(0.5, 2.5, far)), 1);
  })() });
  places.forEach(([x, y, z], n) => { for (const turn of [0, 1.05, 2.1]) { const s = new Mesh(new PlaneGeometry(2.6, long).translate(0, -long / 2, 0), m); s.position.set(x, y, z); s.rotation.set(0.12 * Math.sin(n * 3), turn + n, 0.22); stage.scene.add(s); stage.each(() => { s.visible = shown.value > 0; }); } });
  stage.each((f) => { time.value = f.time; });
  return (show) => { shown.value = show; };
}
