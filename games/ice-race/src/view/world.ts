import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, DataTexture, DirectionalLight, DoubleSide, FogExp2, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, Quaternion, RGFormat, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3, type Material, type Object3D, type Texture, type WebGLRenderer,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bank, between, distanceToLine, GROWLERS, LENGTH, nearest, OBSTACLES, onRamp, pointAt, RAMP, RAMPS, SHORE, slushFrom } from '../sim/track.ts';
import { swell, type Fall } from '../sim/calving.ts';
import type { Sound } from '../sound.ts';
import { Coast, deepIce, isOpen, isTaken, level, stony } from './coast.ts';
import { Collapse } from './collapse.ts';
import { Calving, roomAt, rough } from './calving.ts';
import { isBuilt, Land, sealsNear } from './land.ts';
import { iceMaterial, noiseTexture, SWELL, waterMaterial, type Shore } from './materials.ts';
import type { Models } from './models.ts';
import type { Spray } from './spray.ts';

const SUN = new Vector3(-0.55, 0.42, -0.5).normalize(), UP = new Vector3(0, 1, 0);
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The pack ice, the channel through it and the light. */
export class World {
  readonly scene = new Scene();
  readonly noise: Texture = noiseTexture();
  private readonly sun = new DirectionalLight(0xffdcae, 3);
  private readonly ice = iceMaterial(this.noise, { light: 0xbfe6f0, deep: 0x2a7da6, glow: 0.07 });
  /** Old ice without air in it: darker and without snow. */
  private readonly clear = iceMaterial(this.noise, { snow: 0.25, light: 0x9fdcec, deep: 0x1d6f9c, glow: 0.16 });
  private readonly arch = iceMaterial(this.noise, { snow: 0.9, light: 0xb4e4f1, deep: 0x2f86b0, glow: 0.12 });
  private readonly water: MeshStandardMaterial;
  private readonly land: Land;
  private readonly coast: Coast;
  private readonly calving: Calving;
  private readonly collapse: Collapse;
  private readonly afloat: { x: number; z: number; room: number }[] = [];
  private readonly sky: ShaderMaterial;
  private readonly dome: Mesh;
  private readonly floes: Object3D[] = [];
  private seed = 5;

  constructor(renderer: WebGLRenderer, spray: Spray, sound: Sound) {
    const { scene } = this;
    scene.fog = new FogExp2(0xb4c8d6, 0.0021);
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
    scene.add(this.sun, this.sun.target, new HemisphereLight(0xc8e4f5, 0x5d8296, 0.7));

    this.water = waterMaterial(this.noise, this.shore());
    for (const g of this.sea()) { const sea = new Mesh(g, this.water); sea.rotation.x = -Math.PI / 2; sea.receiveShadow = true; sea.frustumCulled = false; scene.add(sea); }
    const pack = new Mesh(this.packIce(), iceMaterial(this.noise, { light: 0xbfe6f0, deep: 0x2a7da6, glow: 0.07, bare: true })); pack.receiveShadow = pack.castShadow = true; scene.add(pack);
    this.slush(); this.ridges(); this.growlers(); this.gate();
    this.land = new Land(this.noise, (x, z) => this.ground(x, z)); scene.add(this.land.root);
    this.coast = new Coast(this.noise, (x, z) => this.ground(x, z)); scene.add(this.coast.root);
    this.calving = new Calving(this.land.walls, iceMaterial(this.noise, { snow: 0.55, light: 0x5fb2da, deep: 0x0c4a80, glow: 0.12 }), spray, sound); scene.add(this.calving.root);
    this.collapse = new Collapse(this.land.slabs, this.land.old, iceMaterial(this.noise, { snow: 0.4, light: 0xa0e0e8, deep: 0x1b8dae, glow: 0.14, rough: 0.35, scale: 0.7 }), iceMaterial(this.noise, { snow: 1, light: 0xd3e8ef, deep: 0x4aa0c4, glow: 0.08, floats: true }), (x, z) => this.ground(x, z), spray, sound); scene.add(this.collapse.root);
  }

  private random() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }

  /** The noise picture as heights, 0 to 1. */
  private wave(x: number, z: number, scale: number) {
    const { data, width: size } = this.noise.image as { data: Uint8Array; width: number };
    const u = ((x * scale) % 1 + 1) % 1 * size, v = ((z * scale) % 1 + 1) % 1 * size, i = Math.floor(u), j = Math.floor(v), at = (a: number, b: number) => data[((b % size) * size + (a % size)) * 4]! / 255;
    return (at(i, j) * (1 - u + i) + at(i + 1, j) * (u - i)) * (1 - v + j) + (at(i, j + 1) * (1 - u + i) + at(i + 1, j + 1) * (u - i)) * (v - j);
  }
  /** Metres from the edge of the ice; below zero over water. */
  private inland(x: number, z: number, spot = nearest(x, z)) { return spot.far - (spot.far < 40 ? bank(spot.s, spot.side).edge : SHORE) + (this.wave(x, z, 0.06) - 0.5) * 1.6; }
  /** Height of the snow; `rim` is lower where the pack ice ends. */
  private ground(x: number, z: number, rim = 1) {
    const spot = nearest(x, z), d = this.inland(x, z, spot), rough = spot.far < 60 ? 1 - 0.93 * level(spot.s, spot.side < 0 ? -1 : 1) * (1 - smooth(48, 60, spot.far)) : 1;
    // The picture is too rough for hills from near by, so they come from a wider average.
    const soft = (x: number, z: number) => { let sum = 0; for (const [a, b] of [[0, 0], [5, 2], [-5, -2], [2, -5], [-2, 5], [9, -4], [-9, 4], [4, 9], [-4, -9]] as const) sum += this.wave(x + a, z + b, 0.017); return sum / 9; };
    const hills = d > 3 ? Math.max(0, soft(x, z) - 0.44) * 17 * smooth(3, 18, d) * rough + (this.wave(x, z, 0.05) - 0.5) * 0.9 : (this.wave(x, z, 0.05) - 0.5) * 0.9 * smooth(1, 4, d);
    return -1.6 + smooth(-0.6, 1.1, d) * (2.35 + hills) * rim;
  }

  /** Snow-covered ice everywhere except in the channel. */
  private packIce() {
    const CELL = 1.25, W = 300, H = 236, x0 = -188, z0 = -152, at = new Float32Array((W + 1) * (H + 1) * 3), bare = new Float32Array((W + 1) * (H + 1)), index: number[] = [];
    for (let j = 0, n = 0; j <= H; j++) for (let i = 0; i <= W; i++, n += 3) {
      const x = x0 + i * CELL, z = z0 + j * CELL;
      const rim = smooth(0, 26, Math.min(i, W - i, j, H - j) * CELL + (this.wave(x, z, 0.013) - 0.62) * 40);
      at.set([x, this.ground(x, z, rim), z], n);
      const spot = nearest(x, z); if (spot.far < 75) bare[n / 3] = stony(spot.s, spot.side < 0 ? -1 : 1) * (1 - smooth(26, 75, spot.far)) * 1.15;
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const a = j * (W + 1) + i, b = a + 1, c = a + W + 1, e = c + 1;
      if (Math.max(at[a * 3 + 1]!, at[b * 3 + 1]!, at[c * 3 + 1]!, at[e * 3 + 1]!) > -0.1) index.push(a, c, b, b, c, e);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('bare', new BufferAttribute(bare, 1)); g.setIndex(index); g.computeVertexNormals();
    return g;
  }

  /** The water: fine squares where waves can come, and four large sheets around them. */
  private sea() {
    const x0 = -188, x1 = 187, z0 = -152, z1 = 143, sheet = (a: number, b: number, c: number, d: number, cell = 0) => { const g = new PlaneGeometry(b - a, d - c, cell ? Math.round((b - a) / cell) : 1, cell ? Math.round((d - c) / cell) : 1); g.translate((a + b) / 2, -(c + d) / 2, 0); return g; };
    return [sheet(x0, x1, z0, z1, 1.5), sheet(-750, 750, -750, z0), sheet(-750, 750, z1, 750), sheet(-750, x0, z0, z1), sheet(x1, 750, z0, z1)];
  }

  /** Measures once how far the ice is from every place in the channel. */
  private shore(): Shore {
    const W = 384, H = 304, x = -188, z = -152, w = 375, h = 295, far = 7, data = new Uint8Array(W * H * 2);
    for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n += 2) {
      const px = x + ((i + 0.5) / W) * w, pz = z + ((j + 0.5) / H) * h; let d = -this.inland(px, pz); data[n + 1] = Math.max(0, Math.min(1, d / far)) * 255;
      if (d > 0) for (const o of OBSTACLES) d = Math.min(d, Math.hypot(o.x - px, o.z - pz) - o.radius * 0.95);
      if (d > 0) for (const r of RAMPS) { const { along, across } = onRamp(r, px, pz); d = Math.min(d, Math.hypot(Math.max(0, Math.abs(along) - RAMP.half * 0.95), Math.max(0, Math.abs(across) - RAMP.wide * 0.95))); }
      data[n] = Math.max(0, Math.min(1, d / far)) * 255;
    }
    const map = new DataTexture(data, W, H, RGFormat); map.unpackAlignment = 1; map.minFilter = map.magFilter = LinearFilter; map.needsUpdate = true;
    return { map, x, z, w, h, far };
  }

  private slush() {
    const g = new CylinderGeometry(0.5, 0.42, 0.3, 7), p = g.attributes.position!;
    for (let n = 0; n < p.count; n++) { const a = Math.atan2(p.getZ(n), p.getX(n)), k = 1 + 0.22 * Math.sin(a * 3 + 1); p.setX(n, p.getX(n) * k); p.setZ(n, p.getZ(n) * k); }
    const count = 1500, bits = new InstancedMesh(g, iceMaterial(this.noise, { light: 0xbfe6f0, deep: 0x2a7da6, glow: 0.07, floats: true }), count), m = new Matrix4(), q = new Quaternion();
    for (let n = 0; n < count; n++) {
      const s0 = this.random() * LENGTH, way = n % 2 ? 1 : -1, { edge } = bank(s0, way), from = slushFrom(edge), side = (from + 0.4 + Math.sqrt(this.random()) * (edge - from - 0.3)) * way, at = pointAt(s0, side), s = 0.35 + this.random() ** 2 * 1.5;
      bits.setMatrixAt(n, m.compose(new Vector3(at.x, 0.01, at.z), q.setFromAxisAngle(UP, this.random() * 6.3), new Vector3(s, 0.5 + s * 0.3, s * (0.7 + this.random() * 0.5))));
    }
    bits.receiveShadow = true; this.scene.add(bits);
  }

  /** Broken ice pushed up along the banks: low on the straights, high on headlands and on the outside of bends, where it shows the way from afar. */
  private ridges() {
    const slab = rough(new BoxGeometry(1, 0.3, 1, 2, 1, 2), 0.16, 3), tower = [11, 23, 37].map((n) => rough(new CylinderGeometry(0.34, 1, 2, 8, 4), 0.3, n));
    const slabs: Matrix4[] = [], towers: Matrix4[][] = [[], [], []], blue: Matrix4[][] = [[], [], []], q = new Quaternion(), turn = new Quaternion(), tip = new Quaternion();
    const lay = (list: Matrix4[], x: number, y: number, z: number, lean: number, w: number, h: number) => {
      const a = this.random() * 6.3, b = this.random() * 6.3; q.copy(tip.setFromAxisAngle(new Vector3(Math.cos(a), 0, Math.sin(a)), lean)).multiply(turn.setFromAxisAngle(UP, b));
      list.push(new Matrix4().compose(new Vector3(x, y, z), q, new Vector3(w, h, w * (0.7 + this.random() * 0.5))));
    };
    for (let s = 0; s < LENGTH; s += 0.55) for (const side of [1, -1]) {
      if (sealsNear(s, side) || isOpen(s, side)) continue;
      const stone = stony(s, side), deep = deepIce(s);
      const a = pointAt(s - 6), b = pointAt(s + 6), bend = Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz) / 12;
      const { edge } = bank(s, side), head = (SHORE - edge) / 5, outer = Math.max(0, -bend * side * 45), start = smooth(26, 40, Math.abs(between(0, s)));
      const high = Math.min(1, Math.max(head, outer * 0.75) + 0.12) * (0.35 + 0.65 * start) * (1 - 0.75 * stone);
      // Stones take the place of most ice on a stony shore; after the tunnel stand tall towers of old ice.
      if (deep > 0.5 && this.random() < 0.11) { const h = 3 + this.random() ** 1.5 * 6.5, p = pointAt(s, side * (edge + 1.2 + h * 0.42 + this.random() * 7)); if (!isTaken(p.x, p.z) && distanceToLine(p.x, p.z) > edge + h * 0.36) lay(blue[Math.floor(this.random() * 3)]!, p.x, h * 0.6, p.z, this.random() * 0.22, 0.9 + h * 0.3, h * 0.8); }
      if (this.random() < (0.45 + high * 0.5) * (1 - 0.85 * stone)) { const size = 0.6 + this.random() * (0.7 + high * 1.5), p = pointAt(s, side * (edge + 0.9 + this.random() ** 1.6 * (1.5 + high * 3.5))); lay(slabs, p.x, 0.45 + this.random() * high * 1.3, p.z, 0.25 + this.random() * 1.05, size, 0.8 + size * 0.45); }
      if (start > 0.9 && this.random() < Math.max(0, high - 0.3) * 0.34) { const h = 1 + this.random() * 2.4 * high, p = pointAt(s, side * (edge + 1.9 + h * 0.5 + this.random() * 2.6)); lay(towers[Math.floor(this.random() * 3)]!, p.x, h * 0.72, p.z, this.random() * 0.16, 0.75 + h * 0.36, h); }
    }
    const old = iceMaterial(this.noise, { snow: 0.45, light: 0x4fb0dc, deep: 0x093f7a, glow: 0.12, rough: 0.2 }), show = (g: BufferGeometry, list: Matrix4[], ice = this.ice) => { const m = new InstancedMesh(g, ice, list.length); list.forEach((v, n) => m.setMatrixAt(n, v)); m.castShadow = m.receiveShadow = true; this.scene.add(m); };
    show(slab, slabs); tower.forEach((g, n) => { show(g, towers[n]!); show(g, blue[n]!, old); });
  }

  private growlers() {
    const g = new IcosahedronGeometry(1, 5), p = g.attributes.position!, v = new Vector3();
    for (let n = 0; n < p.count; n++) { v.fromBufferAttribute(p, n); const k = 1 + 0.1 * Math.sin(v.x * 3.1 + v.y * 2) * Math.cos(v.z * 2.7 + 1) + 0.05 * Math.sin(v.x * 7 + v.z * 6); p.setXYZ(n, v.x * k, v.y * k * (0.75 + 0.2 * Math.sin(v.x * 2.2 + 0.6)), v.z * k); }
    const smoothed = mergeVertices(g.deleteAttribute('uv').deleteAttribute('normal')); smoothed.computeVertexNormals();
    // Lumps of ice under the high end of each ramp, as if the pack had pushed the floe up on them.
    const many = (g: BufferGeometry, m: Material, places: Matrix4[]) => { const all = new InstancedMesh(g, m, places.length); places.forEach((p, n) => all.setMatrixAt(n, p)); all.castShadow = all.receiveShadow = true; this.scene.add(all); };
    const q = new Quaternion(), put = (r: (typeof RAMPS)[number], along: number, across: number, y: number, turn: number, scale: Vector3) => new Matrix4().compose(new Vector3(r.x + r.tx * along - r.tz * across, y, r.z + r.tz * along + r.tx * across), q.setFromAxisAngle(UP, turn), scale);
    many(smoothed, this.clear, RAMPS.flatMap((r) => ([[1.9, -1.1, 1.15], [2.1, 1, 1.25], [0.3, 0.1, 0.95]] as const).map(([along, across, size]) => put(r, along, across, -0.35, along * 7 + across, new Vector3(size, size, size)))));
    // Marker flags at both corners of the high end, so a ramp shows from far away. They stand in the ice and stop nobody.
    const pole = new CylinderGeometry(0.035, 0.035, 2.6, 6), flag = new PlaneGeometry(1.15, 0.7, 6, 1), wood = new MeshStandardMaterial({ color: 0x5b4630, roughness: 0.9 }), cloth = new MeshStandardMaterial({ color: 0xe2461c, roughness: 0.8, side: DoubleSide }), at = flag.attributes.position!;
    for (let n = 0; n < at.count; n++) at.setZ(n, Math.sin((at.getX(n) + 0.57) * 4.2) * 0.1 * (at.getX(n) + 0.57)); flag.translate(0.6, 0, 0); flag.computeVertexNormals();
    // Turned by half a circle rather than mirrored, so both flags point outwards.
    const corners = RAMPS.flatMap((r) => [-1, 1].map((side) => ({ r, along: RAMP.half - 0.35, across: side * (RAMP.wide - 0.05), turn: Math.atan2(-r.tx, -r.tz) + (side < 0 ? Math.PI : 0) }))), one = new Vector3(1, 1, 1);
    many(pole, wood, corners.map((c) => put(c.r, c.along, c.across, 2, c.turn, one))); many(flag, cloth, corners.map((c) => put(c.r, c.along, c.across, 2.9, c.turn, one)));
    for (const f of GROWLERS) { const m = new Mesh(smoothed, this.clear); m.position.set(f.x, 0, f.z); m.rotation.y = f.turn; m.scale.setScalar(f.radius); m.castShadow = m.receiveShadow = true; this.scene.add(m); this.floes.push(m); this.afloat.push({ x: f.x, z: f.z, room: roomAt(f.s, f.side) }); }
  }

  /** An arch of ice over the start, with a chequered banner. */
  private gate() {
    const N = 72, M = 18, at: number[] = [], index: number[] = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j < M; j++) {
      const a = -0.12 + (i / N) * (Math.PI + 0.24), b = (j / M) * 6.2832, foot = Math.abs(Math.cos(a)), r = (1.05 + 2.5 * foot ** 5) * (1 + 0.16 * Math.sin(a * 9 + Math.cos(b) * 2) + 0.1 * Math.sin(a * 23 + b * 3) + 0.07 * Math.sin(b * 5 - a * 14));
      at.push(Math.cos(a) * (20 + Math.cos(b) * r), Math.sin(a) * (9.4 + Math.cos(b) * r), Math.sin(b) * r * 1.25);
      if (i < N) { const k = i * M + j, l = i * M + ((j + 1) % M); index.push(k, l, k + M, l, l + M, k + M); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); g.computeVertexNormals();
    const c = document.createElement('canvas'); c.width = 1024; c.height = 160;
    const x = c.getContext('2d')!; x.fillStyle = '#0b2b3c'; x.fillRect(0, 0, 1024, 160);
    for (let n = 0; n < 64; n++) for (const row of [0, 1, 8, 9]) { x.fillStyle = (n + row) % 2 ? '#f4f8fa' : '#10181c'; x.fillRect(n * 16, row * 16, 16, 16); }
    x.fillStyle = '#f4f8fa'; x.font = '800 86px "Segoe UI", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('ICE RACE', 512, 84);
    const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
    const p = pointAt(0), arch = new Group(), ice = new Mesh(g, this.arch), cloth = new MeshStandardMaterial({ map, roughness: 0.8 }), rope = new MeshStandardMaterial({ color: 0x4a3b2a, roughness: 0.9 });
    ice.castShadow = ice.receiveShadow = true; arch.add(ice);
    for (const turn of [0, Math.PI]) { const banner = new Mesh(new PlaneGeometry(11.5, 1.8), cloth); banner.position.set(0, 6.1, turn ? -0.03 : 0.03); banner.rotation.y = turn; banner.castShadow = true; arch.add(banner); }
    for (const side of [-5.6, -2.8, 0, 2.8, 5.6]) { const line = new Mesh(new CylinderGeometry(0.03, 0.03, 2, 6), rope); line.position.set(side, 7.9, 0); arch.add(line); }
    arch.position.set(p.x, 0, p.z); arch.rotation.y = Math.atan2(p.tx, p.tz); this.scene.add(arch);
  }

  /** Adds what comes from the model files. */
  furnish(models: Models) {
    for (const r of RAMPS) {
      const o = models.floe.clone(), stand = new Group(); o.traverse((m) => { if (m instanceof Mesh) m.castShadow = m.receiveShadow = true; });
      // The model is longest along x, which points down the ramp here.
      o.scale.set((RAMP.half + 0.25) / 2.82, 1, (RAMP.wide + 0.25) / 2.61); o.rotation.y = Math.PI / 2; stand.add(o); stand.rotation.order = 'YXZ';
      stand.rotation.set(-Math.atan(RAMP.high / (2 * RAMP.half)), Math.atan2(r.tx, r.tz), 0); stand.position.set(r.x, RAMP.high / 2 - 0.27, r.z); this.scene.add(stand);
    }
    const berg = models.berg.getObjectByProperty('isMesh', true) as Mesh, put = (x: number, z: number, s: number, y: number) => { const m = new Mesh(berg.geometry, berg.material); m.position.set(x, y, z); m.scale.setScalar(s); m.rotation.y = this.random() * 6.3; m.castShadow = m.receiveShadow = true; this.scene.add(m); };
    const placed: [number, number][] = [];
    for (let n = 0; n < 900 && placed.length < 17; n++) {
      const x = -165 + this.random() * 320, z = -130 + this.random() * 250, s = 0.35 + this.random() * 0.75;
      if (distanceToLine(x, z) < SHORE + 3 + s * 13.5 || isBuilt(x, z) || isTaken(x, z) || placed.some(([a, b]) => Math.hypot(a - x, b - z) < 34)) continue;
      placed.push([x, z]); put(x, z, s, -0.4);
    }
    for (let n = 0; n < 12; n++) { const a = (n / 12) * 6.283 + this.random() * 0.3, r = 270 + this.random() * 90; put(Math.cos(a) * r, Math.sin(a) * r, 1.8 + this.random() * 1.8, -2); }
  }

  update(time: number, eye: Vector3, focus: Vector3, height: number, falls: readonly Fall[], collapses: readonly number[], seconds: number) {
    const waves = falls.filter((f) => f.t > 0); SWELL.uFalls.value.forEach((v, n) => { const f = waves[n]; if (f) v.set(f.spot.x, f.spot.z, f.t, f.spot.power); else v.set(0, 0, -1, 0); });
    this.calving.update(falls, seconds, eye); this.collapse.update(collapses, seconds, eye, height);
    this.land.update(time, eye, height); this.coast.update(time, height);
    this.sky.uniforms.uTime!.value = time; (this.water.userData.uniforms as { uTime: { value: number } }).uTime.value = time;
    this.dome.position.copy(eye);
    this.floes.forEach((f, n) => {
      const at = this.afloat[n]!, w = swell(falls, at.x, at.z, at.room), s = Math.sin(f.rotation.y), c = Math.cos(f.rotation.y);
      f.position.y = 0.05 + Math.sin(time * 0.9 + n * 2) * 0.05 + w.h; f.rotation.z = Math.sin(time * 0.7 + n) * 0.015 + (w.sx * c - w.sz * s) * 0.6; f.rotation.x = -(w.sx * s + w.sz * c) * 0.6;
    });
    // The shadow map moves in whole steps, so edges do not crawl.
    const grid = 52 / 2048 * 16, x = Math.round(focus.x / grid) * grid, z = Math.round(focus.z / grid) * grid;
    this.sun.target.position.set(x, 0, z); this.sun.position.set(x, 0, z).addScaledVector(SUN, 60);
  }
}
