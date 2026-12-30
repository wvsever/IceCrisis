import { AdditiveBlending, BufferAttribute, Color, Mesh, PlaneGeometry, Quaternion, ShaderMaterial, Vector3, type BufferGeometry, type Material, type Texture } from 'three';
import type { V3 } from '../sim/solid';
import { flowstone, frostFlower } from './nature-carve';
import { many, spread } from './nature-dressing';
import { chance } from './nature-relief';
import type { Stage } from './stage';
import { chunk, icicle, rough, type Spot } from './terrain';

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
  private readonly u = { uNoise: { value: null as Texture | null }, uTime: { value: 0 }, uShow: { value: 0 }, uColor: { value: new Color(0xdfeaf2) }, uHigh: { value: 0 } };
  private readonly sheets: Mesh[] = [];
  constructor(stage: Stage) {
    this.u.uNoise.value = stage.noise;
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: 'varying vec3 w; varying float far; void main() { w = (modelMatrix * vec4(position, 1.0)).xyz; vec4 p = viewMatrix * vec4(w, 1.0); far = -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying vec3 w; varying float far; uniform sampler2D uNoise; uniform float uTime, uShow, uHigh; uniform vec3 uColor;
        void main() { float up = w.y - uHigh; vec2 r = vec2(0.86, 0.51), p = vec2(dot(w.xz, r), dot(w.xz, vec2(-r.y, r.x))); p.y += sin(p.x * 0.35 + uTime * 0.4) * 0.25;
          float gust = smoothstep(0.42, 0.68, texture2D(uNoise, p * vec2(0.012, 0.021) - vec2(uTime * 0.05, 0.0)).r), a = texture2D(uNoise, p * vec2(0.05, 0.33) - vec2(uTime * (0.33 + up * 0.5), up)).r, b = texture2D(uNoise, p * vec2(0.13, 0.9) - vec2(uTime * 0.71, up * 3.0)).r;
          float k = smoothstep(0.42, 0.85, a * 0.65 + b * 0.4) * gust * uShow * exp(-up * 6.0) * smoothstep(1.0, 3.0, far) * smoothstep(34.0, 14.0, far); if (k < 0.004) discard; gl_FragColor = vec4(uColor, k);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    for (const y of [0.04, 0.09, 0.16, 0.26]) { const s = new Mesh(new PlaneGeometry(70, 70), m); s.rotation.x = -Math.PI / 2; s.userData.up = y; s.frustumCulled = false; stage.scene.add(s); this.sheets.push(s); }
  }
  update(time: number, eye: Vector3, high: number, show: number, color: Color) {
    this.u.uTime.value = time; this.u.uShow.value = show; this.u.uHigh.value = high; this.u.uColor.value.copy(color);
    for (const s of this.sheets) { s.visible = show > 0.01; s.position.set(eye.x, high + (s.userData.up as number), eye.z); }
  }
}

/** Shafts of light and drifting specks in the flooded rooms, seen while she dives. */
export function shafts(stage: Stage, noise: Texture, places: readonly V3[], long: number): (show: number) => void {
  const m = new ShaderMaterial({
    transparent: true, blending: AdditiveBlending, depthWrite: false, side: 2, uniforms: { uNoise: { value: noise }, uTime: { value: 0 }, uShow: { value: 0 } },
    vertexShader: 'varying vec2 u; varying float far; void main() { u = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); far = -p.z; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec2 u; varying float far; uniform sampler2D uNoise; uniform float uTime, uShow; void main() { float k = smoothstep(0.42, 0.8, texture2D(uNoise, vec2(u.x * 0.22 + uTime * 0.013, u.y * 0.05 + uTime * 0.01)).r * 0.6 + texture2D(uNoise, vec2(u.x * 0.5 - uTime * 0.017, 0.3)).r * 0.5); gl_FragColor = vec4(vec3(0.25, 0.75, 0.72) * k * 0.17 * uShow * pow(u.y, 1.3) * smoothstep(1.0, 0.94, u.y) * smoothstep(0.0, 0.25, u.x) * smoothstep(1.0, 0.75, u.x) * smoothstep(0.5, 2.5, far), 1.0); }',
  });
  places.forEach(([x, y, z], n) => { for (const turn of [0, 1.05, 2.1]) { const s = new Mesh(new PlaneGeometry(2.6, long).translate(0, -long / 2, 0), m); s.position.set(x, y, z); s.rotation.set(0.12 * Math.sin(n * 3), turn + n, 0.22); stage.scene.add(s); stage.each(() => { s.visible = m.uniforms.uShow!.value > 0; }); } });
  stage.each((f) => { m.uniforms.uTime!.value = f.time; });
  return (show) => { m.uniforms.uShow!.value = show; };
}
