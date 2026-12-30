import {
  AdditiveBlending, BackSide, BoxGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, FogExp2, Group, HemisphereLight, InstancedMesh,
  MathUtils, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, Float32BufferAttribute, PMREMGenerator, PointLight, Quaternion, RepeatWrapping, RingGeometry, Scene, ShaderMaterial, SkinnedMesh, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector3,
  BufferGeometry, type Material, type Object3D, type WebGLRenderer,
} from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { TUNE, type Game } from '../sim/game';
import type { Box, V3 } from '../sim/solid';
import type { Models } from './assets';
import { Clips, dress } from './bear';
import { glowTexture, type Effects } from './effects';
import { hullMaterial, iceMaterial, noiseTexture, waterMaterial } from './materials';
import { surface, wornBox } from './terrain';

const { damp, lerp, clamp } = MathUtils;
export const HEART_COLORS: Record<string, number> = { 'heart-weights': 0x9fe8ff, 'heart-water': 0x54f0d0, 'heart-station': 0xb9a8ff, 'breaker-engine': 0xffb547, 'breaker-bridge': 0xffb547, 'breaker-mast': 0xffb547 };
const SUN = new Vector3(-0.42, 0.72, -0.62).normalize();
/** Fog colour and thickness by region. */
const MOOD: Record<string, { fog: number; thick: number }> = {
  'The Broken Shore': { fog: 0xa9c2d3, thick: 0.007 }, 'The Frozen Hall': { fog: 0x2f6480, thick: 0.011 }, 'Hall of Weights': { fog: 0x1d4560, thick: 0.013 },
  'The Drowned Passage': { fog: 0x0f3d4d, thick: 0.015 }, 'Pump Station Nine': { fog: 0xa3b2bd, thick: 0.011 },
  'The Frozen Sea': { fog: 0x8fb0c4, thick: 0.007 }, 'The Deck': { fog: 0x8fb0c4, thick: 0.009 }, 'The Cargo Hold': { fog: 0x1b2a2e, thick: 0.012 }, 'The Engine Room': { fog: 0x3a2015, thick: 0.016 }, 'The Shaft': { fog: 0x33241c, thick: 0.012 }, 'The Bridge': { fog: 0x22343c, thick: 0.01 },
};

interface Lamp { at: Vector3; color: Color; power: number; on: () => number }

export class World {
  readonly scene = new Scene();
  readonly sun = new DirectionalLight(0xffd9a8, 2.7);
  readonly ice: MeshStandardMaterial;
  private readonly hemi = new HemisphereLight(0xbfe0f5, 0x4c7185, 1);
  private readonly fog = new FogExp2(0xb9cfdd, 0.0085);
  private readonly water: MeshStandardMaterial[] = [];
  private readonly sky: ShaderMaterial;
  private readonly drawn: { box: Box; mesh: Object3D; base: Vector3 }[] = [];
  private readonly lamps: Lamp[] = [];
  private readonly lights: PointLight[] = [];
  private readonly hearts = new Map<string, Group>();
  private readonly fish: Object3D[] = [];
  private readonly stones = new Map<string, MeshStandardMaterial>();
  private readonly levers = new Map<string, { turn: Object3D; lamp: MeshStandardMaterial; done: number }>();
  private readonly plates = new Map<string, MeshStandardMaterial>();
  private readonly drones: { body: Group; cone: Mesh; spot: Mesh; rotor: Object3D; eye: MeshStandardMaterial }[] = [];
  private readonly icicles: Mesh[] = [];
  private readonly drill = new Group();
  private readonly shafts: ShaderMaterial;
  private readonly hot = new MeshStandardMaterial({ color: 0x401000, emissive: 0xff5a1c, emissiveIntensity: 3 });
  private readonly cub: { root: Object3D; clips: Clips };
  /** 0 to 1: daylight around her. */
  light = 1;
  /** 0 to 1: how far the sea has frozen over again. */
  freeze = 0;
  private hull: MeshStandardMaterial | undefined;
  /** 0 to 1: how dark the sky is, with northern lights. */
  night = 0;
  private readonly bulbs = new MeshStandardMaterial({ color: 0x443a28, emissive: 0xffdca0, emissiveIntensity: 5 });
  private readonly beltFace = beltTexture();
  private readonly cables: { load: Box; mesh: Mesh }[] = [];

  constructor(private readonly game: Game, models: Models, renderer: WebGLRenderer) {
    const noise = noiseTexture(), scene = this.scene;
    scene.fog = this.fog;
    this.sky = new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false, uniforms: { uNoise: { value: noise }, uTime: { value: 0 }, uSun: { value: SUN }, uAurora: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform sampler2D uNoise; uniform float uTime, uAurora; uniform vec3 uSun;
        void main(){ vec3 n = normalize(d); float h = max(n.y, 0.0), s = max(dot(n, uSun), 0.0);
          vec3 c = mix(vec3(.80,.74,.70), vec3(.36,.56,.72), smoothstep(0.,.24,h)); c = mix(c, vec3(.10,.24,.44), smoothstep(.2,.9,h));
          c += vec3(1.,.62,.32) * (pow(s, 7.) * .22 + pow(s, 60.) * .5); c += vec3(1.,.9,.75) * smoothstep(.9994,.9998,s) * 4.;
          vec2 p = n.xz / (h + .16); float k = texture2D(uNoise, p * .055 + uTime * .0006).r * .7 + texture2D(uNoise, p * .16 - uTime * .0009).r * .3;
          c = mix(c, mix(vec3(.62,.68,.76), vec3(1.,.93,.86), k), smoothstep(.5,.78,k) * .75 * smoothstep(.02,.2,h));
          c *= 1. - uAurora * .82;
          float r = texture2D(uNoise, vec2(p.x * .09 + uTime * .002, p.y * .02)).r, band = smoothstep(.46,.56,r) * smoothstep(.72,.56,r);
          float rays = .55 + .45 * texture2D(uNoise, vec2(p.x * .5 + uTime * .006, .3)).r;
          c += uAurora * band * rays * mix(vec3(.05,.95,.5), vec3(.35,.25,.95), smoothstep(.15,.8,h)) * smoothstep(.04,.3,h) * 1.3;
          gl_FragColor = vec4(c, 1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
        }`,
    });
    const dome = new Mesh(new SphereGeometry(400, 48, 24), this.sky);
    dome.name = 'sky';
    const skyScene = new Scene(); skyScene.add(dome);
    const ground = new Mesh(new CircleGeometry(390, 32), new MeshBasicMaterial({ color: 0x54707f })); ground.rotation.x = -Math.PI / 2; ground.position.y = -3; skyScene.add(ground);
    const pmrem = new PMREMGenerator(renderer); scene.environment = pmrem.fromScene(skyScene, 0, 1, 1000).texture; pmrem.dispose();
    scene.add(dome);

    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.06;
    Object.assign(this.sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 130 });
    scene.add(this.sun, this.sun.target, this.hemi);
    for (let n = 0; n < 5; n++) { const l = new PointLight(0xffffff, 0, 17, 1.6); this.lights.push(l); scene.add(l); }

    this.ice = iceMaterial(noise);
    const { level } = game, first = level.id === 1;
    this.night = first ? 0 : 0.82;
    for (const g of surface(level.mass, first ? { x: [-40, 60], y: [-8, 17], z: [-30, 84], cliff: -15 } : { x: [-30, 30], y: [-8, 14], z: [-60, 86], fine: 1.6, wear: 0.3 })) this.add(new Mesh(g, this.ice));
    if (level.hull) { const steel = this.hull = hullMaterial(noise); for (const g of surface(level.hull, { x: [0, 0], y: [0, 0], z: [0, 0], plain: true })) this.add(new Mesh(g, steel)); }

    // Water: the open sea, and the flooded rooms.
    const sea = waterMaterial(noise); this.water.push(sea);
    const plane = new Mesh(new PlaneGeometry(700, 330), sea); plane.rotation.x = -Math.PI / 2; plane.position.set(0, first ? 0 : -0.35, first ? -180 : -30); if (!first) plane.scale.set(0.088, 0.045, 1); plane.receiveShadow = true; scene.add(plane);
    const pool = waterMaterial(noise, 0.72); pool.color.set(0x15606e); this.water.push(pool);
    for (const w of game.level.water.slice(1)) { const p = new Mesh(new PlaneGeometry(w.max[0] - w.min[0], w.max[2] - w.min[2]), pool); p.rotation.x = -Math.PI / 2; p.position.set((w.min[0] + w.max[0]) / 2, w.max[1], (w.min[2] + w.max[2]) / 2); scene.add(p); }

    const materials: Partial<Record<Box['kind'], Material>> = {
      block: iceMaterial(noise, { snow: 0.25, deep: 0x2f7fb0, light: 0xd8f4ff, glow: 0.16 }), crumble: iceMaterial(noise, { snow: 0.35, deep: 0x7fa9b8, light: 0xe8f6fa, glow: 0.1 }),
      cracked: iceMaterial(noise, { snow: 0, deep: 0x6cc3e0, light: 0xf2fdff, glow: 0.3 }), gate: iceMaterial(noise, { snow: 0, deep: 0x123c58, light: 0x5fa9c8, glow: 0.12 }),
      steel: new MeshStandardMaterial({ color: 0x59646c, metalness: 0.75, roughness: 0.5 }), cage: new MeshStandardMaterial({ color: 0x8c3a1e, metalness: 0.6, roughness: 0.5 }), piston: new MeshStandardMaterial({ color: 0x9a7420, metalness: 0.6, roughness: 0.45 }),
    };
    this.add(new Group());
    for (const b of game.level.boxes) {
      if (b.kind === 'ice' || b.kind === 'hull') continue;
      const size = b.max.map((v, a) => v - b.min[a]!) as V3, group = new Group();
      if (b.kind === 'floe') {
        const f = models.floe.clone(); f.scale.set(size[0] / 5.3, 1.45, size[2] / 4.9); f.position.y = size[1] / 2 - 0.31 * 1.45 + 0.1; group.add(f); this.shade(f);
      } else if (b.kind === 'container') group.add(container(size, b.min[0] * 7 + b.min[2]));
      else if (!first && b.kind === 'block') group.add(container(size, 2));
      else if (b.kind === 'belt') { this.beltFace.repeat.set(8, size[2] / 2); group.add(new Mesh(new BoxGeometry(...size), new MeshStandardMaterial({ map: this.beltFace, roughness: 0.8 }))); }
      else if (b.kind === 'piston' || (!first && b.kind === 'gate')) { group.add(new Mesh(new BoxGeometry(...size), materials[b.kind === 'gate' ? 'steel' : 'piston'])); const lid = new Mesh(new BoxGeometry(size[0] + 0.02, 0.35, size[2] + 0.02), new MeshStandardMaterial({ map: hazardTexture(), roughness: 0.6 })); lid.position.y = size[1] / 2 - 0.17; group.add(lid); }
      else if (b.kind === 'cage') {
        for (let n = 0; n < 5; n++) for (const [x, z] of [[-1.3 + n * 0.65, -1.3], [-1.3 + n * 0.65, 1.3], [-1.3, -1.3 + n * 0.65], [1.3, -1.3 + n * 0.65]] as const) { const bar = new Mesh(new CylinderGeometry(0.05, 0.05, 2.8, 8), materials.cage); bar.position.set(x, 0, z); group.add(bar); }
        const lid = new Mesh(new BoxGeometry(2.8, 0.12, 2.8), materials.cage); lid.position.y = 1.4; group.add(lid);
      } else if (b.kind === 'steel') {
        group.add(new Mesh(new BoxGeometry(...size), b.id?.startsWith('crane') ? new MeshStandardMaterial({ color: 0xb98a1f, metalness: 0.4, roughness: 0.55 }) : materials.steel));
        if (b.id === 'gantry') for (const x of [-3, 3]) { const rail = new Mesh(new BoxGeometry(0.08, 0.08, size[2]), materials.steel); rail.position.set(x, 0.9, 0); group.add(rail); for (let z = -12.8; z <= 13; z += 2.56) { const post = new Mesh(new BoxGeometry(0.07, 0.9, 0.07), materials.steel); post.position.set(x, 0.5, z); group.add(post); } }
      } else {
        group.add(new Mesh(wornBox(size, b.kind === 'cracked' ? 0.3 : b.kind === 'gate' ? 0.05 : 0.09, b.min[0]), materials[b.kind]));
        if (b.kind === 'gate') paws(group, size);
      }
      this.shade(group);
      const base = new Vector3(...(b.min.map((v, a) => (v + b.max[a]!) / 2) as V3)); group.position.copy(base);
      scene.add(group); this.drawn.push({ box: b, mesh: group, base });
    }

    this.shafts = new ShaderMaterial({
      transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
      vertexShader: 'varying vec3 n, v; varying float h; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); n = normalMatrix * normal; v = -p.xyz; h = uv.y; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec3 n, v; varying float h; void main(){ float e = abs(dot(normalize(n), normalize(v))); gl_FragColor = vec4(vec3(.55,.8,1.) * pow(e, 2.5) * .13 * smoothstep(0., .35, h) * smoothstep(1., 7., length(v)), 1.); }',
    });
    if (first) for (const [r, o] of [[2.2, 0], [1.3, 0.8], [0.8, -1]] as const) { const s = new Mesh(new CylinderGeometry(r, r * 1.35, 24, 24, 1, true), this.shafts); s.position.set(-SUN.x * 9 + 0.5 + o, 10, -SUN.z * 9 + 1.5 + o); s.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), SUN); scene.add(s); }

    if (first) { this.decorate(models, noise); this.drillTower(); } else this.decorateShip(models);
    this.makeThings(models, noise);

    // Her cub waits on the last floe.
    const cub = clone(models.bear.scene); dress(cub); cub.scale.setScalar(0.95); cub.position.set(...(level.cub?.at ?? [-3, 0.55, -61.2] as V3)); cub.rotation.y = first ? 0.5 : Math.PI;
    scene.add(cub); this.cub = { root: cub, clips: new Clips(cub, models.bear.animations) };
  }

  /** Below the surface there is no sky, only dark water. */
  sink(wet: boolean) { this.scene.getObjectByName('sky')!.visible = !wet; this.scene.background = wet ? new Color(0x0c4a58) : null; }

  private add(o: Object3D) { this.shade(o); this.scene.add(o); }
  private shade(o: Object3D) { o.traverse((m) => { if (m instanceof Mesh) m.castShadow = m.receiveShadow = true; }); }

  private decorate(models: Models, noise: ReturnType<typeof noiseTexture>) {
    const berg = models.berg.children[0] as Mesh;
    for (const [x, z, s, r] of [[-62, -78, 1.5, 0.4], [70, -92, 1.9, 2.4], [38, -52, 0.9, 1.2], [-95, -135, 2.4, 3.3], [15, -165, 2.2, 5]] as const) { const m = new Mesh(berg.geometry, berg.material); m.position.set(x, -1, z); m.scale.setScalar(s); m.rotation.y = r; m.receiveShadow = true; this.scene.add(m); }
    // Loose pack ice.
    const small = new InstancedMesh(plate(), this.ice, 260), m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
    let seed = 11; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 260; n++) {
      let x = 0, z = 0;
      do { x = (random() - 0.5) * 150; z = -18 - random() * 110; } while ((Math.abs(x) < 8 && z > -67) || (Math.abs(x) < 13 && z > -29) || Math.hypot(x + 25, z + 41) < 5);
      const s = 0.6 + random() * random() * 5; small.setMatrixAt(n, m.compose(new Vector3(x, -0.06, z), q.setFromAxisAngle(up, random() * 6.3), new Vector3(s, 0.6 + s * 0.3, s)));
    }
    small.receiveShadow = true; this.scene.add(small);
    // Glowing crystals light the caves.
    const glow = iceMaterial(noise, { snow: 0, deep: 0x1fa0c8, light: 0xb8f6ff, glow: 0.55 }), crystal = new ConeGeometry(0.22, 1.5, 6);
    for (const [x, y, z, c] of [
      [4.6, 6.2, -7, 0], [-13, 2, -4.6, 0], [13, 2, 20.6, 0], [-13, 2, 11, 0], [13, 2, 11.5, 0], [-9.6, 2, 18.6, 0], [-34.6, 2, -0.8, 0], [-17.2, 2, 16.8, 0], [-35, 7, 11, 0], [-22, 2, -1.2, 0], [-26.2, 2, 22.2, 0],
      [17, 2, 13, 1], [17, 2, -1, 1], [25, -6, 1.2, 1], [29.5, -6, 4.6, 1], [36.5, -6, 7.4, 1], [46, -6, 12.5, 1], [57, 2, 8, 1], [48.5, 2, 13.6, 1], [57, 2, 18.6, 1], [57, 4.8, -3, 1], [46, 9.2, 19, 1], [28, 10, 12.6, 0], [17, 10, 15.4, 0],
      [1.9, 2, 25, 0], [-1.9, 2, 31, 0],
    ] as const) {
      const g = new Group();
      for (let n = 0; n < 6; n++) { const k = new Mesh(crystal, glow), a = n * 1.05 + x, t = n ? 0.35 : 0.05; k.position.set(Math.sin(a) * t, 0.45 - n * 0.05, Math.cos(a) * t); k.rotation.set(Math.cos(a) * t * 1.3, a, -Math.sin(a) * t * 1.3); k.scale.setScalar(1 - n * 0.11); g.add(k); }
      g.position.set(x, y - 0.05, z); this.scene.add(g);
      this.lamps.push({ at: new Vector3(x, y + 2.1, z), color: new Color(c ? 0x6fdcd2 : 0x7cd0ff), power: 11, on: () => 1 });
    }
    // The old bear of ice above the north gate.
    const statue = clone(models.bear.scene), old = iceMaterial(noise, { snow: 0.5, deep: 0x2f86ad, light: 0xd4f4ff, glow: 0.2 });
    statue.traverse((o) => { if (o instanceof SkinnedMesh) { o.frustumCulled = false; if ((o.material as Material).name !== 'bear-coat') o.visible = false; else { o.material = old; o.castShadow = true; } } });
    statue.scale.setScalar(6.2); statue.position.set(0, 7.96, 20.3); statue.rotation.y = Math.PI; this.scene.add(statue);
    this.lamps.push({ at: new Vector3(0, 9.5, 14.5), color: new Color(0x9fe0ff), power: 32, on: () => 1 });
  }

  private makeThings(models: Models, noise: ReturnType<typeof noiseTexture>) {
    const { level } = this.game, glow = glowTexture(), steel = new MeshStandardMaterial({ color: 0x4e5960, metalness: 0.75, roughness: 0.45 }), dark = new MeshStandardMaterial({ color: 0x23282c, metalness: 0.5, roughness: 0.6 }), scene = this.scene;
    const halo = (color: number, size: number, opacity = 0.55) => { const s = new Sprite(new SpriteMaterial({ map: glow, color, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity })); s.scale.setScalar(size); return s; };
    // Hearts.
    for (const h of level.hearts) {
      const g = new Group(), color = HEART_COLORS[h.id]!, m = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.85, roughness: 0.12, flatShading: true });
      const core = new Mesh(new OctahedronGeometry(0.42, 1), m); core.scale.y = 1.45; g.add(core, halo(color, 2.6));
      const orbit = new Mesh(new TorusGeometry(0.72, 0.018, 6, 48), new MeshBasicMaterial({ color })); orbit.rotation.x = 1.25; g.add(orbit);
      scene.add(g); this.hearts.set(h.id, g);
      this.lamps.push({ at: g.position, color: new Color(color), power: 9, on: () => (g.visible ? 1 : 0) });
      if (!h.caged) { const stand = new Mesh(wornBox([1, 0.7, 1], 0.1, h.at[0]), this.ice); stand.position.set(h.at[0], h.at[1] + 0.3, h.at[2]); this.add(stand); }
    }
    if (level.altar) {
    // Altar.
      const altar = new Mesh(new CylinderGeometry(0.9, 1.25, 1.1, 6), iceMaterial(noise, { snow: 0.6, deep: 0x1c5f86, light: 0xbdeaff, glow: 0.12 })); altar.position.set(level.altar[0], level.altar[1] + 0.5, level.altar[2]); this.add(altar);
      const ring = new Mesh(new RingGeometry(2.05, 2.2, 6), new MeshBasicMaterial({ color: 0x8fe6ff, transparent: true, opacity: 0.7 })); ring.rotation.x = -Math.PI / 2; ring.position.set(level.altar[0], level.altar[1] + 0.02, level.altar[2]); scene.add(ring);
    }
    // Fish to eat.
    for (const at of level.fish) { const f = new Group(); for (const c of models.fish.children) if (c instanceof SkinnedMesh) f.add(new Mesh(c.geometry, c.material)); f.scale.setScalar(2.1); f.position.set(at[0], at[1] + 0.75, at[2]); scene.add(f); this.fish.push(f); }
    // Memory stones.
    for (const s of level.stones) {
      const m = new MeshStandardMaterial({ color: 0x20303a, roughness: 0.7 }), g = new Group(), rock = new Mesh(wornBox([1, 1.7, 0.45], 0.14, s.at[0]), m);
      const mark = new MeshStandardMaterial({ color: 0x06222c, emissive: 0x6fe6ff, emissiveIntensity: 1.6 }); rock.position.y = 0.75; g.add(rock);
      for (const side of [-1, 1]) for (const [x, y, r] of [[0, 0.72, 0.17], [-0.2, 0.98, 0.07], [-0.07, 1.07, 0.07], [0.07, 1.07, 0.07], [0.2, 0.98, 0.07]] as const) { const d = new Mesh(new CircleGeometry(r, 18), mark); d.position.set(x, y, side * 0.23); if (side < 0) d.rotation.y = Math.PI; g.add(d); }
      g.position.set(s.at[0], s.at[1], s.at[2] + (s.id === 'stone-hall' ? 0 : 1.1)); g.rotation.y = Math.PI; this.add(g); this.stones.set(s.id, mark);
    }
    // Levers and valves.
    for (const l of level.levers) {
      const g = new Group(), lamp = new MeshStandardMaterial({ color: 0x200000, emissive: 0xff3b20, emissiveIntensity: 3 }), turn = new Group(), post = new Mesh(new CylinderGeometry(0.1, 0.16, 1.1, 10), l.look === 'lever' ? this.ice : steel); post.position.y = 0.55; g.add(post);
      if (l.look === 'breaker') { const box = new Mesh(new BoxGeometry(0.8, 1, 0.3), new MeshStandardMaterial({ map: hazardTexture(), roughness: 0.6 })); box.position.set(0, 0.95, 0.12); g.add(box); }
      if (l.look !== 'valve') { const arm = new Mesh(new CylinderGeometry(0.05, 0.05, 1, 8), dark); arm.position.y = 0.5; turn.add(arm); turn.rotation.x = -0.7; }
      else { const red = new MeshStandardMaterial({ color: 0xb8301a, metalness: 0.4, roughness: 0.45 }); turn.add(new Mesh(new TorusGeometry(0.42, 0.055, 10, 32), red)); for (let n = 0; n < 3; n++) { const s = new Mesh(new BoxGeometry(0.8, 0.06, 0.05), red); s.rotation.z = (n * Math.PI) / 3; turn.add(s); } turn.rotation.x = -0.9; }
      turn.position.y = 1.1; const bulb = new Mesh(new SphereGeometry(0.09, 12, 8), lamp); bulb.position.set(0, 0.75, -0.2); g.add(turn, bulb);
      g.position.set(...l.at); this.add(g); this.levers.set(l.id, { turn, lamp, done: 0 });
      this.lamps.push({ at: new Vector3(l.at[0], l.at[1] + 1.8, l.at[2]), color: new Color(0xff6a40), power: 12, on: () => (this.game.levers.has(l.id) ? 0.2 : 1) });
    }
    for (const p of level.plates) { const m = new MeshStandardMaterial({ color: 0x0c2a38, emissive: 0x4fc8f0, emissiveIntensity: 0.6, roughness: 0.5 }), x = (p.min[0] + p.max[0]) / 2, z = (p.min[2] + p.max[2]) / 2; const plate = new Mesh(new BoxGeometry(1.9, 0.06, 1.9), dark), edge = new Mesh(new RingGeometry(0.98, 1.16, 4, 1, Math.PI / 4), m); plate.position.set(x, p.min[1] + 0.01, z); edge.rotation.x = -Math.PI / 2; edge.position.set(x, p.min[1] + 0.05, z); this.add(plate); scene.add(edge); this.plates.set(p.id, m); }
    // Drones.
    for (let n = 0; n < level.drones.length; n++) {
      const body = new Group(), eye = new MeshStandardMaterial({ color: 0x100000, emissive: 0xffb040, emissiveIntensity: 4 }), hull = new Mesh(new SphereGeometry(0.42, 20, 14), dark), rotor = new Group();
      hull.scale.y = 0.6; body.add(hull);
      for (let a = 0; a < 4; a++) { const x = Math.cos(a * 1.571 + 0.785) * 0.75, z = Math.sin(a * 1.571 + 0.785) * 0.75, arm = new Mesh(new BoxGeometry(0.8, 0.06, 0.08), steel), ring = new Mesh(new TorusGeometry(0.32, 0.035, 8, 24), steel), blade = new Mesh(new BoxGeometry(0.58, 0.015, 0.06), dark); arm.position.set(x / 2, 0, z / 2); arm.rotation.y = -(a * 1.571 + 0.785); ring.position.set(x, 0.05, z); ring.rotation.x = Math.PI / 2; blade.position.set(x, 0.07, z); rotor.add(blade); body.add(arm, ring); }
      const lens = new Mesh(new SphereGeometry(0.13, 12, 8), eye); lens.position.y = -0.24; body.add(lens, rotor);
      const cone = new Mesh(new ConeGeometry(TUNE.sight, 1, 40, 1, true), new MeshBasicMaterial({ color: 0xffc060, transparent: true, opacity: 0.13, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }));
      const spot = new Mesh(new RingGeometry(TUNE.sight - 0.12, TUNE.sight, 48), new MeshBasicMaterial({ color: 0xffc060, transparent: true, opacity: 0.85, depthWrite: false, side: DoubleSide })); spot.rotation.x = -Math.PI / 2;
      this.shade(body); scene.add(body, cone, spot); this.drones.push({ body, cone, spot, rotor, eye });
      this.lamps.push({ at: body.position, color: new Color(0xffb050), power: 20, on: () => (this.game.powerOff ? 0 : 1) });
    }
    // Icicles.
    for (const i of level.icicles) { const m = new Mesh(new ConeGeometry(0.34, 1.9, 7), this.ice); m.rotation.x = Math.PI; m.position.set(...i.at); this.add(m); this.icicles.push(m); }
    // Steam grates on the gantry.
    for (const v of level.vents) { const grate = new Mesh(new BoxGeometry(v.size[0] - 0.4, 0.05, 0.9), this.hot); grate.position.set(v.at[0], v.at[1] + 0.01, v.at[2]); scene.add(grate); for (let n = 0; n * 0.65 < v.size[0] - 0.6; n++) { const b = new Mesh(new BoxGeometry(0.16, 0.05, 1), dark); b.position.set(v.at[0] - v.size[0] / 2 + 0.4 + n * 0.65, v.at[1] + 0.04, v.at[2]); scene.add(b); } }
  }

  private drillTower() {
    const steel = new MeshStandardMaterial({ color: 0x4e5960, metalness: 0.75, roughness: 0.45 }), dark = new MeshStandardMaterial({ color: 0x23282c, metalness: 0.5, roughness: 0.6 }), scene = this.scene;
    // The drill tower.
    const beams: [Vector3, Vector3][] = [], w = (y: number) => 3.1 - y * 0.095;
    for (let y = 0; y < 22; y += 3) for (let s = 0; s < 4; s++) { const c = (a: number, h: number) => new Vector3(Math.sin(a * 1.571 + 0.785) * w(h) * 1.414, 3.2 + h, 59 + Math.cos(a * 1.571 + 0.785) * w(h) * 1.414); beams.push([c(s, y), c(s, y + 3)], [c(s, y), c(s + 1, y)], [c(s, y), c(s + 1, y + 3)]); }
    const tower = new InstancedMesh(new BoxGeometry(0.16, 1, 0.16), steel, beams.length), m = new Matrix4(), q = new Quaternion();
    beams.forEach(([a, b], n) => { const d = b.clone().sub(a); tower.setMatrixAt(n, m.compose(a.clone().add(b).multiplyScalar(0.5), q.setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize()), new Vector3(1, d.length(), 1))); }); this.add(tower);
    const rod = new Mesh(new CylinderGeometry(0.28, 0.28, 24, 12), dark); rod.position.y = 13; this.drill.add(rod); for (let n = 0; n < 16; n++) { const f = new Mesh(new BoxGeometry(1.15, 0.1, 0.24), steel); f.position.y = 3.6 + n * 0.42; f.rotation.y = n * 0.7; this.drill.add(f); }
    this.drill.position.set(0, 0, 59); this.add(this.drill);
    const pit = new Mesh(new CylinderGeometry(1.5, 1.5, 0.2, 32), this.hot); pit.position.set(0, 3.2, 59); scene.add(pit);
    const beacon = new Sprite(new SpriteMaterial({ map: glowTexture(), color: 0xff5030, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 })); beacon.scale.setScalar(4); beacon.position.set(0, 27.6, 59); beacon.name = 'beacon'; scene.add(beacon);
    this.lamps.push({ at: new Vector3(0, 5.5, 56), color: new Color(0xff7a35), power: 70, on: () => (this.game.powerOff ? 0 : 1) });
    // Pipes from the valves to the drill.
    const pipe = (from: V3, to: V3) => { const a = new Vector3(...from), b = new Vector3(...to), d = b.clone().sub(a), p = new Mesh(new CylinderGeometry(0.24, 0.24, d.length(), 14), steel); p.position.copy(a.add(b).multiplyScalar(0.5)); p.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()); this.add(p); };
    pipe([-18, 2.25, 66.9], [-18, 2.25, 62]); pipe([-18, 2.25, 62], [-3, 2.25, 62]); pipe([16, 6.6, 70.6], [16, 6.6, 59]); pipe([16, 6.6, 59], [2, 6.6, 59]); pipe([0, 5.2, 80.4], [0, 5.2, 81.6]); pipe([0, 4.5, 75], [0, 2.4, 75]); pipe([0, 2.4, 75], [0, 2.4, 62]);
  }

  /** The ship's own things: crane, funnel, lamps, name, and the bow's slanting plates. */
  private decorateShip(models: Models) {
    const steel = new MeshStandardMaterial({ color: 0x59646c, metalness: 0.7, roughness: 0.5 }), yellow = new MeshStandardMaterial({ color: 0xb98a1f, metalness: 0.4, roughness: 0.55 }), dark = new MeshStandardMaterial({ color: 0x1b2023, metalness: 0.5, roughness: 0.6 });
    const bar = (size: V3, at: V3, m: Material = steel) => { const b = new Mesh(new BoxGeometry(...size), m); b.position.set(...at); this.add(b); return b; };
    const berg = models.berg.children[0] as Mesh;
    for (const [x, z, s, r] of [[-75, -40, 1.7, 0.4], [82, -10, 2, 2.4], [-88, 60, 2.2, 1.2], [70, 95, 2.4, 3.3]] as const) { const m = new Mesh(berg.geometry, berg.material); m.position.set(x, -1, z); m.scale.setScalar(s); m.rotation.y = r; this.scene.add(m); }
    // Gantry crane over the deck, with cables to its loads.
    bar([17.5, 0.8, 0.8], [0, 25, 9.8], yellow);
    for (const x of [-0.9, 0.9]) bar([0.35, 0.7, 38], [x, 25.6, 28], yellow);
    for (let z = 10; z < 46; z += 2.4) bar([1.8, 0.14, 0.14], [0, 25.5, z], yellow);
    bar([2.4, 4.6, 0.8], [0, 23, 46.4], yellow);
    for (const id of ['load-1', 'load-2']) for (const [x, z] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]] as const) { const c = new Mesh(new CylinderGeometry(0.035, 0.035, 9.3, 6), dark); c.userData.offset = [x, z]; this.scene.add(c); this.cables.push({ load: this.game.box(id), mesh: c }); }
    // Funnel, masts and boats.
    const funnel = new Mesh(new CylinderGeometry(1.7, 2, 5, 24), new MeshStandardMaterial({ color: 0x9a2a16, roughness: 0.6 })); funnel.position.set(0, 23.4, 63); this.add(funnel);
    const band = new Mesh(new CylinderGeometry(1.76, 1.8, 0.9, 24), new MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.7 })); band.position.set(0, 24.6, 63); this.add(band);
    bar([0.25, 7, 0.25], [0, 24.5, 52]); bar([4.5, 0.15, 0.15], [0, 26, 52]); bar([3, 0.5, 0.2], [0, 27.6, 52], dark);
    for (const x of [-8.2, 8.2]) { const boat = new Mesh(new SphereGeometry(1, 20, 12), new MeshStandardMaterial({ color: 0xd2561f, roughness: 0.6 })); boat.scale.set(1, 0.9, 3); boat.position.set(x, 15, 56); this.add(boat); bar([1.6, 0.2, 0.2], [x * 0.93, 16.2, 54.4]); bar([1.6, 0.2, 0.2], [x * 0.93, 16.2, 57.6]); }
    // Machines along the walls of the engine room.
    for (const x of [-7.1, 7.1]) for (let z = 45.6; z < 57; z += 3.1) { if (Math.abs(z - 54) < 2.6) continue; const drum = new Mesh(new CylinderGeometry(0.75, 0.75, 2.6, 20), steel); drum.rotation.x = Math.PI / 2; drum.position.set(x, 6.4, z); this.add(drum); const ring = new Mesh(new TorusGeometry(0.78, 0.06, 8, 24), this.hot); ring.position.set(x, 6.4, z + 0.8); this.scene.add(ring); }
    for (const x of [-5.5, 5.5]) { const p = new Mesh(new CylinderGeometry(0.2, 0.2, 16, 12), dark); p.rotation.x = Math.PI / 2; p.position.set(x, 7.6, 52); this.add(p); }
    // The wheel and desks on the bridge.
    const wheel = new Mesh(new TorusGeometry(0.55, 0.06, 10, 32), yellow); wheel.position.set(3.6, 18.4, 50.4); this.add(wheel); bar([2.4, 1.1, 0.8], [3.6, 17.55, 49.7], dark); bar([2.4, 1.1, 0.8], [-4, 17.55, 49.7], dark);
    for (const x of [-4.8, -4, -3.2, 2.8, 3.6, 4.4]) { const s = new Mesh(new PlaneGeometry(0.55, 0.35), new MeshStandardMaterial({ color: 0x03130f, emissive: 0x4fe0b0, emissiveIntensity: 1.2 })); s.position.set(x, 18.12, 49.8); s.rotation.x = -1.2; this.scene.add(s); }
    // The slanting plates of the bow, over the steps that she collides with.
    const bow = new BufferGeometry(), p: number[] = [], quad = (a: V3, b: V3, c: V3, d: V3) => p.push(...a, ...b, ...c, ...a, ...c, ...d);
    const line: [number, number][] = [[-9.03, 0], [-9.03, -0.6], [-1.35, -9.05], [1.35, -9.05], [9.03, -0.6], [9.03, 0]];
    for (let n = 0; n < 5; n++) { const [ax, az] = line[n]!, [bx, bz] = line[n + 1]!; quad([ax, -1, az], [ax, 9.01, az], [bx, 9.01, bz], [bx, -1, bz]); }
    quad([-9.03, 9.012, 0], [9.03, 9.012, 0], [9.03, 9.012, -0.6], [-9.03, 9.012, -0.6]); quad([-9.03, 9.012, -0.6], [9.03, 9.012, -0.6], [1.35, 9.012, -9.05], [-1.35, 9.012, -9.05]);
    bow.setAttribute('position', new Float32BufferAttribute(p, 3)); bow.computeVertexNormals();
    this.add(new Mesh(bow, this.hull));
    // Her name on both sides.
    const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d')!; x.fillStyle = '#e6e2d6'; x.font = '800 118px "Big Shoulders Display", "Arial Narrow", sans-serif'; x.letterSpacing = '14px'; x.fillText('IRON TIDE', 10, 108);
    const words = new CanvasTexture(c); words.colorSpace = SRGBColorSpace;
    for (const side of [-1, 1]) { const n = new Mesh(new PlaneGeometry(14, 1.75), new MeshStandardMaterial({ map: words, transparent: true, roughness: 0.7 })); n.position.set(side * 9.02, 7.2, 24); n.rotation.y = (side * Math.PI) / 2; this.scene.add(n); }
    // Lamps: all of them die with the power.
    const lamp = (at: V3, color: number, power: number) => { const b = new Mesh(new BoxGeometry(0.7, 0.14, 0.3), this.bulbs); b.position.set(...at); this.scene.add(b); this.lamps.push({ at: new Vector3(at[0], at[1] - 0.7, at[2]), color: new Color(color), power, on: () => (this.game.powerOff ? 0 : 1) }); };
    for (const [px, y, z] of [[-6, 7.9, 17], [6, 7.9, 20], [-6, 7.9, 34], [6, 7.9, 36]] as const) lamp([px, y, z], 0xffe0a8, 22);
    lamp([0, 4.35, 42], 0xffe0a8, 5);
    for (const [px, y, z] of [[0, 7.9, 46], [-4, 7.9, 55], [4, 7.9, 60], [-5, 7.9, 65.5]] as const) lamp([px, y, z], 0xffb070, 20);
    lamp([-1.6, 15, 67.6], 0xffc890, 12); lamp([4.5, 12.5, 61], 0xffc890, 12);
    for (const [px, y, z] of [[-3, 20.3, 53], [3, 20.3, 60], [0, 20.3, 65]] as const) lamp([px, y, z], 0xffe8c8, 20);
    for (const [px, y, z] of [[-8.4, 14, 11], [8.4, 14, 11], [-5, 15.6, 45.6], [5, 15.6, 45.6], [0, 24.4, 24], [0, 14.2, 3.4]] as const) lamp([px, y, z], 0xffe2b0, 24);
    for (let z = 3; z < 74; z += 6) for (const side of [-1, 1]) { const port = new Mesh(new CircleGeometry(0.24, 18), this.bulbs); port.position.set(side * 9.02, 5.4, z); port.rotation.y = (side * Math.PI) / 2; this.scene.add(port); }
    for (const px of [-4.2, 4.2]) this.lamps.push({ at: new Vector3(px * 3.3, 8, -3), color: new Color(0xffd9a0), power: 22, on: () => (this.game.powerOff ? 0 : 1) });
  }

  /** Free, the cub follows in her footsteps; before that it waits. */
  private drawCub(time: number, seconds: number) {
    const { root, clips } = this.cub, step = this.game.trail[0];
    clips.at('idle', time + 4, true);
    if (!this.game.cub || !step) { clips.show({ idle: 1 }, 1); return; }
    const before = root.position.clone(), far = Math.hypot(step.at[0] - before.x, step.at[1] - before.y, step.at[2] - before.z) > 6, now = this.game.pos;
    // It stops beside her instead of inside her.
    if (far || Math.hypot(now[0] - step.at[0], now[2] - step.at[2]) > 1.5 || Math.abs(now[1] - step.at[1]) > 1) { const k = far ? 1 : 1 - Math.exp(-seconds * 14); root.position.lerp(new Vector3(...step.at), k); root.rotation.y = step.yaw; }
    const speed = seconds > 0 && !far ? Math.hypot(root.position.x - before.x, root.position.z - before.z) / seconds : 0, run = clamp(speed / 2.5, 0, 1);
    if (step.mode === 'air' && speed > 0.5) { clips.at('airborne', 0.3); clips.show({ airborne: 1 }, seconds); }
    else { clips.at('run', time * 2.6, true); clips.show({ run, idle: 1 - run }, seconds); }
  }
  /** Where the cub is drawn, for the ending. */
  placeCub(at: V3, yaw: number) { this.cub.root.position.set(...at); this.cub.root.rotation.y = yaw; this.game.trail.length = 0; }

  /** Draws the state of the game at this moment. */
  update(seconds: number, time: number, eye: Vector3, focus: V3, effects: Effects) {
    const { game } = this, zone = game.level.zones.find((z) => z.name === game.zone) ?? game.level.zones[0]!, mood = MOOD[zone.name]!, k = 1 - Math.exp(-seconds * 1.6);
    this.light = damp(this.light, zone.sky, 1.6, seconds);
    this.fog.color.lerp(new Color(mood.fog), k); this.fog.density = lerp(this.fog.density, mood.thick, k);
    const night = Math.max(this.night, clamp(this.freeze * 1.2, 0, 1)), day = 1 - night * 0.45;
    this.hemi.intensity = (0.34 + this.light * 0.2) * day; this.scene.environmentIntensity = (0.22 + this.light * 0.2) * day; this.sun.intensity = 2.7 * (1 - night * 0.6);
    this.sun.color.set(0xffd9a8).lerp(new Color(0x9fd8e8), night);
    if (night > 0) this.fog.color.lerp(new Color(0x16323f), Math.min(1, night * k * 3 * this.light));
    this.sky.uniforms.uTime!.value = time;
    this.scene.getObjectByName('sky')!.position.copy(eye);
    const step = 60 / 2048 * 8, s = (v: number) => Math.round(v / step) * step;
    this.sun.target.position.set(s(focus[0]), s(focus[1]), s(focus[2])); this.sun.position.copy(this.sun.target.position).addScaledVector(SUN, 70);
    for (const w of this.water) { w.userData.uniforms.uTime.value = time; }
    this.water[0]!.userData.uniforms.uFreeze.value = this.freeze;
    this.sky.uniforms.uAurora!.value = night;
    this.drawCub(time, seconds);
    for (const c of this.cables) { const [x, z] = c.mesh.userData.offset as [number, number]; c.mesh.position.set((c.load.min[0] + c.load.max[0]) / 2 + x * 0.7, (c.load.max[1] + 25.3) / 2, (c.load.min[2] + c.load.max[2]) / 2 + z * 0.7); c.mesh.scale.y = (25.3 - c.load.max[1]) / 9.3; }
    this.beltFace.offset.y = -time * 1.5; this.bulbs.emissiveIntensity = damp(this.bulbs.emissiveIntensity, game.powerOff ? 0.02 : 5, 4, seconds);
    if (game.level.id === 2 && !game.powerOff && Math.random() < 0.2) effects.mist([(Math.random() - 0.5) * 1.5, 26.2, 63]);

    // The nearest lamps get the real lights.
    const near = this.lamps.map((l) => ({ l, d: l.at.distanceTo(eye) * 0.35 + l.at.distanceTo(this.sun.target.position) * 0.65, on: l.on() })).filter((n) => n.on > 0 && n.d < 26).sort((a, b) => a.d - b.d);
    this.lights.forEach((light, n) => { const x = near[n]; if (!x) { light.intensity = 0; return; } const edge = near[this.lights.length]?.d ?? 26; light.position.copy(x.l.at); light.color.copy(x.l.color); light.intensity = x.l.power * x.on * clamp((edge - x.d) / 2.5, 0, 1); });

    for (const { box, mesh, base } of this.drawn) {
      if (box.kind === 'gate') { const open = game.gates.get(box.id!) ?? 0; mesh.position.y = base.y - (box.max[1] - box.min[1] + 0.05) * open; mesh.visible = open < 1; if (open > 0 && open < 1) { mesh.position.x = base.x + Math.sin(time * 70) * 0.02; effects.puff([base.x + (Math.random() - 0.5) * 4, box.min[1], base.z - 0.6], 1, 1); } continue; }
      mesh.visible = box.on;
      if (box.kind === 'block' || box.delta) { mesh.position.x = (box.min[0] + box.max[0]) / 2; mesh.position.y = (box.min[1] + box.max[1]) / 2; mesh.position.z = (box.min[2] + box.max[2]) / 2; }
      if (box.kind === 'floe') { mesh.position.y = base.y - 0.03 + (1 - this.freeze) * Math.sin(time * 0.9 + base.z) * 0.035; mesh.rotation.z = (1 - this.freeze) * Math.sin(time * 0.7 + base.x) * 0.006; }
      if (box.kind === 'crumble') { const c = game.crumbles.find((q) => q.box === box)!; mesh.position.x = base.x + (c.time >= 0 && c.time < 1.1 ? Math.sin(time * 60) * 0.035 : 0); }
    }
    for (const h of game.level.hearts) {
      const g = this.hearts.get(h.id)!, placed = game.placed.indexOf(h.id);
      g.visible = !game.carried.includes(h.id);
      if (placed >= 0) { const a = time * 0.7 + placed * 2.094; g.position.set(game.level.altar![0] + Math.sin(a) * 0.75, game.level.altar![1] + 1.9 + Math.sin(time * 1.4 + placed) * 0.1, game.level.altar![2] + Math.cos(a) * 0.75); g.scale.setScalar(0.62); }
      else g.position.set(h.at[0], h.at[1] + (h.caged ? 1.2 : 1.45) + Math.sin(time * 1.6) * 0.1, h.at[2]);
      g.rotation.y = time * 0.9;
    }
    this.fish.forEach((f, n) => { const at = game.level.fish[n]!; f.visible = !game.fish.has(n) && f.position.distanceToSquared(eye) < 1600; f.rotation.y = time * 1.3 + n; f.position.y = at[1] + 0.75 + Math.sin(time * 2 + n) * 0.08; });
    for (const [id, m] of this.stones) m.emissiveIntensity = game.stones.has(id) ? 0.35 : 1.5 + Math.sin(time * 2.4) * 0.6;
    for (const [id, l] of this.levers) { const on = game.levers.has(id); l.done = damp(l.done, on ? 1 : 0, 3.5, seconds); if (game.level.levers.find((x) => x.id === id)!.look !== 'valve') l.turn.rotation.x = -0.7 + l.done * 1.4; else l.turn.rotation.z = l.done * 9; l.lamp.emissive.set(on ? 0x30ff90 : 0xff3b20); }
    for (const [id, m] of this.plates) m.emissiveIntensity = game.plates.has(id) ? 3 : 0.6 + Math.sin(time * 2) * 0.2;
    this.drones.forEach((d, n) => {
      const s = game.drones[n]!, off = game.powerOff, stun = s.stun > 0, ground = floorBelow(game, s.at), color = stun ? 0x60b8ff : s.sees > 0 ? 0xff3010 : 0xffc060;
      d.body.position.set(s.at[0], s.at[1] + (off ? 0 : Math.sin(time * 3 + n) * 0.08), s.at[2]); d.body.rotation.z = stun ? Math.sin(time * 22) * 0.2 : off ? 0.25 : 0;
      if (!off) for (const b of d.rotor.children) b.rotation.y = time * 40;
      d.eye.emissive.set(off ? 0x000000 : color);
      d.cone.visible = d.spot.visible = !off && !stun;
      const h = s.at[1] - ground - 0.3; d.cone.scale.y = h; d.cone.position.set(s.at[0], ground + h / 2, s.at[2]); d.spot.position.set(s.at[0], ground + 0.07, s.at[2]);
      for (const m of [d.cone, d.spot]) (m.material as MeshBasicMaterial).color.set(color);
      if (stun && Math.random() < 0.4) effects.sparkle(s.at, new Color(0x80c8ff), 1);
    });
    this.icicles.forEach((m, n) => { const i = game.icicles[n]!; m.visible = i.state !== 'gone'; m.position.set(i.at[0] + (i.state === 'shake' ? Math.sin(time * 80) * 0.04 : 0), i.y - 0.7, i.at[2]); });
    game.level.vents.forEach((v, n) => { if (game.ventOpen(n) && Math.hypot(eye.x - v.at[0], eye.z - v.at[2]) < 45) effects.steam(v.at, v.size[0]); });
    const running = !game.powerOff;
    if (running && game.level.id === 1) { this.drill.rotation.y = time * 5; if (Math.random() < 0.25 && Math.hypot(eye.x, eye.z - 59) < 50) effects.mist([(Math.random() - 0.5) * 2, 3.5, 59 + (Math.random() - 0.5) * 2]); }
    this.hot.emissiveIntensity = damp(this.hot.emissiveIntensity, running ? 3 : 0.02, 1.2, seconds);
    const beacon = this.scene.getObjectByName('beacon'); if (beacon) beacon.visible = running && time % 1.6 < 0.8;
  }
}

/** Chevrons of a running belt. */
function beltTexture(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!;
  x.fillStyle = '#16191b'; x.fillRect(0, 0, 128, 128); x.strokeStyle = '#c9952a'; x.lineWidth = 14; x.beginPath(); x.moveTo(14, 88); x.lineTo(64, 40); x.lineTo(114, 88); x.stroke(); x.fillStyle = '#050607'; x.fillRect(0, 0, 128, 5);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.rotation = 0; return t;
}
let hazard: CanvasTexture | undefined;
/** Black and yellow stripes for things that move or bite. */
function hazardTexture(): CanvasTexture {
  if (hazard) return hazard;
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d')!;
  x.fillStyle = '#caa02c'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#17191a'; for (let n = -1; n < 5; n++) { x.beginPath(); x.moveTo(n * 64, 64); x.lineTo(n * 64 + 32, 64); x.lineTo(n * 64 + 80, 0); x.lineTo(n * 64 + 48, 0); x.fill(); }
  hazard = new CanvasTexture(c); hazard.colorSpace = SRGBColorSpace; return hazard;
}

function floorBelow(game: Game, p: V3) { let y = -8; for (const b of game.level.boxes) if (b.on && p[0] > b.min[0] && p[0] < b.max[0] && p[2] > b.min[2] && p[2] < b.max[2] && b.max[1] < p[1]) y = Math.max(y, b.max[1]); return y; }

/** A thin slab with an uneven outline. */
function plate(): BufferGeometry {
  const g = new CylinderGeometry(0.5, 0.44, 0.32, 9, 1), p = g.attributes.position!;
  for (let n = 0; n < p.count; n++) { const a = Math.atan2(p.getX(n), p.getZ(n)), k = 1 + Math.sin(a * 2 + 1) * 0.18 + Math.sin(a * 5) * 0.12; p.setX(n, p.getX(n) * k); p.setZ(n, p.getZ(n) * k * 0.8); }
  g.computeVertexNormals();
  return g;
}

/** A paw carved into both sides of a gate. */
function paws(group: Group, size: V3) {
  const m = new MeshStandardMaterial({ color: 0x0a3040, emissive: 0x67dcff, emissiveIntensity: 0.9 }), k = Math.min(size[0], size[1]) * 0.3;
  for (const side of [-1, 1]) for (const [x, y, r] of [[0, -0.2, 0.5], [-0.62, 0.5, 0.2], [-0.22, 0.78, 0.2], [0.22, 0.78, 0.2], [0.62, 0.5, 0.2]] as const) { const d = new Mesh(new CircleGeometry(r * k, 28), m); d.position.set(x * k, y * k, side * (size[2] / 2 + 0.01)); if (side < 0) d.rotation.y = Math.PI; group.add(d); }
}

const PAINT = ['#a33a22', '#2d5a72', '#c08a2a', '#4d5b62'];
/** A freight container: ribs and lettering painted on a plain box. */
function container(size: V3, seed: number): Mesh<BufferGeometry, MeshStandardMaterial[]> {
  const color = PAINT[Math.abs(Math.round(seed)) % PAINT.length]!;
  const face = (w: number, h: number, words: boolean) => {
    const c = document.createElement('canvas'); c.width = Math.round(w * 90); c.height = Math.round(h * 90); const x = c.getContext('2d')!;
    x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
    for (let n = 0; n < c.width; n += 26) { x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(n, 10, 8, c.height - 20); x.fillStyle = 'rgba(255,255,255,.13)'; x.fillRect(n + 9, 10, 4, c.height - 20); }
    x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 0, c.width, 9); x.fillRect(0, c.height - 9, c.width, 9);
    if (words) { x.fillStyle = 'rgba(240,240,235,.85)'; x.font = '800 58px sans-serif'; x.fillText('STATION 9', 46, c.height * 0.45); x.font = '600 24px sans-serif'; x.fillText('HOT WATER DRILLING', 48, c.height * 0.45 + 34); }
    for (let n = 0; n < 40; n++) { x.fillStyle = `rgba(${90 + n},50,25,.18)`; x.fillRect(Math.abs(Math.sin(n * 91 + seed)) * c.width, Math.abs(Math.cos(n * 37 + seed)) * c.height, 4 + (n % 5) * 5, 12 + (n % 7) * 9); }
    const g = x.createLinearGradient(0, 0, 0, 34); g.addColorStop(0, 'rgba(235,244,250,.95)'); g.addColorStop(1, 'rgba(235,244,250,0)'); x.fillStyle = g; x.fillRect(0, 0, c.width, 34);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.wrapS = RepeatWrapping; t.anisotropy = 4; return new MeshStandardMaterial({ map: t, roughness: 0.7, metalness: 0.2 });
  };
  const side = face(size[2], size[1], size[2] > 4), end = face(size[0], size[1], size[0] > 4), top = new MeshStandardMaterial({ color: 0xe4edf3, roughness: 0.95 });
  return new Mesh(new BoxGeometry(...size) as BufferGeometry, [side, side, top, top, end, end]);
}
