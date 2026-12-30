import { BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, Vector3, type Scene, type Texture } from 'three';
import { rough } from './terrain';

/** Snow mountains far behind the ice, in three layers that pale in the haze. They stay as far away as the sky. */
export class Horizon {
  private readonly u = { uNoise: { value: null as Texture | null }, uSun: { value: new Vector3() }, uHaze: { value: new Color() }, uNight: { value: 0 } };
  private readonly ranges: Mesh[] = [];
  constructor(scene: Scene, noise: Texture, high: number) {
    this.u.uNoise.value = noise;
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
      const m = new Mesh(g, new ShaderMaterial({
        uniforms: { ...this.u, uFar: { value: haze } }, side: 2,
        vertexShader: 'varying vec3 p, nn; void main() { p = position; nn = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 p, nn; uniform sampler2D uNoise; uniform vec3 uSun, uHaze; uniform float uNight, uFar;
          void main() { vec3 n = normalize(nn); if (n.y < 0.0) n = -n; float along = atan(p.z, p.x) * 40.0, a = texture2D(uNoise, vec2(along, p.y) * 0.031).r, b = texture2D(uNoise, vec2(along * 0.7, p.y * 0.25 + along * 0.2) * 0.17).r;
            n = normalize(n + vec3(b - 0.5, 0.0, a - 0.5) * 0.9);
            // Rock shows where it is too steep for snow, in bands that lean with the layers of the stone.
            float rock = smoothstep(0.62, 0.42, n.y + (a - 0.5) * 0.5) * smoothstep(0.35, 0.6, b + (a - 0.5) * 0.4); vec3 c = mix(vec3(0.72, 0.78, 0.84), mix(vec3(0.16, 0.18, 0.21), vec3(0.4, 0.44, 0.49), uNight * 0.6), rock);
            float sun = max(dot(n, uSun), 0.0); c *= mix(vec3(0.42, 0.52, 0.64) + vec3(1.25, 1.08, 0.88) * sun, vec3(0.035, 0.055, 0.085) + vec3(0.1, 0.13, 0.17) * sun, uNight);
            float mist = clamp(uFar + (1.0 - uFar) * exp(-max(p.y, 0.0) * 0.13), 0.0, 1.0); gl_FragColor = vec4(mix(c, uHaze, mist * mix(1.0, 0.95, uNight)), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }));
      m.frustumCulled = false; scene.add(m); this.ranges.push(m);
    }
  }
  update(eye: Vector3, sun: Vector3, haze: Color, night: number, wet: boolean) {
    this.u.uSun.value.copy(sun); this.u.uHaze.value.copy(haze); this.u.uNight.value = night;
    for (const r of this.ranges) { r.position.set(eye.x, 0, eye.z); r.visible = !wet; }
  }
}
