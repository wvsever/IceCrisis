import { CircleGeometry, Color, DirectionalLight, FogExp2, Group, HemisphereLight, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, ShapeGeometry, Shape, SkinnedMesh, Vector3, Vector4, type Material, type WebGLRenderer } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { add, build, type Box, type V3 } from '../sim/solid';
import { type Draw, type Frame, type Stage } from './stage';
import { iceMaterial, SUNWARD, TIDE, waterMaterial } from './materials';
import { beams, crystals, Dust, floe, fringe, many, pieces, rubble } from './nature-dressing';
import { chance } from './nature-relief';
import { Sky } from './nature-sky';
import { pile, plate, surface, wornBox, type Spot } from './terrain';

const { damp, lerp, clamp } = MathUtils;
/** Low from the side, so that every ridge throws a shadow. In the hall it comes down through the hole in the roof, onto the altar. */
const SUN = new Vector3(-0.66, 0.6, -0.46).normalize(), HALL_SUN = new Vector3(-0.1, 1, -0.16).normalize(), CRATER_SUN = new Vector3(-0.56, 0.74, -0.38).normalize(), MOON = new Vector3(-0.72, 0.52, -0.5).normalize();
/** Fog colour and thickness by region, and how much light comes from all around. */
interface Mood { fog: number; thick: number; sky: number; all: number }
const MOOD: Record<string, Mood> = {
  'The Broken Shore': { fog: 0xa9bac6, thick: 0.0075, sky: 0.62, all: 0.4 }, 'The Frozen Hall': { fog: 0x4d6673, thick: 0.0085, sky: 0.3, all: 0.4 }, 'Hall of Weights': { fog: 0x243945, thick: 0.0095, sky: 0.22, all: 0.34 },
  'The Drowned Passage': { fog: 0x20363e, thick: 0.0105, sky: 0.22, all: 0.33 }, 'Pump Station Nine': { fog: 0xa3b0b9, thick: 0.0105, sky: 0.6, all: 0.42 },
  'The Frozen Sea': { fog: 0x6f8494, thick: 0.0068, sky: 0.8, all: 0.5 }, 'The Deck': { fog: 0x6f8494, thick: 0.0085, sky: 0.8, all: 0.5 }, 'The Cargo Hold': { fog: 0x1b2a2e, thick: 0.012, sky: 0.34, all: 0.24 }, 'The Engine Room': { fog: 0x2e2119, thick: 0.014, sky: 0.34, all: 0.23 }, 'The Shaft': { fog: 0x2b2420, thick: 0.012, sky: 0.34, all: 0.23 }, 'The Bridge': { fog: 0x22343c, thick: 0.01, sky: 0.36, all: 0.25 },
};
/** The sea ice between the walls is one piece; these heaps on it are drawn as broken plates. */
const RIDGES: { min: V3; max: V3 }[] = [[-9, -5, 1.6, -18, -16], [4, 9, 1.8, -13, -11], [-22, -17, 2.6, -10, -5], [18, 23, 3, -48, -43], [-20, -15, 2.2, -50, -46], [10, 14.5, 3, 3, 8.5], [9, 13.5, 6, 9.5, 15]].map(([x0, x1, y1, z0, z1]) => ({ min: [x0!, 0, z0!], max: [x1!, y1!, z1!] }));

/** Sky, light, water, ice and snow of both levels. */
export class Nature {
  readonly sun = new DirectionalLight(0xffe2bf, 2.7);
  readonly ice: MeshStandardMaterial;
  private readonly hemi = new HemisphereLight(0xbcd8ec, 0x64798a, 1);
  private readonly fog = new FogExp2(0xb9cfdd, 0.0085);
  private readonly water: MeshStandardMaterial[] = [];
  private readonly sky: Sky;
  private readonly dust: Dust;
  private readonly kinds: Partial<Record<Box['kind'], Material>>;
  private readonly shores = { moving: new Vector4() };
  private readonly toSun: Vector3;
  private readonly frost: Material;
  private readonly haze = new Color(0xa9bac6);
  /** 0 to 1: daylight around her. */
  light = 1;
  /** 0 to 1: how far the sea has frozen over again. */
  freeze = 0;
  /** 0 to 1: how dark the sky is, with northern lights. */
  night = 0;

  constructor(private readonly stage: Stage, renderer: WebGLRenderer) {
    const { noise, scene, first, models: { photos } } = stage, { level } = stage.game;
    scene.fog = this.fog; this.night = first ? 0 : 0.82; this.toSun = (first ? SUN : MOON).clone(); SUNWARD.value = this.toSun;
    this.sky = new Sky(noise, this.toSun, this.night, renderer, scene); this.dust = new Dust(stage);

    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.06;
    Object.assign(this.sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 130 });
    scene.add(this.sun, this.sun.target, this.hemi);

    this.ice = iceMaterial(noise, first ? {} : { sea: true, deep: 0x5b8396, light: 0xc2d0d6 }, photos);
    const feet: Spot[] = [], eaves: Spot[] = [], ground = (g: ReturnType<typeof surface>) => { for (const q of g) stage.add(new Mesh(q, this.ice)); };
    const inWater = ([x, y, z]: V3) => level.water.some((w) => x > w.min[0] && x < w.max[0] && y < w.max[1] && z > w.min[2] && z < w.max[2]);
    if (first) {
      ground(surface(level.mass, {
        x: [-40, 60], y: [-8, 17], z: [-30, 84], fine: 0.8, feet, eaves, drowned: inWater,
        // The front of the glacier and the upper walls of the crater break away; around the cave mouth and the ledges they stay near.
        deep: ([x, y, z]) => (z < -15 && z > -16.5 ? (Math.abs(x) > 12.5 ? 3.6 : y > (x > 2.5 && x < 10.5 ? 11.4 : 7) ? 2.8 : 0) : z > 36.5 && y > 4 ? 2.6 : 0),
      }));
      // The glacier goes on along the coast.
      ground(surface(build([add(-300, -62, -8, 19, -12, 60), add(-300, -170, -8, 15, -60, -12), add(72, 320, -8, 20, -13, 60), add(200, 320, -8, 16, -70, -13)]), { x: [-120, 130], y: [-8, 22], z: [-60, 0], fine: 2.2, deep: () => 5, skyline: 14, drowned: ([, y]) => y < 0 }));
    } else {
      ground(surface(level.mass, { x: [-31, 31], y: [-8, 14], z: [-60, 86], fine: 1.05, wear: 0.3, skyline: 9, feet, leave: RIDGES, deep: ([x, , z]) => (Math.abs(x) > 29.5 || z > 85.5 || z < -59.5 ? 3 : 0), drowned: ([, y, z]) => y < -0.3 && z > -37 && z < -24 }));
      for (const [n, b] of RIDGES.entries()) { const m = new Mesh(pile(b.max.map((v, a) => v - b.min[a]!) as V3, n * 3.7 + 1), this.ice); m.position.set(...(b.min.map((v, a) => (v + b.max[a]!) / 2) as V3)); stage.add(m); }
      // Pack ice all the way to the horizon.
      for (const [w, d, x, z] of [[800, 325, 0, -237], [800, 325, 0, 262], [340, 180, -230, 12], [340, 180, 230, 12]] as const) { const p = new Mesh(new PlaneGeometry(w, d), this.ice); p.rotation.x = -Math.PI / 2; p.position.set(x, 0, z); scene.add(p); }
    }

    // Water: the open sea, and the flooded rooms.
    const rect = (x0: number, x1: number, z0: number, z1: number) => new Vector4((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2), pale = photos;
    const floes = level.boxes.filter((b) => b.kind === 'floe' || (!first && b.kind === 'crumble')).map((b) => rect(b.min[0], b.max[0], b.min[2], b.max[2])), drift = level.boxes.filter((b) => b.kind === 'floe').findIndex((b) => b.id === 'floe-2'); if (drift >= 0) this.shores.moving = floes[drift]!;
    const sea = waterMaterial(noise, 1, first ? { shores: [rect(-12, 12, -27, 0), rect(-400, 400, -15, 40), ...floes], mirror: new Vector4(-17, -400, 400, 20) } : { shores: [rect(-90, 90, -90, -37), rect(-90, 90, -24, 0), ...floes], mirror: new Vector4(-4, -9, 9, 9), mirrorColor: 0x241c1c, calm: 0.35 }); this.water.push(sea); if (!first) sea.envMapIntensity = 0.5;
    const plane = new Mesh(first ? new PlaneGeometry(1500, 800) : new PlaneGeometry(62, 15), sea); plane.rotation.x = -Math.PI / 2; plane.position.set(0, first ? 0 : -0.35, first ? -414 : -30.5); plane.receiveShadow = true; scene.add(plane);
    const pools = level.water.slice(1), pool = waterMaterial(noise, 0.7, { color: 0x0f3f48, calm: 0.3, shores: pools.length ? [rect(10, 19, -9, 20), rect(26, 40, 8, 20), rect(19, 26, 12, 30), rect(47, 60, -4, 20), rect(40, 47, 14, 22)] : [] }); this.water.push(pool);
    for (const w of pools) { const p = new Mesh(new PlaneGeometry(w.max[0] - w.min[0], w.max[2] - w.min[2]), pool); p.rotation.x = -Math.PI / 2; p.position.set((w.min[0] + w.max[0]) / 2, w.max[1], (w.min[2] + w.max[2]) / 2); scene.add(p); }

    this.kinds = {
      block: iceMaterial(noise, { snow: 0.3, deep: 0x4a87a6, light: 0xc6dbe4, glow: 0.05, wet: 0.35, own: true, size: 0.55, dust: 0.2 }, pale), crumble: iceMaterial(noise, { snow: 0.8, deep: 0x7aa3b4, light: 0xd5e4ea, glow: 0.05, wet: 0.3, own: true, size: 0.6, dust: 0 }, pale),
      cracked: iceMaterial(noise, { snow: 0, deep: 0x6fa9c0, light: 0xe2f0f5, glow: 0.12, own: true, size: 0.4, dust: 0 }, pale), gate: iceMaterial(noise, { snow: 0, deep: 0x2f5f78, light: 0x8fb2c0, glow: 0.05, wet: 0.7, own: true, size: 0.7, dust: 0.3 }, pale),
    };
    this.frost = iceMaterial(noise, { snow: 0, deep: 0xa9cfdd, light: 0xeef7fa, glow: 0.2, wet: 0.2, own: true, size: 0.25, dust: 0 }, pale);
    const loose = iceMaterial(noise, { snow: 1, deep: 0x7fb0c6, light: 0xd6e4ea, glow: 0.03, wet: 0.25, own: true, size: 0.35, dust: 0.15 }, pale), hanging = iceMaterial(noise, { snow: 0, deep: 0x8fbccd, light: 0xe0eef3, glow: 0.05, wet: 1, own: true, size: 0.3, dust: 0 }, pale);
    if (first) { decorateGlacier(stage, loose); fringe(stage, eaves, hanging); rubble(stage, feet, loose, 0.1); beams(stage, noise, new Vector3(0, 17, 8), HALL_SUN, [[3.1, 0, 0], [1.6, 1.2, 0.8], [1, -1.6, -1], [0.7, 0.4, 1.9]], 20); }
    else decorateSea(stage, loose, feet);
  }

  /** Draws the boxes of ice: floes, loose slabs, thin walls, blocks and gates. */
  readonly draw: Draw = (b, size) => {
    const { stage } = this, group = new Group();
    if (b.kind === 'floe') { const f = stage.models.floe.clone(); f.scale.set(size[0] / 5.3, 1.45, size[2] / 4.9); f.position.y = size[1] / 2 - 0.31 * 1.45 + 0.1; group.add(f); return group; }
    const m = this.kinds[b.kind];
    if (!m || (!stage.first && (b.kind === 'block' || b.kind === 'gate'))) return undefined;
    group.add(new Mesh(b.kind === 'crumble' ? plate(size, b.min[0] + b.min[2], 0.2) : wornBox(size, b.kind === 'cracked' ? 0.3 : b.kind === 'gate' ? 0.05 : 0.12, b.min[0]), m));
    if (b.kind === 'gate') paws(group, size, this.frost);
    return group;
  };

  /** Below the surface there is no sky, only dark water. */
  sink(wet: boolean) { this.sky.dome.visible = !wet; this.stage.scene.background = wet ? new Color(0x0c4a58) : null; }

  update(f: Frame) {
    const { stage } = this, { game } = stage, zone = game.level.zones.find((z) => z.name === game.zone) ?? game.level.zones[0]!, mood = MOOD[zone.name]!, k = 1 - Math.exp(-f.seconds * 1.6);
    this.light = damp(this.light, zone.sky, 1.6, f.seconds);
    this.fog.color.lerp(new Color(mood.fog), k); this.fog.density = lerp(this.fog.density, mood.thick, k);
    const night = Math.max(this.night, clamp(this.freeze * 1.2, 0, 1)), day = 1 - night * 0.45;
    this.hemi.intensity = lerp(this.hemi.intensity, mood.sky * day, k); stage.scene.environmentIntensity = lerp(stage.scene.environmentIntensity, mood.all * (stage.first ? day : 1 + (0.82 - this.night) * 1.2), k); this.sun.intensity = 2.7 * (1 - night * 0.58);
    this.sun.color.set(0xffe2bf).lerp(new Color(0xa8cbe6), night);
    if (night > 0) this.fog.color.lerp(new Color(0x14232f), Math.min(1, night * k * 3 * this.light));
    // The haze at the horizon is that of the open air, also seen from a cave.
    this.haze.lerp(new Color(MOOD[game.level.zones.at(stage.first ? 0 : -1)!.name]!.fog).lerp(new Color(0x14232f), night * 0.85), k);
    this.sky.update(f.time, night, f.eye, this.haze); this.dust.update(f.time, f.eye, clamp((0.6 - this.light) * 1.5, 0, 0.5));
    // The light turns while she is in the passage between the shore and the hall.
    if (stage.first) this.toSun.lerp(zone.name === 'Pump Station Nine' ? CRATER_SUN : zone.sky < 0.5 ? HALL_SUN : SUN, k).normalize();
    const step = 60 / 2048 * 8, s = (v: number) => Math.round(v / step) * step;
    this.sun.target.position.set(s(f.focus[0]), s(f.focus[1]), s(f.focus[2])); this.sun.position.copy(this.sun.target.position).addScaledVector(this.toSun, 70);
    TIDE.value = f.time;
    for (const w of this.water) { w.userData.uniforms.uDay.value = (1 - night * 0.8) * (w === this.water[0] ? 1 : 0.35); }
    this.water[0]!.userData.uniforms.uFreeze.value = this.freeze;
    const moving = game.level.boxes.find((b) => b.id === 'floe-2'); if (moving) { this.shores.moving.x = (moving.min[0] + moving.max[0]) / 2; this.shores.moving.y = (moving.min[2] + moving.max[2]) / 2; }
  }
}

const UP = new Vector3(0, 1, 0);
function bergs(stage: Stage, list: readonly (readonly [number, number, number, number])[]) {
  const berg = stage.models.berg.children[0] as Mesh;
  for (const [x, z, s, r] of list) { const m = new Mesh(berg.geometry, berg.material); m.position.set(x, -1, z); m.scale.setScalar(s); m.rotation.y = r; m.receiveShadow = true; stage.scene.add(m); }
}

function decorateGlacier(stage: Stage, loose: Material) {
  const { noise } = stage, random = chance(11);
  bergs(stage, [[-62, -78, 1.5, 0.4], [70, -92, 1.9, 2.4], [38, -52, 0.9, 1.2], [-95, -135, 2.4, 3.3], [15, -165, 2.2, 5]]);
  // Loose pack ice, and small bits that gather along the shore. The way across the floes stays clear.
  const plates: Parameters<typeof many>[3][] = [[], []], bits: Parameters<typeof many>[3] = [];
  for (let n = 0; n < 240; n++) {
    let x = 0, z = 0;
    do { x = (random() - 0.5) * 170; z = -20 - random() * 130; } while ((Math.abs(x) < 8.5 && z > -67) || (Math.abs(x) < 15 && z > -31) || Math.hypot(x + 25, z + 41) < 6);
    const s = 0.6 + random() ** 2 * 6; plates[n % 2]!.push({ at: new Vector3(x, -0.07, z), turn: new Quaternion().setFromAxisAngle(UP, random() * 6.3), size: new Vector3(s, 0.7 + s * 0.22, s) });
  }
  plates.forEach((p, n) => many(stage, floe(13 + n * 4, n + 1), loose, p, false));
  for (let n = 0; n < 620; n++) {
    const s = 0.08 + random() ** 3 * 0.5, r = random() ** 2 * 3, front = random() < 0.35, x = front ? (random() - 0.5) * 26 : (12.3 + random() * 48) * (random() < 0.5 ? -1 : 1), z = front ? -27.2 - r : -16.4 - r * 1.4;
    bits.push({ at: new Vector3(x, 0.02, z), turn: new Quaternion().setFromAxisAngle(UP, random() * 6.3), size: new Vector3(s, s * 0.45, s * (0.6 + random() * 0.4)) });
  }
  pieces(stage, loose, bits, false);
  // Clear crystals hold the light in the caves.
  const at = [
    [4.6, 6.2, -7, 0], [-13, 2, -4.6, 0], [13, 2, 20.6, 0], [-13, 2, 11, 0], [13, 2, 11.5, 0], [-9.6, 2, 18.6, 0], [-34.6, 2, -0.8, 0], [-17.2, 2, 16.8, 0], [-35, 7, 11, 0], [-22, 2, -1.2, 0], [-26.2, 2, 22.2, 0],
    [17, 2, 13, 1], [17, 2, -1, 1], [25, -6, 1.2, 1], [29.5, -6, 4.6, 1], [36.5, -6, 7.4, 1], [46, -6, 12.5, 1], [57, 2, 8, 1], [48.5, 2, 13.6, 1], [57, 2, 18.6, 1], [57, 4.8, -3, 1], [46, 9.2, 19, 1], [28, 10, 12.6, 0], [17, 10, 15.4, 0],
    [1.9, 2, 25, 0], [-1.9, 2, 31, 0],
  ] as const;
  many(stage, crystals(), iceMaterial(noise, { snow: 0, deep: 0x8cc4d8, light: 0xe6f5fa, glow: 0.42, wet: 0.6, own: true, size: 0.3, dust: 0 }, stage.models.photos), at.map(([x, y, z]) => ({ at: new Vector3(x, y - 0.02, z), turn: new Quaternion().setFromAxisAngle(UP, x * 1.7 + z), size: new Vector3(1, 1, 1) })), false);
  for (const [x, y, z, c] of at) stage.lamp(new Vector3(x, y + 1.7, z), c ? 0xa3dbdc : 0xa9d6ee, 11, () => 1);
  // The old bear of ice above the north gate.
  const statue = clone(stage.models.bear.scene), old = iceMaterial(noise, { snow: 0.75, deep: 0x4f8dab, light: 0xc9dee7, glow: 0.06, wet: 0.2, size: 0.5 }, stage.models.photos);
  statue.traverse((o) => { if (o instanceof SkinnedMesh) { o.frustumCulled = false; if ((o.material as Material).name !== 'bear-coat') o.visible = false; else { o.material = old; o.castShadow = o.receiveShadow = true; } } });
  statue.scale.setScalar(6.2); statue.position.set(0, 7.96, 20.3); statue.rotation.y = Math.PI; stage.scene.add(statue);
  stage.lamp(new Vector3(0, 9.5, 14.5), 0xc4e4f4, 24, () => 1);
}

function decorateSea(stage: Stage, loose: Material, feet: Spot[]) {
  const random = chance(29);
  bergs(stage, [[-95, -50, 1.7, 0.4], [102, -20, 2, 2.4], [-110, 70, 2.2, 1.2], [95, 125, 2.4, 3.3], [-40, 160, 2.6, 2], [40, -150, 2, 0.9]]);
  const bits: Parameters<typeof many>[3] = [], put = (x: number, z: number, s: number, y = 0) => bits.push({ at: new Vector3(x, y + s * 0.1, z), turn: new Quaternion().set(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize(), size: new Vector3(s, s * (0.35 + random() * 0.3), s) });
  // The hull has crushed the ice along its side.
  for (let n = 0; n < 420; n++) { const z = random() * 76, s = 0.12 + random() ** 2 * 0.36; put((random() < 0.5 ? -1 : 1) * (9 - s * 0.35), z, s); }
  for (let n = 0; n < 60; n++) put((random() - 0.5) * 18, 76 - random() * 0.05, 0.12 + random() ** 2 * 0.3);
  // Splinters around the heaps, flat enough to walk over.
  for (const b of RIDGES) for (let n = 0; n < 26; n++) { const a = random() < 0.5, x = a ? (random() < 0.5 ? b.min[0] : b.max[0]) : lerp(b.min[0], b.max[0], random()), z = a ? lerp(b.min[2], b.max[2], random()) : random() < 0.5 ? b.min[2] : b.max[2]; put(x + (random() - 0.5) * 0.24, z + (random() - 0.5) * 0.24, 0.1 + random() ** 2 * 0.26); }
  // Slush in the broken lead.
  for (let n = 0; n < 420; n++) { const near = random() ** 2 * 3.4, s = 0.07 + random() ** 3 * 0.55; put((random() - 0.5) * 58, random() < 0.5 ? -36.9 + near : -24.1 - near, s, -0.36); }
  rubble(stage, feet, loose, 0.16, bits);
}

/** A paw cut into both sides of a gate; frost has settled in the hollow. */
function paws(group: Group, size: V3, m: Material) {
  const k = Math.min(size[0], size[1]) * 0.27, pad = new Shape();
  pad.moveTo(-0.5, -0.28); pad.bezierCurveTo(-0.62, 0.12, -0.24, 0.3, 0, 0.32); pad.bezierCurveTo(0.24, 0.3, 0.62, 0.12, 0.5, -0.28); pad.bezierCurveTo(0.42, -0.52, 0.18, -0.44, 0, -0.42); pad.bezierCurveTo(-0.18, -0.44, -0.42, -0.52, -0.5, -0.28);
  const sole = new ShapeGeometry(pad, 10);
  for (const side of [-1, 1]) {
    const put = (d: Mesh, x: number, y: number) => { d.position.set(x * k * side, y * k, side * (size[2] / 2 + 0.012)); if (side < 0) d.rotation.y = Math.PI; group.add(d); };
    const p = new Mesh(sole, m); p.scale.setScalar(k); put(p, 0, -0.12);
    for (const [x, y, r, t] of [[-0.62, 0.42, 0.15, 0.4], [-0.23, 0.7, 0.17, 0.12], [0.23, 0.7, 0.17, -0.12], [0.62, 0.42, 0.15, -0.4]] as const) { const d = new Mesh(new CircleGeometry(r * k, 24), m); d.scale.y = 1.4; put(d, x, y); d.rotation.z = t; }
  }
}
