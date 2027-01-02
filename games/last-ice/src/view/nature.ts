import { Color, DirectionalLight, FogExp2, Group, HemisphereLight, MathUtils, Mesh, PlaneGeometry, Quaternion, SkinnedMesh, Vector3, Vector4, type Material } from 'three';
import type { NodeMaterial, WebGPURenderer } from 'three/webgpu';
import { add, build, type Box, type V3 } from '../sim/solid';
import type { Solid } from './solid';
import { type Draw, type Frame, type Stage } from './stage';
import { iceMaterial, LITE, SUNWARD, TIDE, waterMaterial } from './materials';
import { carved, shards } from './nature-carve';
import { crumbs, Drift, drips, falls, flowers, shafts, type Floor } from './nature-ground';
import { beams, Dust, SMALL, floe, fringe, many, pieces, rubble, spread } from './nature-dressing';
import { cookCoat } from './bear-coat';
import { copyOf } from './bear-locks';
import { cook } from './nature-cook';
import { Live } from './nature-live';
import { Mirrors } from './nature-mirror';
import { chance } from './nature-relief';
import { blocked, blocks, DEEP, SHORE } from './nature-blocks';
import { ALONG, behind, dives, stretches } from './nature-front';
import { FarFjord, type Fjord } from './nature-fjord';
import { Horizon } from './nature-horizon';
import { mist, Sky } from './nature-sky';
import { pile, plate, rough, surface, wornBox, type Spot } from './terrain';
import { named } from './solid';
import { abs, Fn, positionWorld, smoothstep, vec4, type N } from './tsl';

const { damp, lerp, clamp } = MathUtils;
/** Low from the side, so that every ridge throws a shadow. In the hall it comes down through the hole in the roof, onto the altar. */
/** Where the sun or the moon stands when a level begins. */
export const lightOfLevel = (level: number) => (level === 1 ? SUN : level === 2 ? MOON : MORNING);
const SUN = new Vector3(-0.66, 0.6, -0.46).normalize(), HALL_SUN = new Vector3(-0.1, 1, -0.16).normalize(), CRATER_SUN = new Vector3(-0.56, 0.74, -0.38).normalize(), MOON = new Vector3(-0.72, 0.52, -0.5).normalize(), /** Over the sea, so that the quays and the front of the houses lie in the light. */ MORNING = new Vector3(-0.62, 0.42, 0.56).normalize();
/** Fog colour and thickness by region, and how much light comes from all around. */
interface Mood { fog: number; thick: number; sky: number; all: number; /** Colour of the light from above and from below, where it is not that of the open sky: inside the ship walls and lamps throw it back. */ round?: [number, number] }
const MOOD: Record<string, Mood> = {
  ...Object.fromEntries(['The Drift Ice', 'The Fishing Quay', 'The Supply Quay', 'The Research Ship', 'The Settlement', 'The Far Shore', 'The Harbour'].map((name) => [name, { fog: 0xa9bac6, thick: 0.0011, sky: 0.5, all: 0.34 }])),
  'The Broken Shore': { fog: 0xa9bac6, thick: 0.0048, sky: 0.5, all: 0.32 }, 'The Frozen Hall': { fog: 0x4d6673, thick: 0.0085, sky: 0.3, all: 0.4 }, 'Hall of Weights': { fog: 0x243945, thick: 0.0095, sky: 0.22, all: 0.34 },
  'The Drowned Passage': { fog: 0x20363e, thick: 0.0105, sky: 0.22, all: 0.33 }, 'Pump Station Nine': { fog: 0xa3b0b9, thick: 0.0105, sky: 0.6, all: 0.42 },
  'The Frozen Sea': { fog: 0x6f8494, thick: 0.0068, sky: 0.8, all: 0.5 }, 'The Deck': { fog: 0x6f8494, thick: 0.0085, sky: 0.8, all: 0.5 }, 'The Cargo Hold': { fog: 0x1b2a2e, thick: 0.012, sky: 0.42, all: 0.17, round: [0xf2ead8, 0x77705f] }, 'The Engine Room': { fog: 0x2e2119, thick: 0.014, sky: 0.5, all: 0.09, round: [0xffe6bf, 0x86694a] }, 'The Shaft': { fog: 0x2b2420, thick: 0.012, sky: 0.5, all: 0.1, round: [0xffeccd, 0x80684e] }, 'The Bridge': { fog: 0x22343c, thick: 0.01, sky: 0.42, all: 0.17, round: [0xf4eddd, 0x767468] },
};
/** The sea ice between the walls is one piece; these heaps on it are drawn as broken plates. */
const RIDGES: { min: V3; max: V3 }[] = [[-9, -5, 1.6, -18, -16], [4, 9, 1.8, -13, -11], [-22, -17, 2.6, -10, -5], [18, 23, 3, -48, -43], [-20, -15, 2.2, -50, -46], [10, 14.5, 3, 3, 8.5], [9, 13.5, 6, 9.5, 15]].map(([x0, x1, y1, z0, z1]) => ({ min: [x0!, 0, z0!], max: [x1!, y1!, z1!] }));

/** Sky, light, water, ice and snow of all levels. */
export class Nature {
  readonly sun = new DirectionalLight(0xfff2e4, 2.7);
  /** Clear splinters and loose blocks. */
  readonly ice: Solid;
  private readonly ground: Solid;
  /** Light from all around. */
  readonly around = new HemisphereLight(0xbcd8ec, 0x64798a, 1);
  private readonly fog = new FogExp2(0xb9cfdd, 0.0085);
  private readonly water: Solid[] = [];
  readonly sky: Sky;
  private readonly dust: Dust;
  private readonly mirrors: Mirrors;
  private readonly live: Live;
  private readonly kinds: Partial<Record<Box['kind'], Material>>;
  private readonly shores = { moving: new Vector4() };
  readonly toSun: Vector3;
  /** Ice that has been pushed up into heaps. */
  private readonly pressed: Material | undefined;
  private readonly drift: Drift;
  private readonly horizon: Horizon | FarFjord;
  private readonly shine: (show: number) => void;
  private readonly haze = new Color(0xa9bac6);
  /** 0 to 1: daylight around her. */
  light = 1;
  /** 0 to 1: how far the sea has frozen over again. */
  freeze = 0;
  /** 0 to 1: how dark the sky is, with northern lights. */
  night = 0;

  constructor(private readonly stage: Stage, renderer: WebGPURenderer, far: Fjord | null) {
    const { noise, scene, first, harbour, models: { photos } } = stage, { level } = stage.game;
    scene.fog = this.fog; scene.fogNode = mist(this.fog); this.night = first || harbour ? 0 : 0.82; this.toSun = lightOfLevel(level.id).clone(); SUNWARD.value = this.toSun;
    cook(renderer); cookCoat(renderer, stage.models.bear.scene); SMALL.length = 0;
    this.sky = new Sky(noise, this.toSun, this.night, renderer, scene); this.dust = new Dust(stage); if (far?.near) this.sky.dome.scale.setScalar(2.2); this.horizon = far ? new FarFjord(scene, far) : new Horizon(scene, noise, first ? 62 : 74);


    this.ice = iceMaterial(noise, { snow: 0, deep: 0x4f98b8, light: 0xcadde5, glow: 0.05, wet: 0.5, own: true, size: 0.4, dust: 0, clear: 1 }, photos);
    this.ground = iceMaterial(noise, first || harbour ? { deep: 0x2f7ba6, light: 0xc3d5df, tide: 1 } : { sea: true, deep: 0x5b8396, light: 0xc2d0d6 }, photos);
    this.ice.name = 'ice'; this.ground.name = first ? 'glacier' : 'sea ice';
    const feet: Spot[] = [], eaves: Spot[] = [], lips: Spot[] = [], laid = (g: ReturnType<typeof surface>) => { for (const q of g) stage.add(new Mesh(q, this.ground)); };
    const inWater = ([x, y, z]: V3) => level.water.some((w) => x > w.min[0] && x < w.max[0] && y < w.max[1] && z > w.min[2] && z < w.max[2]);
    if (first) {
      // Around the shore stands the broken front; what it hides is left out.
      const wall = (p: V3) => (behind(p) ? 'hidden' : `${Math.floor(p[0] / 28)},${Math.floor(p[2] / 28)}`), coast = ([x, , z]: V3) => (z < -11 && z > -18 && x > ALONG[0] && x < ALONG[1] ? 'hidden' : `${Math.floor(x / 28)}`), ground = (g: ReturnType<typeof surface>) => laid(g.filter((q) => q.name !== 'hidden'));
      ground(stretches(stage.models.front)); ground([blocks(SHORE)]); ground(surface(level.mass, {
        part: wall, x: [-40, 60], y: [-6, 17], z: [-30, 84], fine: 0.34, calm: [6.4, 36], feet, eaves, lips, back: (p) => (blocked(p) ? DEEP : 0), groove: (p) => flutes(p) + dives(p), drowned: inWater,
        // The upper walls of the crater break away.
        deep: ([, y, z]) => (z > 36.5 && y > 4 ? 2.6 : 0),
      }));
      // The glacier goes on along the coast.
      ground(surface(build([add(-300, -62, -8, 19, -12, 60), add(-300, -170, -8, 15, -60, -12), add(72, 320, -8, 20, -13, 60), add(200, 320, -8, 16, -70, -13)]), { part: coast, x: [-120, 130], y: [-8, 22], z: [-60, 0], fine: 2.2, deep: () => 5, skyline: 14, drowned: ([, y]) => y < 0 }));
    } else if (!harbour) {
      laid(surface(level.mass, { x: [-31, 31], y: [-8, 14], z: [-60, 86], fine: 0.5, wear: 0.3, lips, skyline: 9, feet, leave: RIDGES, deep: ([x, , z]) => (Math.abs(x) > 29.5 || z > 85.5 || z < -59.5 ? 3 : 0), drowned: ([, y, z]) => y < -0.3 && z > -37 && z < -24 }));
      this.pressed = iceMaterial(noise, { deep: 0x3d7389, light: 0xc9d8df, glow: 0.02, dust: 0.25, clear: 0.9, dry: true }, photos); this.pressed.name = 'pressed ice';
      for (const [n, b] of RIDGES.entries()) { const m = new Mesh(pile(b.max.map((v, a) => v - b.min[a]!) as V3, n * 3.7 + 1), this.pressed); m.position.set(...(b.min.map((v, a) => (v + b.max[a]!) / 2) as V3)); stage.add(m); }
      // Pack ice all the way to the horizon.
      for (const [w, d, x, z] of [[800, 325, 0, -237], [800, 325, 0, 262], [340, 180, -230, 12], [340, 180, 230, 12]] as const) { const p = new Mesh(new PlaneGeometry(w, d), this.ground); p.rotation.x = -Math.PI / 2; p.position.set(x, 0, z); scene.add(p); }
    }

    // Water: the open sea, and the flooded rooms.
    const rect = (x0: number, x1: number, z0: number, z1: number) => new Vector4((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2), pale = photos;
    const floes = level.boxes.filter((b) => b.kind === 'floe' || (!first && b.kind === 'crumble')).map((b) => { const r = rect(b.min[0], b.max[0], b.min[2], b.max[2]); if (b.kind === 'floe') r.w *= -1; return r; }), drift = level.boxes.filter((b) => b.kind === 'floe').findIndex((b) => b.id === 'floe-2'); if (drift >= 0) this.shores.moving = floes[drift]!;
    const shores = [...(first ? [rect(-12, 12, -27, 0), rect(-400, 400, -15, 40)] : harbour ? [rect(-42.25, 18, 10, 26), rect(-7, 17, -33.5, -26.5)] : [rect(-90, 90, -90, -37), rect(-90, 90, -24, 0)]), ...floes]; this.live = new Live(renderer, stage.game, shores);
    const sea = waterMaterial(noise, 1, first ? { shores, mirror: new Vector4(-17, -400, 400, 20) } : harbour ? { shores } : { shores, mirror: new Vector4(-4, -9, 9, 9), mirrorColor: 0x241c1c, calm: 0.35 }); this.water.push(sea); if (!first && !harbour) sea.envMapIntensity = 0.5;
    const plane = new Mesh(first ? new PlaneGeometry(1500, 800) : harbour ? new PlaneGeometry(1700, 1700) : new PlaneGeometry(62, 15), sea); plane.rotation.x = -Math.PI / 2; plane.position.set(0, first || harbour ? 0 : -0.35, first ? -414 : harbour ? 0 : -30.5); plane.receiveShadow = true; scene.add(plane);
    const pools = level.water.slice(1), pool = waterMaterial(noise, 0.7, { color: 0x0b343c, calm: 0.3, murk: [0.42, 0.12, 0.1], shores: pools.length ? [rect(10, 19, -9, 20), rect(26, 40, 8, 20), rect(19, 26, 12, 30), rect(47, 60, -4, 20), rect(40, 47, 14, 22)] : [] }); this.water.push(pool);
    const wet: Mesh[] = []; for (const w of pools) { const p = new Mesh(new PlaneGeometry(w.max[0] - w.min[0], w.max[2] - w.min[2]), pool); p.rotation.x = -Math.PI / 2; p.position.set((w.min[0] + w.max[0]) / 2, w.max[1], (w.min[2] + w.max[2]) / 2); scene.add(p); wet.push(p); }

    named('water', { sea, pool }); this.mirrors = new Mirrors(renderer, scene, [plane, ...wet], SMALL); this.sky.dome.frustumCulled = false; this.sky.dome.userData.outside = true; this.sky.dome.onBeforeRender = (_r, _s, camera) => this.mirrors.seen(camera);

    this.kinds = named('ice', {
      block: iceMaterial(noise, { snow: 0.3, deep: 0x4a87a6, light: 0xc6dbe4, glow: 0.05, wet: 0.35, own: true, size: 0.55, dust: 0.2 }, pale), crumble: iceMaterial(noise, { snow: 0.8, deep: 0x7aa3b4, light: 0xd5e4ea, glow: 0.05, wet: 0.3, own: true, size: 0.6, dust: 0 }, pale),
      cracked: iceMaterial(noise, { snow: 0, deep: 0x6fa9c0, light: 0xe2f0f5, glow: 0.12, own: true, size: 0.4, dust: 0 }, pale), gate: iceMaterial(noise, { snow: 1, clear: 0.9, deep: 0x2f6f8c, light: 0xa5c4d0, glow: 0.05, wet: 0.7, own: true, size: 0.7, dust: 0.3 }, pale),
    });
    const loose = iceMaterial(noise, { snow: 0.8, clear: 0.9, deep: 0x4f98b8, light: 0xcadde5, glow: 0.03, wet: 0.25, own: true, size: 0.35, dust: 0.15 }, pale), hanging = iceMaterial(noise, { snow: 0, deep: 0x8fbccd, light: 0xe0eef3, glow: 0.05, wet: 1, own: true, size: 0.3, dust: 0 }, pale);
    const snow = iceMaterial(noise, { snow: 4, clear: 0, dust: 0 }, pale); this.drift = new Drift(stage); if (!first && !harbour) this.lull(); this.shine = harbour ? shafts(stage, noise, [[-44, 0, -50], [6, 0, -36], [-20, 0, 27], [-46, 0, 20]], 7) : first ? shafts(stage, noise, [[21, 1.5, 3], [24, 1.5, 7], [21.5, 1.5, 10], [43, 1.5, 2], [44.5, 1.5, 8], [42, 1.5, 12]], 7) : shafts(stage, noise, [[-8, -0.35, -30], [4, -0.35, -29], [14, -0.35, -31]], 5);
    named('ice', { loose, hanging, snow }); if (!harbour) drips(stage, lips.filter((l) => first ? l.at[2] > -14 || !behind([l.at[0], l.at[1], -16]) : (Math.abs(l.at[0]) < 29 && Math.abs(l.at[2] - 13) < 72)), hanging); if (!harbour) crumbs(stage, first ? FLOORS : SEAS, snow, first ? 1.5 : 0.8);
    if (first) { falls(stage, FALLS, hanging); decorateGlacier(stage, loose); fringe(stage, eaves, hanging); rubble(stage, feet.filter(({ at: [x, , z] }) => Math.abs(x) > 4.2 || z < 4 || z > 12), loose, 0.1); beams(stage, noise, new Vector3(0, 17, 8), HALL_SUN, [[3.1, 0, 0], [1.6, 1.2, 0.8], [1, -1.6, -1], [0.7, 0.4, 1.9]], 20); }
    else if (harbour) decorateHarbour(stage, loose);
    else { decorateSea(stage, loose, feet, this.pressed!); const near: V3[] = [], random = chance(8); for (let n = 0; n < 2600; n++) { const x = (random() - 0.5) * 58, z = random() < 0.5 ? -37.2 - random() ** 2 * 5 : -23.8 + random() ** 2 * 5; if (rough(x * 1.6, 9, z * 1.6) > 0.56) near.push([x, 0, z]); } flowers(stage, near, snow); }
  }

  /** Draws the boxes of ice: floes, loose slabs, thin walls, blocks and gates. */
  readonly draw: Draw = (b, size) => {
    const { stage } = this, group = new Group();
    if (b.kind === 'floe') { const f = stage.models.floe.clone(); f.scale.set(size[0] / 5.3, 1.45, size[2] / 4.9); f.position.y = size[1] / 2 - 0.31 * 1.45 + 0.1; group.add(f); return group; }
    const m = this.kinds[b.kind];
    if (!m || (!stage.first && (b.kind === 'block' || b.kind === 'gate'))) return undefined;
    group.add(new Mesh(b.kind === 'gate' ? carved(size, 0.06, b.min[0], size[1] * 0.03, Math.min(size[0], size[1]) * 0.29, 0.09) : b.kind === 'crumble' ? plate(size, b.min[0] + b.min[2], 0.2) : wornBox(size, b.kind === 'cracked' ? 0.3 : 0.14, b.min[0], 0.1), m));
    return group;
  };

  /** Snow that blows over the ice falls into the open lead: its layers, seen from above, drew white smears over the dark water there. */
  private lull() { const m = this.drift['sheets'][0]!.material as NodeMaterial, snow = m.fragmentNode as N; m.fragmentNode = Fn(() => { const c = snow.toVar(), out = abs(positionWorld.z.add(30.5)).sub(6.6).toVar(); return vec4(c.rgb, c.a.mul(smoothstep(0, 1.4, out))); })(); }

  /** Chooses the water or the wet floor that mirrors: only one at a time. */
  private mirror(eye: Vector3, zone: string) {
    const { first, harbour } = this.stage, wet = this.stage.scene.background !== null;
    if (wet || LITE.value) return this.mirrors.draw(undefined, false);
    if (harbour) return eye.y < 16 ? this.mirrors.draw(0, false) : this.mirrors.draw(undefined, false);
    if (!first) return eye.z < 5 && eye.z > -75 && zone === 'The Frozen Sea' ? this.mirrors.draw(eye.z < -22 && eye.z > -52 ? -0.35 : 0, eye.z < -22) : this.mirrors.draw(undefined, false);
    if (zone === 'The Broken Shore') this.mirrors.draw(0, true); else if (zone === 'The Drowned Passage' && eye.y < 8) this.mirrors.draw(1.5, true); else if (zone === 'The Frozen Hall' || zone === 'Hall of Weights') this.mirrors.draw(2, false); else this.mirrors.draw(undefined, false);
  }
  /** Below the surface there is no sky, only dark water. */
  sink(wet: boolean) { this.sky.dome.visible = !wet; this.stage.scene.background = wet ? new Color(0x0c4a58) : null; }

  update(f: Frame) {
    const { stage } = this, { game } = stage, zone = game.level.zones.find((z) => z.name === game.zone) ?? game.level.zones[0]!, mood = MOOD[zone.name]!, k = 1 - Math.exp(-f.seconds * 1.6);
    this.light = damp(this.light, zone.sky, 1.6, f.seconds);
    this.fog.color.lerp(new Color(mood.fog), k); this.fog.density = lerp(this.fog.density, mood.thick, k);
    const night = Math.max(this.night, clamp(this.freeze * 1.2, 0, 1)), day = 1 - night * 0.45;
    this.around.color.lerp(new Color(mood.round?.[0] ?? 0xbcd8ec), k); this.around.groundColor.lerp(new Color(mood.round?.[1] ?? 0x64798a), k);
    this.around.intensity = lerp(this.around.intensity, mood.sky * day, k); stage.scene.environmentIntensity = lerp(stage.scene.environmentIntensity, mood.all * (stage.first || stage.harbour ? day : 1 + (0.82 - this.night) * 1.2), k); this.sun.intensity = 2.7 * (1 - night * 0.58);
    this.sun.color.set(0xfff2e4).lerp(new Color(0xa8cbe6), night);
    if (night > 0) this.fog.color.lerp(new Color(0x14232f), Math.min(1, night * k * 3 * this.light));
    const wetEye = stage.scene.background !== null;
    // The haze at the horizon is that of the open air, also seen from a cave.
    this.haze.lerp(new Color(MOOD[game.level.zones.at(stage.first ? 0 : -1)!.name]!.fog).lerp(new Color(0x14232f), night * 0.85), k);
    this.sky.update(f.time, night, f.eye, this.haze); this.horizon.update(f.eye, this.toSun, this.haze, night, wetEye); this.dust.update(f.time, f.eye, wetEye ? 1 : clamp((0.6 - this.light) * 1.5, 0, 0.5)); this.shine(wetEye ? 1 : 0);
    const open = zone.name === 'The Frozen Sea' ? 0.3 : zone.name === 'Pump Station Nine' ? 0.16 : 0; this.drift.update(f.time, f.eye, stage.first ? 2 : 0, open, new Color(0xc9e0f0).lerp(new Color(0x9cc4e6), night).multiplyScalar(1 - night * 0.6));
    // The light turns while she is in the passage between the shore and the hall.
    if (stage.first) this.toSun.lerp(zone.name === 'Pump Station Nine' ? CRATER_SUN : zone.sky < 0.5 ? HALL_SUN : SUN, k).normalize();
    TIDE.value = f.time; this.live.update(f.seconds, f.time, f.eye, f.focus);
    this.mirror(f.eye, zone.name);
    for (const w of this.water) w.own.day = (1 - night * 0.8) * (w === this.water[0] ? 1 : 0.35);
    this.water[0]!.own.freeze = this.freeze;
    const moving = game.level.boxes.find((b) => b.id === 'floe-2'); if (moving) { this.shores.moving.x = (moving.min[0] + moving.max[0]) / 2; this.shores.moving.y = (moving.min[2] + moving.max[2]) / 2; }
  }
}

/** The four pillars of the hall are fluted, as if water had run down them for a thousand years. */
const flutes = ([x, y, z]: V3) => { const c = [[-9.75, 0.25], [-9.75, 15.75], [9.75, 1.75], [9.75, 18.25]].find(([a, b]) => Math.abs(x - a!) < 1.3 && Math.abs(z - b!) < 1.3); return c && y > 2.1 ? 0.12 + 0.24 * Math.abs(Math.sin(((x - c[0]!) + (z - c[1]!)) * 3.3 + Math.sin(y * 0.5) * 0.3)) * Math.min(1, (y - 2) * 0.8) : 0; };

/** Where loose snow lies: x and z from and to, height, whether it is a cave. */
const FLOORS: Floor[] = [[-12, 12, -27, -20, 1, false], [-10, -2, -20, -16, 3.6, false], [0, 10, -20, -16, 6.2, false], [4, 9, -16, -2.5, 6.2, true], [-14, 14, -6, 22, 2, true], [-6, 6, 18, 22, 8, true], [-36, -14, -2, 10, 2, true], [-32, -16, 10, 18, 2, true], [-36, -32, 10, 18, 7, true], [14, 19, -2, 14, 2, true], [47, 58, 2, 14, 2, true], [40, 58, 14, 20, 2, true], [-2.5, 2.5, 22, 36, 2, true], [-22, 22, 36, 75, 2, false], [-9, 9, 75, 82, 5, false]];
const SEAS: Floor[] = [[-30, 30, -60, -37, 0, false], [-30, 30, -24, 0, 0, false], [-30, -9.2, 0, 86, 0, false], [9.2, 30, 0, 86, 0, false], [-9, 9, 76.5, 86, 0, false]];
/** Frozen waterfalls in hall, side halls and passages. */
const FALLS = [[-13.98, 8.5, 1.8, 2, 2.4, Math.PI / 2], [-13.98, 11, 12.5, 2, 3, Math.PI / 2], [13.98, 9.5, 14, 2, 2.8, -Math.PI / 2], [13.98, 7, -1.5, 2, 2, -Math.PI / 2], [-9.5, 9, 21.98, 2, 3, Math.PI], [9, 10.5, 21.98, 2, 3.2, Math.PI], [-6, 10, -5.98, 2, 2.6, 0], [-35.98, 8, 3.5, 2, 3, Math.PI / 2], [-20, 7.5, 17.98, 2, 2.6, Math.PI], [-24, 9, -1.98, 2, 3, 0], [-31.98, 6.9, 13.5, 2, 2.4, Math.PI / 2], [57.98, 9, 11, 2, 3, -Math.PI / 2], [52, 10, 19.98, 2, 3.4, Math.PI], [17.4, 7.5, 13.98, 2, 1.8, Math.PI], [-2.48, 5.5, 28, 2, 1.8, Math.PI / 2], [2.48, 5.8, 32.5, 2, 1.8, -Math.PI / 2]] as const;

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
    [4.75, 6.2, -7.4, 0], [-12.9, 2, -4.7, 0], [12.9, 2, 20.7, 0], [-13, 2, 11, 0], [-34.8, 2, -0.9, 0], [-17.1, 2, 16.9, 0], [-35.1, 7, 11, 0], [-26.3, 2, 22.3, 0],
    [16.9, 2, 13.1, 1], [25, -6, 1.2, 1], [36.5, -6, 7.4, 1], [46, -6, 12.5, 1], [57.1, 2, 8, 1], [48.6, 2, 13.7, 1], [57, 4.8, -3, 1], [28, 10, 12.6, 0], [1.9, 2, 31, 0],
  ] as const;
  const clear = iceMaterial(noise, { snow: 0.25, deep: 0x4f9dbb, light: 0xe2f1f6, glow: 0.13, wet: 0.9, own: true, size: 0.42, dust: 0, clear: 1 }, stage.models.photos);
  for (const kind of [0, 1, 2]) many(stage, shards(kind + 2), clear, at.filter((_, n) => n % 3 === kind).map(([x, y, z]) => ({ at: new Vector3(x, y - 0.02, z), turn: new Quaternion().setFromAxisAngle(UP, x * 1.7 + z), size: new Vector3(1.1, 1.1, 1.1) })), true);
  for (const [x, y, z, c] of at) stage.lamp(new Vector3(x, y + 2.5, z), c ? 0x8fd0d6 : 0x98cce8, 6.5, () => 1);
  // The old bear of ice above the north gate.
  const statue = copyOf(stage.models.bear.scene), old = iceMaterial(noise, { snow: 0.75, deep: 0x4f8dab, light: 0xc9dee7, glow: 0.06, wet: 0.2, size: 0.5 }, stage.models.photos);
  statue.traverse((o) => { if (o instanceof SkinnedMesh) { o.frustumCulled = false; if ((o.material as Material).name !== 'bear-coat') o.visible = false; else { o.material = old; o.castShadow = o.receiveShadow = true; } } });
  statue.scale.setScalar(6.2); statue.position.set(0, 7.96, 20.3); statue.rotation.y = Math.PI; stage.scene.add(statue);
  stage.lamp(new Vector3(0, 9.5, 14.5), 0xc4e4f4, 24, () => 1);
}

/** Loose ice outside the harbour. The way over the floes stays clear, and so do the quays and the boats. */
function decorateHarbour(stage: Stage, loose: Material) {
  const random = chance(41), plates: Parameters<typeof many>[3][] = [[], []], bits: Parameters<typeof many>[3] = [], floes = stage.game.level.boxes.filter((b) => b.kind === 'floe');
  const clear = (x: number, z: number, r: number) => floes.every((b) => x < b.min[0] - r || x > b.max[0] + r || z < b.min[2] - r || z > b.max[2] + r);
  bergs(stage, [[-88, -96, 1.5, 0.4], [-118, -42, 1.9, 2.4], [-70, -150, 2.2, 1.2]]);
  for (let n = 0; n < 230; n++) { const s = 0.5 + random() ** 2 * 5, x = -125 + random() * 118, z = -165 + random() * 114; if (clear(x, z, s / 2 + 3.5)) plates[n % 2]!.push({ at: new Vector3(x, -0.07, z), turn: new Quaternion().setFromAxisAngle(UP, random() * 6.3), size: new Vector3(s, 0.7 + s * 0.22, s) }); }
  plates.forEach((p, n) => many(stage, floe(13 + n * 4, n + 1), loose, p, false));
  for (let n = 0; n < 420; n++) { const s = 0.08 + random() ** 3 * 0.4, x = -70 + random() * 66, z = -95 + random() * 52; if (clear(x, z, 0.3)) bits.push({ at: new Vector3(x, 0.02, z), turn: new Quaternion().setFromAxisAngle(UP, random() * 6.3), size: new Vector3(s, s * 0.45, s * (0.6 + random() * 0.4)) }); }
  pieces(stage, loose, bits, false);
}

function decorateSea(stage: Stage, loose: Material, feet: Spot[], ice: Material) {
  heaps(stage, ice);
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

/** Along the shore the pack has pushed broken plates up against the land. They fill the hollow that the wall leaves, so nothing is in her way. */
function heaps(stage: Stage, ice: Material) {
  const random = chance(57), shapes = Array.from({ length: 7 }, (_, n) => { const size: V3 = [2.6 + random() * 1.4, 1 + random() * 2.4, 4 + random() * 4]; return { g: pile(size, n * 5.3 + 2), size }; }), all: Parameters<typeof many>[3][] = shapes.map(() => []);
  const put = (x: number, z: number, along: number, k: number, tall: number) => { const { size } = shapes[k]!; all[k]!.push({ at: new Vector3(x, size[1] * tall / 2 - 0.15, z), turn: new Quaternion().setFromAxisAngle(UP, along + (random() - 0.5) * 0.3 + (random() < 0.5 ? Math.PI : 0)).multiply(new Quaternion().set((random() - 0.5) * 0.22, 0, (random() - 0.5) * 0.3, 1).normalize()), size: new Vector3(1, tall, 1) }); };
  for (const side of [-1, 1]) for (let z = -57; z < 84; z += 3 + random() * 5) { if (z > -39 && z < -22) continue; const k = Math.floor(random() * 7), { size } = shapes[k]!; put(side * (30.5 + size[0] / 2), z, 0, k, 0.6 + random() * 0.8); if (random() < 0.5) put(side * (32.5 + size[0] / 2), z + 2, 0, (k + 3) % 7, 1.1 + random() * 0.9); }
  for (const far of [-60, 86]) for (let x = -27; x < 28; x += 4 + random() * 4) { const k = Math.floor(random() * 7), { size } = shapes[k]!; put(x, far + Math.sign(far) * (size[0] / 2 + 0.5), Math.PI / 2, k, 0.6 + random() * 0.7); }
  shapes.forEach(({ g }, k) => { spread(stage, g, ice, all[k]!, true, 40, true); });
}
