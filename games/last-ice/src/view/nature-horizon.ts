import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, Vector3, type Scene, type Texture } from 'three';
import { NodeMaterial } from 'three/webgpu';
import { place } from './light-screen';
import { rough } from './terrain';
import { atan, clamp, dot, exp, float, Fn, max, mix, normalGeometry, normalize, positionGeometry, select, smoothstep, uniform, vec2, vec3, vec4, type N } from './tsl';

/** Snow mountains far behind the ice, in three layers that pale in the haze. They stay as far away as the sky. */
export class Horizon {
  private readonly u = { noise: place(), sun: uniform(new Vector3()), haze: uniform(new Color()), night: uniform(0) };
  private readonly ranges: Mesh[] = [];
  constructor(scene: Scene, noise: Texture, high: number) {
    this.u.noise.value = noise;
    for (const [n, [near, wide, tall, haze]] of ([[250, 40, 0.45, 0.5], [300, 45, 0.8, 0.68], [345, 45, 1.25, 0.82]] as const).entries()) {
      const around = 720, rows = 16, points: number[] = [], index: number[] = [];
      for (let j = 0; j <= rows; j++) for (let i = 0; i < around; i++) {
        const a = (i / around) * Math.PI * 2, t = j / rows, r = near + t * wide, c = Math.cos(a), s = Math.sin(a), x = c * r * 0.03 + n * 31, z = s * r * 0.03;
        // Ridged in several sizes, with broad gaps where a valley or a glacier comes down to the sea.
        const fold = (k: number, w: number) => 1 - Math.abs(rough(x * k + w, w, z * k) * 2 - 1), mass = Math.max(0, rough(c * 5 + n * 7, 2, s * 5) - 0.3) * 1.9, h = (fold(1, 3) ** 2 * 0.6 + fold(2.3, 11) ** 1.6 * 0.28 + fold(5.5, 17) * 0.12 + fold(13, 23) * 0.05) * mass;
        points.push(c * r, h * high * tall * Math.sin(Math.min(1, t * 1.25) * Math.PI / 2) ** 1.3 * (t > 0.85 ? (1 - t) / 0.15 * 0.4 + 0.6 : 1) - 1, s * r);
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) { const a = j * around + i, b = j * around + (i + 1) % around; index.push(a, a + around, b, b, a + around, b + around); }
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); g.setIndex(index); g.computeVertexNormals();
      const m = new Mesh(g, Object.assign(new NodeMaterial(), { name: 'horizon', side: DoubleSide, fog: false, lights: false, fragmentNode: this.paint(haze) }));
      m.frustumCulled = false; m.userData.outside = true; scene.add(m); this.ranges.push(m);
    }
  }
  /** `far`: how much of the range the haze hides at its top. */
  private paint(far: number): N {
    const { noise, sun, haze, night } = this.u;
    return Fn(() => {
      const p = positionGeometry, n = normalize(normalGeometry).toVar(), along = atan(p.z, p.x).mul(40).toVar(), a = noise.sample(vec2(along, p.y).mul(0.031)).r.toVar(), b = noise.sample(vec2(along.mul(0.7), p.y.mul(0.25).add(along.mul(0.2))).mul(0.17)).r.toVar();
      n.assign(select(n.y.lessThan(0), n.negate(), n)); n.assign(normalize(n.add(vec3(b.sub(0.5), 0, a.sub(0.5)).mul(0.9))));
      // Rock shows where it is too steep for snow, in bands that lean with the layers of the stone.
      const rock = smoothstep(0.42, 0.62, n.y.add(a.sub(0.5).mul(0.5))).oneMinus().mul(smoothstep(0.35, 0.6, b.add(a.sub(0.5).mul(0.4)))), c = mix(vec3(0.72, 0.78, 0.84), mix(vec3(0.16, 0.18, 0.21), vec3(0.4, 0.44, 0.49), night.mul(0.6)), rock);
      const lit = max(dot(n, sun), 0).toVar(), light = mix(vec3(0.42, 0.52, 0.64).add(vec3(1.25, 1.08, 0.88).mul(lit)), vec3(0.035, 0.055, 0.085).add(vec3(0.1, 0.13, 0.17).mul(lit)), night);
      const mist = clamp(float(1 - far).mul(exp(max(p.y, 0).mul(-0.13))).add(far), 0, 1); return vec4(mix(c.mul(light), haze, mist.mul(mix(1, 0.95, night))), 1);
    })();
  }
  update(eye: Vector3, sun: Vector3, haze: Color, night: number, wet: boolean) {
    this.u.sun.value.copy(sun); this.u.haze.value.copy(haze); this.u.night.value = night;
    for (const r of this.ranges) { r.position.set(eye.x, 0, eye.z); r.visible = !wet; }
  }
}
