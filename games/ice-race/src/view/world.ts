import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DataTexture, DirectionalLight, DoubleSide, Group, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, RGBAFormat, Scene, SphereGeometry, SRGBColorSpace, Vector3, type Material, type Object3D, type PerspectiveCamera, type Texture,
} from 'three';
import { PMREMGenerator, type WebGPURenderer } from 'three/webgpu';
import { onRamp, RAMP, type Course, type Ramp } from '../sim/track.ts';
import { swell, type Fall } from '../sim/calving.ts';
import type { Sound } from '../sound.ts';
import { breathe } from '../../../../arctic-engine/gpu/breathe.ts';
import { drift } from '../../../../arctic-engine/tsl/cloud-shadows.ts';
import { finished, shownOf } from '../../../../arctic-engine/picture/film.ts';
import { mountains } from '../../../../arctic-engine/land/mountain.ts';
import { farLand, IS_WIDE, REACH, SKY, type FarLand } from './far-land.ts';
import { roomAt } from './calving.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';
import { DAY, useLight, type Light } from '../../../../arctic-engine/sky/light.ts';
import { FINE, SHADE } from '../../../../arctic-engine/contracts/layers.ts';
import { crowds, type Crowd } from '../../../../arctic-engine/land/crowd.ts';
import { InView } from '../../../../arctic-engine/land/in-view.ts';
import { chunk, pancake, plate, remnant, value } from '../../../../arctic-engine/ice/ice-shapes.ts';
import { broken, floating } from './broken-ice.ts';
import { AURORA } from '../../../../arctic-engine/sky/states.ts';
import { COARSE, type Forms, type Models } from './models.ts';
import { type Live, liveWater, runLive } from './live.ts';
import { SeaTiles } from './sea-tiles.ts';
import { MIRROR, Mirror, reflections } from './mirror.ts';
import { yieldingNear } from './see-through.ts';
import { SLOPES } from './slopes.ts';
import { place } from '../../../../arctic-engine/gpu/order.ts';
import { drawScene } from '../../../../arctic-engine/picture/picture.ts';
import { QUIET, type Landscape, type Setting, type Traffic } from './setting.ts';
import { skyMaterial } from '../../../../arctic-engine/sky/sky.ts';
import type { Spray } from './spray.ts';
import { shadeEverything, show, Still, SunShadow } from '../../../../arctic-engine/light/still.ts';
import { FoamField } from '../../../../arctic-engine/water/foam-field.ts';
import { disc } from '../../../../arctic-engine/water/wave-trains.ts';
import { SEA_TIME } from './ocean.ts';
import { setWake, FALLS, lift } from './swell.ts';
import { waterMaterial, type Shore } from './water.ts';
import { smooth } from '../../../../arctic-engine/core/rolling.ts';

const UP = new Vector3(0, 1, 0);

/** Where the average for the hills is taken. */
const AROUND = [[0, 0], [5, 2], [-5, -2], [2, -5], [-2, 5], [9, -4], [-9, 4], [4, 9], [-4, -9]] as const;

let cloth: MeshStandardMaterial | null = null;
/** The chequered cloth over the start. */
function bannerCloth() {
  if (cloth) return cloth;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 160;
  const x = c.getContext('2d')!; x.fillStyle = '#0b2b3c'; x.fillRect(0, 0, 1024, 160);
  for (let n = 0; n < 64; n++) for (const row of [0, 1, 8, 9]) { x.fillStyle = (n + row) % 2 ? '#f4f8fa' : '#10181c'; x.fillRect(n * 16, row * 16, 16, 16); }
  x.fillStyle = '#f4f8fa'; x.font = '800 86px "Segoe UI", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('ICE RACE', 512, 84);
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  return cloth = new MeshStandardMaterial({ map, roughness: 0.8 });
}

const FAR_BERGS = 12;
/** The bergs out at sea, without their places. */
export function distant({ berg, bergs }: Models) { const m = new InstancedMesh(bergs[2], (berg.getObjectByProperty('isMesh', true) as Mesh).material as Material, FAR_BERGS); m.receiveShadow = true; return m; }

const sunlit = new Map<Light, { renderer: WebGPURenderer; map: Texture }>();
/** The light of the sky on everything, the same for all courses with this light. */
export function skyLight(renderer: WebGPURenderer, dome: BufferGeometry, from: Light = DAY) {
  const had = sunlit.get(from); if (had?.renderer === renderer) return had.map;
  useLight(from);
  const skies = new Scene(), light = new Mesh(dome, skyMaterial(renderer, { night: from.night.much > 0 }).material); skies.add(light);
  const pmrem = new PMREMGenerator(renderer), map = pmrem.fromScene(skies, 0, 1, 2000).texture; pmrem.dispose(); light.material.dispose();
  sunlit.set(from, { renderer, map }); return map;
}

/** The land around a course, the channel through it and the light. */
export class World {
  readonly scene = new Scene();
  // Making the slopes also puts them in the noise picture itself, as a copy of a texture shares its image. The heights of the ground, the sky and
  // the rock have always been read from it after that, so it has to happen before anything else reads it.
  readonly noise = SLOPES;
  private readonly light: Light;
  private readonly sun: DirectionalLight;
  private readonly ice = iceMaterial(this.noise, { light: 0xdde9ee, deep: 0xb2cfdb, glow: 0.02, rough: 0.5, geology: 'glacier' });
  /** Pieces of a berg that the sea has washed: wet and blue below, a little snow where it can lie. */
  private readonly clear = iceMaterial(this.noise, { snow: 0.9, light: 0xd4e6ec, deep: 0x6aa6bf, glow: 0.06, rough: 0.42, geology: 'glacier' });
  private water!: ReturnType<typeof waterMaterial>;
  /** What the landscape of a development build is made of. */
  land: Readonly<Record<string, unknown>> | null = null;
  /** The open sea, which goes along with the camera. */
  private around: Mesh | null = null;
  /** Foam that stays on an open sea. */
  private foam: FoamField | null = null;
  private edges!: Shore;
  private tiles: SeaTiles | null = null; private live: Live | null = null;
  /** Is there once everything stands in its place. */
  mirror: Mirror | null = null;
  private landscape!: Landscape;
  private readonly setting: Setting;
  private readonly course: Course;
  private readonly afloat: { x: number; z: number; room: number }[] = [];
  private sky!: ReturnType<typeof skyMaterial>;
  private dome!: Mesh;
  private readonly floes: Object3D[] = [];
  /** Models that are drawn with fewer triangles from far away. */
  private readonly graded: { forms: Mesh[]; x: number; z: number; size: number }[] = [];
  /** What the course itself put in the scene. The boats and their spray may be there as well before it is complete. */
  private own: Object3D[] = [];
  /** Broken ice along the shore, and how it is drawn. */
  private pieces: InstancedMesh[] = []; private readonly crowds: Crowd[] = [];
  /** The bergs out at sea. */
  private out: InView | null = null;
  /** The shadows and the sky light of all that stands still. */
  still!: Still;
  private fallen = '';
  private seed = 5;

  private constructor(setting: Setting) { this.setting = setting; this.course = setting.course; this.light = setting.light ?? DAY; this.sun = new DirectionalLight(new Color(...this.light.colour), this.light.strength); }
  /** Builds a course in steps, with pauses in which the page can draw and answer. */
  static async open(renderer: WebGPURenderer, setting: Setting, spray: Spray, sound: Sound) { const w = new World(setting); await w.build(renderer, spray, sound); return w; }

  private async build(renderer: WebGPURenderer, spray: Spray, sound: Sound) {
    const { scene, setting } = this;
    scene.fogNode = finished();
    shadeEverything(renderer);
    this.sky = skyMaterial(renderer, { shown: shownOf, ...(this.light.night.much > 0 ? { night: true, aurora: { ...AURORA, from: this.light.sun } } : {}) });
    this.dome = new Mesh(new SphereGeometry(700, 48, 24), this.sky.material); this.dome.renderOrder = 10; place(this.sky.material, 'sky');
    scene.environment = skyLight(renderer, this.dome.geometry, this.light); scene.environmentIntensity = this.light.ambient;
    if (IS_WIDE) this.dome.scale.setScalar(SKY); const far: FarLand | null = await farLand(renderer, this.light, scene); this.land = far?.receipt ?? null;
    scene.add(this.dome);

    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0003; this.sun.shadow.normalBias = 0.05;
    Object.assign(this.sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 190 }); for (const l of [FINE, SHADE]) this.sun.shadow.camera.layers.enable(l);
    scene.add(this.sun, this.sun.target);

    this.edges = await this.shore(); if (this.course.sea && setting.openSea) this.foam = new FoamField({ sea: this.course.sea, time: SEA_TIME, noise: this.noise, edges: this.edges, width: 1536, height: 1208, movers: 8 }); this.live = liveWater(renderer, this.edges); this.water = waterMaterial(this.noise, this.edges, this.course.sea, setting.openSea, this.foam, this.live, far); place(this.water.material, 'water'); await breathe();
    if (!setting.openSea) { this.tiles = new SeaTiles(this.water.material, this.edges, !!this.live, IS_WIDE ? REACH : undefined); scene.add(this.tiles.root); }
    else { const sea = this.around = new Mesh(disc(), this.water.material); sea.rotation.x = -Math.PI / 2; sea.receiveShadow = true; sea.frustumCulled = false; scene.add(sea); }
    const pack = setting.openSea ? new Mesh() : new Mesh(await this.packIce(), iceMaterial(this.noise, { light: 0xc8dfe6, deep: 0x5597b6, glow: 0.07, bare: true })); if (!setting.openSea) { place(pack.material as Material, 'ground'); pack.receiveShadow = pack.castShadow = true; scene.add(pack); this.slush(); await breathe(); await this.ridges(); }
    this.growlers(); this.gather(renderer); await breathe();
    this.landscape = await setting.build({ noise: this.noise, height: (x, z) => this.ground(x, z), spray, sound, banner: bannerCloth(), renderer, mountains: (range) => far?.stand() ?? mountains(range), waves: this.water.waves }); scene.add(this.landscape.root); this.landscape.lamps?.light(renderer, scene);
    this.still = new Still(this.course, this.light.sun, pack);
    // The mountains stand around everything, so the map around the player leaves them out.
    const around: Object3D[] = []; this.landscape.root.traverse((o) => { if (!(o instanceof Mesh) || o instanceof InstancedMesh) return; const g = o.geometry as BufferGeometry; if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere!.radius > 300) { o.receiveShadow = true; around.push(o); } });
    this.still.add(scene.children.filter((o) => o !== this.dome && o !== this.around && o !== this.sun && o !== this.sun.target), around);
    this.sun.shadow.shadowNode = new SunShadow(this.sun, this.still); this.own = scene.children.slice();
  }

  private random() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }

  /** The noise picture as heights, 0 to 1. */
  private wave(x: number, z: number, scale: number) {
    const { data, width: size } = this.noise.image as { data: Uint8Array; width: number };
    const u = ((x * scale) % 1 + 1) % 1 * size, v = ((z * scale) % 1 + 1) % 1 * size, i = Math.floor(u), j = Math.floor(v), i0 = i % size, i1 = (i + 1) % size, r0 = (j % size) * size, r1 = ((j + 1) % size) * size;
    return (data[(r0 + i0) * 4]! / 255 * (1 - u + i) + data[(r0 + i1) * 4]! / 255 * (u - i)) * (1 - v + j) + (data[(r1 + i0) * 4]! / 255 * (1 - u + i) + data[(r1 + i1) * 4]! / 255 * (u - i)) * (v - j);
  }
  /** Metres from the edge of the ice; below zero over water. */
  private inland(x: number, z: number, spot = this.course.nearest(x, z)) { return this.setting.openSea ? -99 : spot.far - (spot.far < 40 ? this.course.bank(spot.s, spot.side).edge : this.course.SHORE) + (this.wave(x, z, 0.06) - 0.5) * 1.6 * (1 - this.setting.quay(spot.s, spot.side)); }
  /** Metres to where the pack ice sinks into the sea on its far side, in an uneven line; below zero on the ice. See `rim` in `packIce`. */
  private beyond(x: number, z: number) { if (this.setting.openSea) return -99; const side = Math.min(x + 188, 187 - x, z + 152, 143 - z); return side > 60 ? -99 : Math.max(16 - side - (this.wave(x, z, 0.013) - 0.62) * 40, 7 - side * 0.5); }
  /** Height of the snow; `rim` is lower where the pack ice ends. */
  private ground(x: number, z: number, rim = 1, spot = this.course.nearest(x, z), d = this.inland(x, z, spot)) {
    if (this.setting.openSea) return 0;
    const rough = spot.far < 60 ? 1 - 0.93 * this.setting.level(spot.s, spot.side < 0 ? -1 : 1) * (1 - smooth(48, 60, spot.far)) : 1;
    // The picture is too rough for hills from near by, so they come from a wider average.
    const soft = (x: number, z: number) => { let sum = 0; for (const [a, b] of AROUND) sum += this.wave(x + a, z + b, 0.017); return sum / 9; };
    const hills = d > 3 ? Math.max(0, soft(x, z) - 0.44) * 17 * smooth(3, 18, d) * rough + (this.wave(x, z, 0.05) - 0.5) * 0.9 : (this.wave(x, z, 0.05) - 0.5) * 0.9 * smooth(1, 4, d);
    const own = this.wild(x, z, d, spot), lie = own > 0 ? hills + (this.pack(x, z) - hills) * own : hills;
    return -1.6 + smooth(-0.6, 1.1, d) * (2.35 + lie + this.setting.raise(spot.s, spot.side, d)) * rim;
  }
  /** 1 where the open pack ice lies, 0 near the channel, on level land and around whatever stands there. */
  private wild(x: number, z: number, d: number, spot: { s: number; far: number; side: number }) {
    if (d <= 6) return 0;
    const open = smooth(6, 14, d) * Math.max(smooth(50, 66, spot.far), 1 - smooth(0.2, 0.5, this.setting.level(spot.s, spot.side < 0 ? -1 : 1))), { isTaken } = this.setting;
    if (open <= 0 || isTaken(x, z)) return 0;
    return open * (1 - 0.25 * [[5, 0], [-5, 0], [0, 5], [0, -5]].filter(([a, b]) => isTaken(x + a!, z + b!)).length);
  }
  /** Where two fields of ice have pushed against each other, 0 to 1. The lines are long, uneven and far apart. */
  private pressed(x: number, z: number) {
    const field = value(x * 0.017 + 5, z * 0.017 + 9, 41) + 0.4 * value(x * 0.045, z * 0.045, 42) + 0.12 * value(x * 0.15, z * 0.15, 43);
    return (1 - smooth(0, 0.085, Math.abs(field - 0.78))) * smooth(0.36, 0.58, value(x * 0.021 + 31, z * 0.021, 44));
  }
  /** The relief of the open pack ice: flat pans, long drifts along the wind, pressure ridges, and leads that have frozen over again. */
  private pack(x: number, z: number) {
    const along = x * 0.83 + z * 0.558, across = z * 0.83 - x * 0.558, flat = smooth(0.42, 0.62, value(x * 0.028 + 3, z * 0.028, 45)), drift = value(along * 0.045, across * 0.15 + value(along * 0.06, 2, 46), 47);
    const high = (value(x * 0.02, z * 0.02, 48) - 0.35) * 2 + drift * drift * 2.1 * (1 - 0.85 * flat) + this.pressed(x, z) * (0.5 + 1.9 * value(x * 0.13, z * 0.13, 49));
    const lead = Math.abs(value(x * 0.014 + 60, z * 0.014 + 20, 50) + 0.25 * value(x * 0.05, z * 0.05, 51) - 0.62), young = 1 - smooth(0.012, 0.03, lead);
    return Math.max(-0.1, high) * (1 - young) - 0.52 * young;
  }

  /** Snow-covered ice everywhere except in the channel. */
  private async packIce() {
    const CELL = 1.25, W = 300, H = 236, x0 = -188, z0 = -152, at = new Float32Array((W + 1) * (H + 1) * 3), bare = new Float32Array((W + 1) * (H + 1)), from = new Float64Array(bare.length), index: number[] = [];
    for (let j = 0, n = 0; j <= H; j++, await breathe()) for (let i = 0; i <= W; i++, n += 3) {
      const x = x0 + i * CELL, z = z0 + j * CELL;
      const rim = smooth(0, 26, Math.min(i, W - i, j, H - j) * CELL + (this.wave(x, z, 0.013) - 0.62) * 40);
      // At the end of these points the land goes down in a slope, not in a row of teeth.
      const spot = this.course.nearest(x, z), brim = 1 - smooth(50, 60, spot.far) * (1 - smooth(1, 8, Math.min(i, W - i, j, H - j) * CELL));
      const d = from[n / 3] = this.inland(x, z, spot); at[n] = x; at[n + 1] = this.ground(x, z, rim * brim, spot, d); at[n + 2] = z;
      if (spot.far < 75) bare[n / 3] = this.setting.stony(spot.s, spot.side < 0 ? -1 : 1) * (1 - smooth(26, 75, spot.far)) * 1.15;
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const a = j * (W + 1) + i, b = a + 1, c = a + W + 1, e = c + 1;
      if (Math.max(at[a * 3 + 1]!, at[b * 3 + 1]!, at[c * 3 + 1]!, at[e * 3 + 1]!) > -0.1) index.push(a, c, b, b, c, e);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('bare', new BufferAttribute(bare, 1)); g.setIndex(index); g.computeVertexNormals();
    // Snow lies smoother than these points: away from the edge the light follows an average of the heights around each one.
    const soft = Float32Array.from({ length: (W + 1) * (H + 1) }, (_, n) => at[n * 3 + 1]!), normal = g.attributes.normal!, one = new Vector3(), own = new Vector3();
    for (let pass = 0; pass < 2; pass++) for (const step of [1, W + 1]) { const was = soft.slice(); for (let n = step; n < soft.length - step; n++) soft[n] = was[n]! * 0.5 + (was[n - step]! + was[n + step]!) * 0.25; }
    for (let j = 1; j < H; j++) for (let i = 1; i < W; i++) {
      const n = j * (W + 1) + i, k = smooth(1.5, 4, from[n]!); if (k <= 0) continue;
      one.set(soft[n - 1]! - soft[n + 1]!, 2 * CELL, soft[n - W - 1]! - soft[n + W + 1]!).normalize(); own.fromBufferAttribute(normal as BufferAttribute, n).lerp(one, k).normalize(); normal.setXYZ(n, own.x, own.y, own.z);
    }
    return g;
  }

  /** Measures once how far the ice is from every place in the channel. Four times as fine in the end, for what stands in the water; see `waterline`. */
  private async shore(): Promise<Shore> {
    const W = 384, H = 304, K = 4, x = -188, z = -152, w = 375, h = 295, far = 7, line = 1.2, { open } = this.course, rough = new Float32Array(W * H * 2), data = new Uint8Array(W * H * K * K * 4);
    for (let j = 0, n = 0; j < H; j++, await breathe()) for (let i = 0; i < W; i++, n += 2) {
      const px = x + ((i + 0.5) / W) * w, pz = z + ((j + 0.5) / H) * h; let d = Math.max(-this.inland(px, pz), this.beyond(px, pz)); rough[n + 1] = Math.max(0, Math.min(1, d / far)) * 255;
      if (d > 0 || this.setting.openSea) for (const o of this.course.GROWLERS) d = Math.min(d, Math.hypot(o.x - px, o.z - pz) - o.radius * 0.95);
      if (d > 0) for (const r of this.course.RAMPS) { const { along, across } = onRamp(r, px, pz); d = Math.min(d, Math.hypot(Math.max(0, Math.abs(along) - RAMP.half * 0.95), Math.max(0, Math.abs(across) - RAMP.wide * 0.95))); }
      rough[n] = Math.max(0, Math.min(1, d / far)) * 255;
    }
    for (let j = 0, n = 0; j < H * K; j++, await breathe()) {
      const v = Math.max(0, Math.min(H - 1, (j + 0.5) / K - 0.5)), j0 = Math.floor(v), b = v - j0, r0 = j0 * W, r1 = Math.min(H - 1, j0 + 1) * W;
      for (let i = 0; i < W * K; i++, n += 4) {
        const u = Math.max(0, Math.min(W - 1, (i + 0.5) / K - 0.5)), i0 = Math.floor(u), a = u - i0, i1 = Math.min(W - 1, i0 + 1);
        for (let c = 0; c < 2; c++) data[n + c] = (rough[(r0 + i0) * 2 + c]! * (1 - a) + rough[(r0 + i1) * 2 + c]! * a) * (1 - b) + (rough[(r1 + i0) * 2 + c]! * (1 - a) + rough[(r1 + i1) * 2 + c]! * a) * b;
        // How much of the waves is left here, from the same map as in the rules.
        data[n + 2] = 255; data[n + 3] = open ? open(x + ((i + 0.5) / (W * K)) * w, z + ((j + 0.5) / (H * K)) * h) * 255 : 255;
      }
    }
    const map = new DataTexture(data, W * K, H * K, RGBAFormat); map.minFilter = map.magFilter = LinearFilter; map.needsUpdate = true;
    return { map, line, x, z, w, h, far };
  }
  /** Notes in the map that something meets the water along this line. */
  private waterline(ax: number, az: number, bx: number, bz: number) {
    const { map, line, x, z, w, h } = this.edges, { data, width: W, height: H } = map.image as { data: Uint8Array; width: number; height: number }, p = w / W, q = h / H, dx = bx - ax, dz = bz - az, long = dx * dx + dz * dz;
    const i1 = Math.min(W - 1, Math.floor((Math.max(ax, bx) + line - x) / p)), j1 = Math.min(H - 1, Math.floor((Math.max(az, bz) + line - z) / q)), i0 = Math.max(0, Math.floor((Math.min(ax, bx) - line - x) / p)), j0 = Math.max(0, Math.floor((Math.min(az, bz) - line - z) / q));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = x + (i + 0.5) * p - ax, pz = z + (j + 0.5) * q - az, t = long ? Math.max(0, Math.min(1, (px * dx + pz * dz) / long)) : 0, d = Math.hypot(px - dx * t, pz - dz * t) / line * 255, n = (j * W + i) * 4 + 2;
      if (d < data[n]!) data[n] = d;
    }
  }

  /** The same shapes many times, each kind in one draw. */
  private spread(shapes: readonly BufferGeometry[], material: Material, places: readonly Matrix4[][], casts = true) {
    shapes.forEach((g, n) => { const list = places[n]!; if (!list.length) return; const all = new InstancedMesh(g, material, list.length); list.forEach((m, k) => all.setMatrixAt(k, m)); all.castShadow = casts; all.receiveShadow = true; this.scene.add(all); this.pieces.push(all); });
  }
  /** Draws what has been spread since the last time in as few calls as this renderer can. */
  private gather(renderer: WebGPURenderer) { this.crowds.push(...crowds(renderer, this.pieces.splice(0), this.scene)); }

  /** Brash along the banks: crumbs, pancakes and some larger plates, driven together by the wind in some places and nearly gone in others. */
  private slush() {
    const { bank, LENGTH, pointAt, slushFrom } = this.course, places: Matrix4[][] = [[], [], [], [], []], q = new Quaternion(), tip = new Quaternion(), lean = new Vector3();
    const put = (kind: number, s: number, side: number, off: number, y: number, w: number, h: number, tilt: number) => {
      const p = pointAt(s, side * off), a = this.random() * 6.3; q.setFromAxisAngle(UP, this.random() * 6.3).premultiply(tip.setFromAxisAngle(lean.set(Math.cos(a), 0, Math.sin(a)), tilt * this.random()));
      places[kind]!.push(new Matrix4().compose(new Vector3(p.x, y, p.z), q, new Vector3(w, h, w * (0.72 + this.random() * 0.4))));
    };
    for (let n = 0; n < 640; n++) {
      const s0 = this.random() * LENGTH, side = n % 2 ? 1 : -1, much = value(s0 * 0.07, side * 9, 61) * 0.65 + value(s0 * 0.21, side * 5, 62) * 0.35; if (this.random() > 0.1 + 1.5 * smooth(0.35, 0.75, much)) continue;
      const { edge } = bank(s0, side), from = slushFrom(edge) + 0.35, room = edge - from; if (room < 0.6) continue;
      // Each heap lies around one place. The largest pieces are in the middle of it, crumbs trail off along the bank.
      const at = edge - room * this.random() ** 1.5, inside = (off: number, r: number) => Math.max(from + r, Math.min(edge + 0.2, off)), size = 0.7 + this.random() ** 2 * 1.5, big = Math.min(size, room * 0.8);
      if (this.random() < 0.42) put(this.random() < 0.5 ? 0 : 1, s0, side, inside(at, big / 2), 0.03, big, 0.7 + big * 0.35, 0.05);
      for (let k = 1 + Math.floor(this.random() * 2.2 * much * 2); k > 0; k--) { const w = 0.3 + this.random() * 0.55; put(2, s0 + (this.random() - 0.5) * 4, side, inside(at + (this.random() - 0.5) * 2.4, w / 2), 0.025, w, 1, 0.06); }
      for (let k = 3 + Math.floor(this.random() * 9 * much); k > 0; k--) { const w = 0.09 + this.random() ** 2 * 0.4; put(this.random() < 0.5 ? 3 : 4, s0 + (this.random() + this.random() - 1) * 5, side, inside(at + (this.random() - 0.5) * 2.8, w / 2), 0.02, w, w * (0.45 + this.random() * 0.35), 0.5); }
    }
    this.spread([plate(3, 9, 0.2, true), plate(8, 7, 0.26, true), pancake(2), chunk(5, 0), chunk(9, 0)].map(floating), iceMaterial(this.noise, { light: 0xdde9ee, deep: 0xa9cad8, glow: 0.02, geology: 'glacier', floats: lift }), places, false);
  }

  /** Broken ice pushed up along the banks: low on the straights, high on headlands and on the outside of bends, where it shows the way from afar. */
  private async ridges() {
    const { bank, between, LENGTH, pointAt, SHORE } = this.course, { deepIce, isBuilt, isOpen, isTaken, stony } = this.setting;
    // Thin plates of young ice, thicker ones, and heavy blocks; what is left of seracs, high and worn down.
    const slab = [broken('slab-thin'), broken('slab'), broken('block'), broken('chunk')], old = [remnant(3), remnant(19), remnant(52), remnant(31, true), remnant(44, true)];
    const slabs: Matrix4[][] = slab.map(() => []), olds: Matrix4[][] = old.map(() => []), q = new Quaternion(), turn = new Quaternion(), tip = new Quaternion();
    const any = (list: Matrix4[][]) => list[Math.floor(this.random() * list.length)]!;
    const lay = (list: Matrix4[], x: number, y: number, z: number, lean: number, w: number, h: number) => {
      const a = this.random() * 6.3, b = this.random() * 6.3; q.copy(tip.setFromAxisAngle(new Vector3(Math.cos(a), 0, Math.sin(a)), lean)).multiply(turn.setFromAxisAngle(UP, b));
      list.push(new Matrix4().compose(new Vector3(x, y, z), q, new Vector3(w, h, w * (0.7 + this.random() * 0.5))));
    };
    // Old ice stands in the snow, `h` metres high. One in five has tipped over and sunk in. It keeps its whole foot on the bank.
    const stand = (s: number, side: number, off: number, h: number, worn: boolean) => {
      const wide = h * (worn ? 1.1 + this.random() * 0.5 : 0.8 + this.random() * 0.4), tipped = this.random() < 0.2, p = pointAt(s, side * (bank(s, side).edge + 0.9 + wide * 0.72 + off)), spot = this.course.nearest(p.x, p.z);
      if (isTaken(p.x, p.z) || spot.far < bank(spot.s, spot.side).edge + 0.7 + wide * 0.68) return;
      lay(olds[worn ? 3 + Math.floor(this.random() * 2) : Math.floor(this.random() * 3)]!, p.x, this.ground(p.x, p.z) - (tipped ? wide * 0.22 : h * 0.03), p.z, tipped ? 0.2 + this.random() * 0.22 : this.random() * 0.14, wide, h);
    };
    /** The lowest ground under a piece of this size, so that it lies on a slope and shows no empty space below. */
    const under = (x: number, z: number, size: number) => { const r = size * 0.42; return Math.min(this.ground(x, z), this.ground(x + r, z), this.ground(x - r, z), this.ground(x, z + r), this.ground(x, z - r)); };
    const rubble = (s: number, side: number, off: number, size: number) => { const p = pointAt(s, side * (bank(s, side).edge + 0.6 + size * 0.5 + off)); if (!isTaken(p.x, p.z)) lay(any(slabs), p.x, under(p.x, p.z, size) + size * 0.1, p.z, 0.2 + this.random(), size, 0.8 + size * 0.45); };
    // After the tunnel lie the remains of old bergs: groups around one high piece, with smaller ones and rubble that came off them, and open snow between.
    for (const side of [1, -1]) for (let s = this.random() * 12; s < LENGTH; s += 13 + this.random() * 15) {
      if (deepIce(s) < 0.6 || isOpen(s, side)) continue;
      const h = this.random() < 0.12 ? 6.8 : 3.4 + this.random() * 2.4, reach = h * 1.1; stand(s, side, 1 + this.random() * 3, h, false);
      for (let k = 2 + Math.floor(this.random() * 3); k > 0; k--) { const at = s + (this.random() < 0.5 ? -1 : 1) * reach * (0.6 + this.random() * 0.8); if (!isOpen(at, side)) stand(at, side, this.random() * 5, h * (0.25 + this.random() * 0.35), this.random() < 0.6); }
      for (let k = 7 + Math.floor(this.random() * 6); k > 0; k--) { const at = s + (this.random() + this.random() - 1) * reach * 1.7; if (!isOpen(at, side)) rubble(at, side, this.random() * h, 0.3 + this.random() ** 2 * 1.5); }
    }
    for (let s = 0; s < LENGTH; s += 0.5, await breathe()) for (const side of [1, -1]) {
      if (isOpen(s, side)) continue;
      const stone = stony(s, side);
      const a = pointAt(s - 6), b = pointAt(s + 6), bend = Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz) / 12;
      const { edge } = bank(s, side), head = (SHORE - edge) / 5, outer = Math.max(0, -bend * side * 45), start = smooth(26, 40, Math.abs(between(0, s)));
      const high = Math.min(1, Math.max(head, outer * 0.75) + 0.12) * (0.35 + 0.65 * start) * (1 - 0.75 * stone);
      // The ice stands in heaps with quiet snow between them: a few high places, not a hedge.
      const heap = smooth(0.3, 0.72, value(s * 0.1, side * 7, 71) * 0.6 + value(s * 0.27, side * 3, 72) * 0.4 + high * 0.18);
      // Stones take the place of most ice on a stony shore.
      if (this.random() < (0.05 + 1.0 * heap * heap) * (1 - 0.85 * stone)) { const size = 0.5 + this.random() ** 1.6 * (0.9 + (high + heap * 0.35) * 1.9), p = pointAt(s, side * (edge + 0.9 + size * 0.2 + this.random() ** 1.5 * (1.4 + high * 3.5))); lay(any(slabs), p.x, Math.min(0.45 + this.random() * heap * heap * high, Math.max(under(p.x, p.z, size), -0.15) + size * 0.2), p.z, this.random() < 0.3 ? 0.1 + this.random() * 0.2 : 0.35 + this.random() * 0.95, size, 0.75 + size * 0.45); }
      if (start > 0.9 && this.random() < Math.max(0, high - 0.3) * 0.2 * heap) stand(s, side, this.random() * 2.6, 0.9 + this.random() ** 1.5 * 2.6 * high, this.random() < 0.65);
    }
    // Slabs that stick out of the pressure ridges inland.
    for (let n = 0, found = 0; n < 9000 && found < 420; n++) {
      const x = -180 + this.random() * 360, z = -145 + this.random() * 282, much = this.pressed(x, z); if (much < 0.45 || this.random() > much) continue;
      await breathe();
      const spot = this.course.nearest(x, z), d = this.inland(x, z, spot); if (d < 9 || isBuilt(x, z) || isTaken(x, z) || this.wild(x, z, d, spot) < 0.7) continue;
      const size = 0.7 + this.random() ** 2 * 2.6; found++; lay(any(slabs), x, under(x, z, size) + size * 0.15, z, 0.3 + this.random() * 0.95, size, 0.9 + size * 0.4);
    }
    this.spread(slab, this.ice, slabs);
    this.spread(old, iceMaterial(this.noise, { snow: 1, light: 0xcfe3ea, deep: 0x4a94b8, glow: 0.07, geology: 'glacier' }), olds);
  }

  private growlers() {
    const { GROWLERS, RAMPS } = this.course;
    const lumps = [broken('growler-a'), broken('growler-b')];
    // Lumps of ice under the high end of each ramp, as if the pack had pushed the floe up on them.
    const many = (g: BufferGeometry, m: Material, places: Matrix4[]) => { const all = new InstancedMesh(g, m, places.length); places.forEach((p, n) => all.setMatrixAt(n, p)); all.castShadow = all.receiveShadow = true; this.scene.add(all); };
    const q = new Quaternion(), put = (r: Ramp, along: number, across: number, y: number, turn: number, scale: Vector3) => new Matrix4().compose(new Vector3(r.x + r.tx * along - r.tz * across, y, r.z + r.tz * along + r.tx * across), q.setFromAxisAngle(UP, turn), scale);
    many(lumps[1]!, this.clear, RAMPS.flatMap((r) => ([[1.9, -1.1, 1.15], [2.1, 1, 1.25], [0.3, 0.1, 0.95]] as const).map(([along, across, size]) => put(r, along, across, -0.35, along * 7 + across, new Vector3(size, size, size)))));
    // Marker flags at both corners of the high end, so a ramp shows from far away. They stand in the ice and stop nobody.
    const pole = new CylinderGeometry(0.035, 0.035, 2.6, 6), flag = new PlaneGeometry(1.15, 0.7, 6, 1), wood = yieldingNear(new MeshStandardMaterial({ color: 0x5b4630, roughness: 0.9 })), cloth = yieldingNear(new MeshStandardMaterial({ color: 0xe2461c, roughness: 0.8, side: DoubleSide })), at = flag.attributes.position!;
    for (let n = 0; n < at.count; n++) at.setZ(n, Math.sin((at.getX(n) + 0.57) * 4.2) * 0.1 * (at.getX(n) + 0.57)); flag.translate(0.6, 0, 0); flag.computeVertexNormals();
    // Turned by half a circle rather than mirrored, so both flags point outwards.
    const corners = RAMPS.flatMap((r) => [-1, 1].map((side) => ({ r, along: RAMP.half - 0.35, across: side * (RAMP.wide - 0.05), turn: Math.atan2(-r.tx, -r.tz) + (side < 0 ? Math.PI : 0) }))), one = new Vector3(1, 1, 1);
    many(pole, wood, corners.map((c) => put(c.r, c.along, c.across, 2, c.turn, one))); many(flag, cloth, corners.map((c) => put(c.r, c.along, c.across, 2.9, c.turn, one)));
    for (const [n, f] of GROWLERS.entries()) { const m = new Mesh(lumps[n % 2], this.clear); m.position.set(f.x, 0, f.z); m.rotation.y = f.turn; m.scale.setScalar(f.radius); m.castShadow = m.receiveShadow = true; this.scene.add(m); this.floes.push(m); this.afloat.push({ x: f.x, z: f.z, room: roomAt(this.course, f.s, f.side) }); }
  }

  /** Adds what comes from the model files. */
  furnish(models: Models, renderer: WebGPURenderer) {
    const { distanceToLine, RAMPS, SHORE } = this.course, { isBuilt, isTaken } = this.setting, before = this.scene.children.length;
    for (const r of RAMPS) {
      const o = models.floe.clone(), stand = new Group(); o.traverse((m) => { if (m instanceof Mesh) m.castShadow = m.receiveShadow = true; }); this.grade(o.getObjectByProperty('isMesh', true) as Mesh, models.floes, r.x, r.z, 5.65);
      // The model is longest along x, which points down the ramp here.
      o.scale.set((RAMP.half + 0.25) / 2.82, 1, (RAMP.wide + 0.25) / 2.61); o.rotation.y = Math.PI / 2; stand.add(o); stand.rotation.order = 'YXZ';
      stand.rotation.set(-Math.atan(RAMP.high / (2 * RAMP.half)), Math.atan2(r.tx, r.tz), 0); stand.position.set(r.x, RAMP.high / 2 - 0.27, r.z); this.scene.add(stand);
    }
    const berg = models.berg.getObjectByProperty('isMesh', true) as Mesh, put = (x: number, z: number, s: number, y: number) => { const m = new Mesh(berg.geometry, berg.material); m.position.set(x, y, z); m.scale.setScalar(s); m.rotation.y = this.random() * 6.3; m.castShadow = m.receiveShadow = true; const all = new Group(); all.add(m); this.scene.add(all); this.grade(m, models.bergs, x, z, 23 * s); };
    // Six large bergs far from each other, each with smaller ones that broke off it.
    const parts: Matrix4[][] = [[], []], free = (x: number, z: number, s: number) => distanceToLine(x, z) >= SHORE + 3 + s * 13.5 && !isBuilt(x, z) && !isTaken(x, z), large: [number, number][] = [];
    for (let n = 0; n < 1500 && large.length < 6; n++) {
      const x = -165 + this.random() * 320, z = -130 + this.random() * 250, s = 0.72 + this.random() * 0.42;
      if (!free(x, z, s) || large.some(([a, b]) => Math.hypot(a - x, b - z) < 62)) continue;
      large.push([x, z]); put(x, z, s, -0.4);
      for (let k = 0, near = 0; k < 14 && near < 2; k++) { const a = this.random() * 6.3, r = s * 13 + 3 + this.random() * 9, t = 0.16 + this.random() * 0.24, bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r; if (free(bx, bz, t)) { near++; const h = t * 13, wide = h * (1.1 + this.random() * 0.4); parts[k % 2]!.push(new Matrix4().compose(new Vector3(bx, this.ground(bx, bz) - 0.1, bz), new Quaternion().setFromAxisAngle(UP, this.random() * 6.3), new Vector3(wide, h, wide))); } }
    }
    this.spread([remnant(19), remnant(31, true)], iceMaterial(this.noise, { snow: 1, light: 0xcfe3ea, deep: 0x4a94b8, glow: 0.07, geology: 'glacier' }), parts); this.gather(renderer);
    // Those out at sea are never near, and stand in one call.
    const out = distant(models), one = new Matrix4(), turn = new Quaternion();
    for (let n = 0; n < FAR_BERGS; n++) { const a = (n / FAR_BERGS) * 6.283 + this.random() * 0.3, r = 270 + this.random() * 90, s = 1.8 + this.random() * 1.8; out.setMatrixAt(n, one.compose(new Vector3(Math.cos(a) * r, -2, Math.sin(a) * r), turn.setFromAxisAngle(UP, this.random() * 6.3), new Vector3(s, s, s))); }
    this.out = new InView(out); this.scene.add(out);
    const more = this.scene.children.slice(before); this.still.add(more, [out]);
    // Without the boats, or each would leave a wall in the water and an image that stays.
    this.mirror = new Mirror([...this.own, ...more].filter((o) => o !== this.dome && o !== this.tiles?.root && (o as Mesh).material !== this.water.material), (ax, az, bx, bz) => this.waterline(ax, az, bx, bz), this.light); if (this.sky.veil) this.mirror.glows(this.sky.veil.mirrored); if (this.landscape.lamps) this.mirror.glows(this.landscape.lamps.mirrored); for (const h of this.landscape.hulls ?? []) this.waterline(...h); this.edges.map.needsUpdate = true;
  }

  /** Adds the lighter forms of a model next to it. */
  private grade(m: Mesh, shapes: Forms, x: number, z: number, size: number) {
    const forms = shapes.map((g, n) => { if (!n) return m; const o = m.clone(false); o.geometry = g; o.visible = false; m.parent!.add(o); return o; }); this.graded.push({ forms, x, z, size });
  }

  /** A boat churns the water of an open sea here; `n` tells the boats apart. */
  churn(n: number, x: number, z: number, wide: number, power: number) { this.foam?.churn(n, x, z, wide, power); }

  /** Draws the picture. `over`: what is laid over the scene. */
  draw(renderer: WebGPURenderer, camera: PerspectiveCamera, over: readonly Object3D[] = []) { useLight(this.light); /* The map of what stands still needs all of them. */ this.out?.choose(this.still.due ? null : camera); for (const c of this.crowds) c.choose(camera); this.tiles?.look(camera); if (this.live) runLive(renderer, this.edges); this.sky.veil?.update(renderer, this.sky.time.value); this.landscape.lamps?.fit(renderer); this.foam?.step(renderer, SEA_TIME.value); if (this.mirror && MIRROR.on) this.mirror.render(renderer, camera); else reflections.wipe(renderer); drawScene(renderer, this.scene, camera, this.landscape.veil, { over }); }

  update(time: number, eye: Vector3, focus: Vector3, height: number, falls: readonly Fall[], collapses: readonly number[], seconds: number, traffic: Traffic = QUIET) {
    const waves = falls.filter((f) => f.t > 0 && !f.sea && !f.wake), open = falls.find((f) => f.sea); if (open) SEA_TIME.value = open.t; setWake(falls.find((f) => f.wake)?.wake); this.around?.position.set(eye.x, 0, eye.z); FALLS.forEach((v, n) => { const f = waves[n]; if (f) v.set(f.spot.x, f.spot.z, f.t, f.spot.power); else v.set(0, 0, -1, 0); });
    this.landscape.update(time, eye, height, falls, collapses, seconds, traffic);
    // A front that has come down throws no shadow any more; its rubble does, once it lies still.
    const fallen = collapses.map((t) => (t > 27 ? 2 : t > 4 ? 1 : 0)).join('').replace(/0+$/, ''); if (fallen !== this.fallen) { this.fallen = fallen; this.still.changed(); }
    show(this.still);
    // A form is used from where the error of its surface is about one point of the picture.
    const sharp = Math.max(1080, height) * 0.93;
    for (const { forms, x, z, size } of this.graded) { const away = Math.hypot(eye.x - x, eye.y, eye.z - z) - size / 2; let k = 0; while (k < COARSE.length && away > COARSE[k]! * size * sharp) k++; forms.forEach((o, n) => { o.visible = n === k; }); }
    this.sky.time.value = drift.value = time; this.water.time.value = time; this.tiles?.aim(focus.x, focus.z); this.live?.aim(eye, focus, seconds);
    this.dome.position.copy(eye); this.sky.veil?.mirrored.position.copy(eye);
    this.floes.forEach((f, n) => {
      const at = this.afloat[n]!, w = swell(falls, at.x, at.z, at.room), s = Math.sin(f.rotation.y), c = Math.cos(f.rotation.y);
      f.position.y = 0.05 + Math.sin(time * 0.9 + n * 2) * 0.05 + w.h; f.rotation.z = Math.sin(time * 0.7 + n) * 0.015 + (w.sx * c - w.sz * s) * 0.6; f.rotation.x = -(w.sx * s + w.sz * c) * 0.6;
    });
    // The shadow map moves in whole steps, so edges do not crawl.
    const grid = 52 / 2048 * 16, x = Math.round(focus.x / grid) * grid, z = Math.round(focus.z / grid) * grid;
    this.sun.target.position.set(x, 0, z); this.sun.position.set(x, 0, z).addScaledVector(this.light.sun, 120);
  }
}
