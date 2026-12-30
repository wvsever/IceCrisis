import {
  BackSide, BufferAttribute, BufferGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, DirectionalLight, FogExp2, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, Quaternion, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3, type Object3D, type Texture, type WebGLRenderer,
} from 'three';
import { distanceToLine, FLOES, LANE, LENGTH, pointAt, SHORE } from '../sim/track.ts';
import { iceMaterial, noiseTexture, waterMaterial } from './materials.ts';
import type { Models } from './models.ts';

const SUN = new Vector3(-0.55, 0.42, -0.5).normalize(), UP = new Vector3(0, 1, 0);
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The pack ice, the channel through it and the light. */
export class World {
  readonly scene = new Scene();
  readonly noise: Texture = noiseTexture();
  private readonly sun = new DirectionalLight(0xffdcae, 3);
  private readonly water = waterMaterial(this.noise);
  private readonly ice = iceMaterial(this.noise, { light: 0xbfe6f0, deep: 0x2a7da6, glow: 0.07 });
  private readonly sky: ShaderMaterial;
  private readonly dome: Mesh;
  private readonly floes: Object3D[] = [];
  private seed = 5;

  constructor(renderer: WebGLRenderer) {
    const { scene } = this;
    scene.fog = new FogExp2(0xb7cad6, 0.0042);
    this.sky = new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false, uniforms: { uNoise: { value: this.noise }, uTime: { value: 0 }, uSun: { value: SUN } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform sampler2D uNoise; uniform float uTime; uniform vec3 uSun;
        void main(){ vec3 n = normalize(d); float h = max(n.y, 0.0), s = max(dot(n, uSun), 0.0);
          vec3 c = mix(vec3(.72,.76,.79), vec3(.34,.56,.74), smoothstep(0.,.22,h)); c = mix(c, vec3(.09,.25,.48), smoothstep(.2,.9,h));
          c += vec3(1.,.66,.36) * (pow(s, 7.) * .24 + pow(s, 60.) * .5) + vec3(1.,.9,.75) * smoothstep(.9994,.9998,s) * 4.;
          vec2 p = n.xz / (h + .16); float k = texture2D(uNoise, p * .055 + uTime * .0006).r * .7 + texture2D(uNoise, p * .16 - uTime * .0009).r * .3;
          c = mix(c, mix(vec3(.66,.72,.79), vec3(1.,.95,.89), k), smoothstep(.52,.8,k) * .7 * smoothstep(.02,.2,h));
          gl_FragColor = vec4(c, 1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
        }`,
    });
    this.dome = new Mesh(new SphereGeometry(700, 48, 24), this.sky); this.dome.renderOrder = -1;
    const skies = new Scene(); skies.add(this.dome);
    const pmrem = new PMREMGenerator(renderer); scene.environment = pmrem.fromScene(skies, 0, 1, 2000).texture; pmrem.dispose();
    scene.add(this.dome);

    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.05;
    Object.assign(this.sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120 });
    scene.add(this.sun, this.sun.target, new HemisphereLight(0xc8e4f5, 0x5d8296, 0.9));

    const sea = new Mesh(new PlaneGeometry(1500, 1500), this.water); sea.rotation.x = -Math.PI / 2; sea.receiveShadow = true; scene.add(sea);
    const pack = new Mesh(this.packIce(), this.ice); pack.receiveShadow = pack.castShadow = true; scene.add(pack);
    this.slush(); this.buoys(); this.gate();
  }

  private random() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }

  /** Snow-covered ice everywhere except in the channel. */
  private packIce() {
    const { data, width: size } = this.noise.image as { data: Uint8Array; width: number };
    const wave = (x: number, z: number, scale: number) => {
      const u = ((x * scale) % 1 + 1) % 1 * size, v = ((z * scale) % 1 + 1) % 1 * size, i = Math.floor(u), j = Math.floor(v), at = (a: number, b: number) => data[((b % size) * size + (a % size)) * 4]! / 255;
      return (at(i, j) * (1 - u + i) + at(i + 1, j) * (u - i)) * (1 - v + j) + (at(i, j + 1) * (1 - u + i) + at(i + 1, j + 1) * (u - i)) * (v - j);
    };
    // The picture is too rough for hills from near by, so they come from a wider average.
    const soft = (x: number, z: number) => { let sum = 0; for (const [a, b] of [[0, 0], [5, 2], [-5, -2], [2, -5], [-2, 5], [9, -4], [-9, 4], [4, 9], [-4, -9]] as const) sum += wave(x + a, z + b, 0.017); return sum / 9; };
    const CELL = 1.25, W = 300, H = 236, x0 = -188, z0 = -152, at = new Float32Array((W + 1) * (H + 1) * 3), index: number[] = [];
    for (let j = 0, n = 0; j <= H; j++) for (let i = 0; i <= W; i++, n += 3) {
      const x = x0 + i * CELL, z = z0 + j * CELL, d = distanceToLine(x, z) - SHORE + (wave(x, z, 0.06) - 0.5) * 1.6;
      const rim = smooth(0, 26, Math.min(i, W - i, j, H - j) * CELL + (wave(x, z, 0.013) - 0.62) * 40);
      const hills = Math.max(0, soft(x, z) - 0.44) * 17 * smooth(3, 18, d) + (wave(x, z, 0.05) - 0.5) * 0.9 * smooth(1, 4, d);
      at.set([x, -1.6 + smooth(-0.6, 1.1, d) * (2.35 + hills) * rim, z], n);
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const a = j * (W + 1) + i, b = a + 1, c = a + W + 1, e = c + 1;
      if (Math.max(at[a * 3 + 1]!, at[b * 3 + 1]!, at[c * 3 + 1]!, at[e * 3 + 1]!) > -0.1) index.push(a, c, b, b, c, e);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setIndex(index); g.computeVertexNormals();
    return g;
  }

  private slush() {
    const g = new CylinderGeometry(0.5, 0.42, 0.3, 7), p = g.attributes.position!;
    for (let n = 0; n < p.count; n++) { const a = Math.atan2(p.getZ(n), p.getX(n)), k = 1 + 0.22 * Math.sin(a * 3 + 1); p.setX(n, p.getX(n) * k); p.setZ(n, p.getZ(n) * k); }
    const count = 1500, bits = new InstancedMesh(g, this.ice, count), m = new Matrix4(), q = new Quaternion();
    for (let n = 0; n < count; n++) {
      const side = (LANE + 0.7 + Math.sqrt(this.random()) * (SHORE - LANE - 0.6)) * (n % 2 ? 1 : -1), at = pointAt(this.random() * LENGTH, side), s = 0.35 + this.random() ** 2 * 1.5;
      bits.setMatrixAt(n, m.compose(new Vector3(at.x, 0.01, at.z), q.setFromAxisAngle(UP, this.random() * 6.3), new Vector3(s, 0.5 + s * 0.3, s * (0.7 + this.random() * 0.5))));
    }
    bits.receiveShadow = true; this.scene.add(bits);
  }

  /** Red on the left, yellow on the right, as seen by the racers. */
  private buoys() {
    const each = 9, count = Math.floor(LENGTH / each), body = new ConeGeometry(0.42, 1.25, 14), foot = new CylinderGeometry(0.55, 0.5, 0.35, 16), m = new Matrix4();
    for (const [side, color] of [[-LANE, 0xe8331c], [LANE, 0xffc414]] as const) {
      const paint = new MeshStandardMaterial({ color, roughness: 0.4 }), a = new InstancedMesh(body, paint, count), b = new InstancedMesh(foot, paint, count);
      for (let n = 0; n < count; n++) { const p = pointAt((n / count) * LENGTH, side); a.setMatrixAt(n, m.makeTranslation(p.x, 0.82, p.z)); b.setMatrixAt(n, m.makeTranslation(p.x, 0.12, p.z)); }
      a.castShadow = b.castShadow = true; this.scene.add(a, b);
    }
  }

  private gate() {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 160;
    const x = c.getContext('2d')!; x.fillStyle = '#0b2b3c'; x.fillRect(0, 0, 2048, 160);
    for (let n = 0; n < 128; n++) for (const row of [0, 1, 8, 9]) { x.fillStyle = (n + row) % 2 ? '#f4f8fa' : '#10181c'; x.fillRect(n * 16, row * 16, 16, 16); }
    x.fillStyle = '#f4f8fa'; x.font = '800 86px "Segoe UI", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const at of [340, 1024, 1708]) x.fillText('ICE RACE', at, 84);
    const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
    const p = pointAt(0), g = new Group(), wide = 2 * LANE + 3, steel = new MeshStandardMaterial({ color: 0xd8dfe2, roughness: 0.4, metalness: 0.3 }), cloth = new MeshStandardMaterial({ map, roughness: 0.8 });
    for (const turn of [0, Math.PI]) { const banner = new Mesh(new PlaneGeometry(wide, 2.1), cloth); banner.position.set(0, 6.4, turn ? -0.12 : 0.12); banner.rotation.y = turn; banner.castShadow = true; g.add(banner); }
    for (const side of [-1, 1]) { const post = new Mesh(new CylinderGeometry(0.22, 0.28, 9, 14), steel); post.position.set((side * wide) / 2, 3.2, 0); post.castShadow = true; g.add(post); }
    g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(p.tx, p.tz); this.scene.add(g);
  }

  /** Adds what comes from the model files. */
  furnish(models: Models) {
    for (const f of FLOES) {
      const o = models.floe.clone(); o.traverse((m) => { if (m instanceof Mesh) m.castShadow = m.receiveShadow = true; });
      o.position.set(f.x, 0.05, f.z); o.rotation.y = f.turn; o.scale.set(1.02, 1.5, 1.02); this.scene.add(o); this.floes.push(o);
    }
    const berg = models.berg.getObjectByProperty('isMesh', true) as Mesh, put = (x: number, z: number, s: number, y: number) => { const m = new Mesh(berg.geometry, berg.material); m.position.set(x, y, z); m.scale.setScalar(s); m.rotation.y = this.random() * 6.3; m.castShadow = m.receiveShadow = true; this.scene.add(m); };
    const placed: [number, number][] = [];
    for (let n = 0; n < 900 && placed.length < 17; n++) {
      const x = -165 + this.random() * 320, z = -130 + this.random() * 250, s = 0.35 + this.random() * 0.75;
      if (distanceToLine(x, z) < SHORE + 3 + s * 13.5 || placed.some(([a, b]) => Math.hypot(a - x, b - z) < 34)) continue;
      placed.push([x, z]); put(x, z, s, -0.4);
    }
    for (let n = 0; n < 12; n++) { const a = (n / 12) * 6.283 + this.random() * 0.3, r = 270 + this.random() * 90; put(Math.cos(a) * r, Math.sin(a) * r, 1.8 + this.random() * 1.8, -2); }
  }

  update(time: number, eye: Vector3, focus: Vector3) {
    this.sky.uniforms.uTime!.value = time; (this.water.userData.uniforms as { uTime: { value: number } }).uTime.value = time;
    this.dome.position.copy(eye);
    this.floes.forEach((f, n) => { f.position.y = 0.05 + Math.sin(time * 0.9 + n * 2) * 0.05; f.rotation.z = Math.sin(time * 0.7 + n) * 0.015; });
    // The shadow map moves in whole steps, so edges do not crawl.
    const grid = 52 / 2048 * 16, x = Math.round(focus.x / grid) * grid, z = Math.round(focus.z / grid) * grid;
    this.sun.target.position.set(x, 0, z); this.sun.position.set(x, 0, z).addScaledVector(SUN, 60);
  }
}
