import { Gait } from '../../../../arctic-engine/creatures/gait.ts';
import type { Mover } from '../../../../arctic-engine/creatures/mover.ts';
import { NOISE, slopeOf } from '../../../../arctic-engine/tsl/noise.ts';
import { CanvasTexture, Color, Group, InstancedMesh, MathUtils, Scene, Vector3, type BufferGeometry, type Camera, type DirectionalLight, type Material, type Mesh, type Object3D } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { Game } from '../sim/game';
import type { Box, V3 } from '../sim/solid';
import type { Models } from './assets';
import { dress, enliven } from './bear';
import { CAVE, copyOf, hasLocks, Locks } from './bear-locks';
import type { Effects } from './effects';
import { CULL } from './light-cull';
import { Sight } from './light-sight';
import { LAMPS, SHARE, Shadows, type Bulb } from './light-shade';
import { simplifier } from './light-simpler';
import { Joints } from './light-joint';
import type { Ready } from './light-ready';
import type { Haze } from './light-pipeline';
import { AIR } from './light-smoke';
import { machines } from './machines';
import { Nature } from './nature';
import type { Landscape } from '../../../../arctic-engine/land/landscape';
import { drawHarbour, harbour, stands } from './harbour';
import type { Fjord } from './nature-fjord';
import { drawInside, SHIP_PLAN, shipInside, type Room } from './ship-inside';
import { shipOutside } from './ship-outside';
import { solidify, type Solid } from './solid';
import { Stage, type Draw, type Frame, type Lamp } from './stage';
import { drawStation, station } from './station';
import { surface } from './terrain';
import { things } from './things';

const { clamp, damp } = MathUtils;
/** The cub never swims, so there is no water for it to shake off. */
const STANDS = { mode: 'ice', charge: -1 } as const;
/** The slopes of the shared noise, with which ice, snow, sky and steel have always been drawn here as if they were the noise itself. */
const SLOPES = slopeOf(NOISE);

/** Which room a face of the ship's steel looks into; undefined is outside. Takes a point just in front of the face. */
function room([x, y, z]: V3): Room | undefined {
  if (Math.abs(x) < 8 && z > 14 && z < 40 && y > 1 && y < 8 || Math.abs(x) < 1.5 && z >= 40 && z <= 44 && y > 1 && y < 4.4) return 'hold';
  if (Math.abs(x) < 8 && z > 44 && z < 68 && y > 1 && y < 8) return 'engine';
  if (Math.abs(x) < 6.5 && z > 60.5 && z < 68 && y >= 8 && y < 16.4 || x > -2 && x < 6 && z >= 64 && z < 68 && y >= 16.4 && y < 20.4) return 'shaft';
  if (Math.abs(x) < 6 && z > 49 && z < 64 && y > 17 && y < 20.4) return 'bridge';
  return undefined;
}

/** Puts the scene together and draws the state of the game. The parts are in nature, station, ship-outside, ship-inside, things and machines. */
export class World {
  readonly scene = new Scene();
  readonly stage: Stage;
  readonly nature: Nature;
  private readonly drawn: { box: Box; mesh: Object3D; base: Vector3 }[] = [];
  private readonly lights: Bulb[] = Array.from({ length: LAMPS }, () => ({ position: new Vector3(), color: new Color(0xffffff), intensity: 0, shade: 0 }));
  /** The lamps that throw shadows, and how strong these are: they fade before the light goes to another lamp. */
  private readonly throwing: { lamp: Lamp | undefined; shade: number }[] = [{ lamp: undefined, shade: 0 }, { lamp: undefined, shade: 0 }];
  private readonly shadows: Shadows;
  /** What the air around her is like, for beams of light. */
  readonly haze: Haze = { dust: 0.004, sun: new Vector3(), most: 1.6 };
  private readonly joints: Joints;
  private readonly cub: { root: Object3D; mover: Mover; gait: Gait };
  /** The hair of the cub, for when she comes near. */ readonly locks: Locks | null;

  /** The real harbour. */ private readonly near: Landscape | undefined;

  constructor(private readonly game: Game, models: Models, renderer: WebGPURenderer, far: Fjord | null = null) {
    this.near = far?.near;
    const { scene } = this, { level } = game, stage = this.stage = new Stage(scene, game, models, SLOPES), { first } = stage;
    const nature = this.nature = new Nature(stage, renderer, far);
    this.shadows = new Shadows(renderer, scene); CULL.sight = level.hull && new Sight(SHIP_PLAN);
    if (level.hull) {
      const { outside, ...walls } = surface(level.hull, { x: [0, 0], y: [0, 0], z: [0, 0], plain: true, part: (p) => room(p) ?? 'outside' }).reduce((all, g) => ({ ...all, [g.name]: g }), {} as Record<Room | 'outside', BufferGeometry>);
      shipOutside(stage, outside); shipInside(stage, walls);
    } else if (stage.harbour) harbour(stage, far?.near); else station(stage);
    const draws: Draw[] = [drawHarbour(stage), nature.draw, drawInside(stage), drawStation(stage)];
    for (const b of level.boxes) {
      if (b.kind === 'ice' || b.kind === 'hull' || stands(b)) continue;
      const size = b.max.map((v, a) => v - b.min[a]!) as V3;
      let mesh: Object3D | undefined; for (const d of draws) if ((mesh = d(b, size))) break;
      mesh = stage.add(mesh ?? new Group());
      const base = new Vector3(...(b.min.map((v, a) => (v + b.max[a]!) / 2) as V3)); mesh.position.copy(base);
      this.drawn.push({ box: b, mesh, base });
    }
    things(stage, nature.ice); machines(stage, nature.ice);

    // Her cub waits on the last floe.
    const cub = copyOf(models.bear.scene); dress(cub); cub.scale.setScalar(0.95); cub.position.set(...(level.cub?.at ?? [-3, 0.55, -61.2] as V3)); cub.rotation.y = first ? 0.5 : stage.harbour ? Math.PI / 2 : Math.PI;
    scene.add(cub); solidify(scene); const mover = enliven(cub, models.bear.animations, 0.95); this.cub = { root: cub, mover, gait: new Gait(cub, mover.clips, 0.95) };
    this.locks = hasLocks(renderer) ? new Locks(cub, 1, false, 14) : null;
    this.joints = new Joints(renderer, scene); this.shadows.joints = this.joints.solid;
  }

  /** Ice, for splinters. */
  get ice(): Solid { return this.nature.ice; }
  get sun(): DirectionalLight { return this.nature.sun; }
  /** 0 to 1: daylight around her; how far the sea has frozen over; how dark the sky is. */
  get light() { return this.nature.light; }
  get freeze() { return this.nature.freeze; } set freeze(v: number) { this.nature.freeze = v; }
  get night() { return this.nature.night; } set night(v: number) { this.nature.night = v; }
  sink(wet: boolean) { this.nature.sink(wet); }

  /** Gives back what this level had on the graphics card. A material that another level uses too is simply made ready again there. */
  dispose() {
    this.locks?.dispose(); this.joints.dispose(); const materials = new Set<Material>(); this.scene.traverse((o) => { const { geometry, material } = o as Partial<Mesh>; geometry?.dispose(); if (material) for (const m of [material].flat()) materials.add(m); if (o instanceof InstancedMesh) o.dispose(); });
    // Drawn pictures such as signs belong to a level; photographs stay.
    for (const m of materials) { for (const t of Object.values(m)) if (t instanceof CanvasTexture) t.dispose(); m.dispose(); } for (const f of this.stage.gone) f(); this.scene.environment?.dispose(); this.shadows.dispose();
  }
  /** Has everything ready that the graphics card needs for this level. `draw` draws one picture. */
  async prepare(ready: Ready, draw: () => void, tell: (part: number) => void) {
    const { stage } = this; await simplifier; await Promise.race([this.nature.sky.ready, new Promise((go) => setTimeout(go, 8000))]);
    stage.whole = CULL.off = true; try { await ready.prepare(this.scene, draw, tell); await this.joints.ready; } finally { stage.whole = CULL.off = false; for (const f of stage.prepared) f(); }
  }
  /** Draws the shadows. Comes before anything else of a picture is drawn, but after `update`. */
  shade(camera: Camera) { camera.updateMatrixWorld(); this.near?.look?.(camera); this.scene.updateMatrixWorld(); if (this.joints.update()) this.shadows.look(); const { sun, around } = this.nature; this.shadows.draw({ toSun: this.nature.toSun, color: sun.color, intensity: sun.intensity }, around, this.lights, this.stage.whole, CULL.sight?.gloom(camera)); }
  /** Everything that lights the air, and with it steam, snow and beams. */
  private air(frame: Frame) {
    const { nature, stage } = this, { sun } = nature, hemi = nature.around, dark = Math.max(this.night, this.freeze), sky = stage.scene.environmentIntensity, k = 1 / Math.PI, all = AIR.allTone.value, zone = this.game.level.zones.find((z) => z.name === this.game.zone);
    this.haze.sun.set(sun.color.r, sun.color.g, sun.color.b).multiplyScalar(sun.intensity * k); AIR.sunTone.value.copy(this.haze.sun).multiplyScalar(1.25);
    all.set(hemi.color.r * 0.7 + hemi.groundColor.r * 0.3, hemi.color.g * 0.7 + hemi.groundColor.g * 0.3, hemi.color.b * 0.7 + hemi.groundColor.b * 0.3).multiplyScalar(hemi.intensity * k).add(new Vector3(0.8, 0.88, 0.98).multiplyScalar(sky * (1 - dark * 0.88)));
    CAVE.value = damp(CAVE.value, stage.first && (zone?.sky ?? 1) < 0.5 ? 1 : 0, 1.5, frame.seconds); all.multiply(new Vector3(1, 1, 1).lerp(new Vector3(0.84, 0.97, 1.04), CAVE.value));
    this.haze.dust = damp(this.haze.dust, (zone?.sky ?? 1) < 0.5 ? 0.042 : 0.0038, 1.5, frame.seconds);
    // A night under the open sky must stay a night.
    this.haze.most = damp(this.haze.most, (zone?.sky ?? 1) > 0.5 ? 1.6 - dark * 0.62 : stage.first ? 1.28 : 1.6, 1.2, frame.seconds);
    this.lights.forEach((l, n) => { AIR.lampTone.array[n].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity * 0.5); });
  }
  /** The nearest lamps get the real lights; the two that matter most to her throw shadows. */
  private shine(eye: Vector3, focus: V3, seconds: number) {
    const her = new Vector3(focus[0], focus[1] + 0.8, focus[2]), most = SHARE.lite.value ? 5 : LAMPS;
    const all = this.stage.lamps.map((l) => ({ l, d: l.at.distanceTo(eye) * 0.35 + l.at.distanceTo(her) * 0.65, on: l.on() })).filter((n) => n.on > 0 && n.d < 26).sort((a, b) => a.d - b.d), near = all.slice(0, most), edge = all[most]?.d ?? 26;
    const best = SHARE.lite.value ? [] : near.map((n) => ({ l: n.l, s: (n.l.power * n.on * (this.throwing.some((t) => t.lamp === n.l) ? 1.25 : 1)) / (n.l.at.distanceToSquared(her) + 2) })).sort((a, b) => b.s - a.s).slice(0, 2).map((b) => b.l);
    for (const t of this.throwing) {
      const stays = t.lamp && best.includes(t.lamp); t.shade = clamp(t.shade + (stays ? 2.5 : -4) * seconds, 0, 1);
      if (!stays && (t.shade === 0 || !near.some((n) => n.l === t.lamp))) { t.lamp = best.find((l) => !this.throwing.some((o) => o.lamp === l)); t.shade = 0; }
    }
    const rest = near.filter((n) => !this.throwing.some((t) => t.lamp === n.l));
    this.lights.forEach((light, n) => {
      const t = this.throwing[n], x = t ? near.find((q) => q.l === t.lamp) : rest[n - 2];
      if (t) { light.shade = x ? t.shade : 0; }
      if (!x) { light.intensity = 0; return; }
      light.position.copy(x.l.at); light.color.copy(x.l.color); light.intensity = x.l.power * x.on * clamp((edge - x.d) / 2.5, 0, 1);
    });
  }

  /** Free, the cub follows in her footsteps; before that it waits. */
  private drawCub(time: number, seconds: number) {
    const { root, mover, gait } = this.cub, { clips } = mover, step = this.game.trail[0];
    clips.at('idle', time + 4, true);
    if (!this.game.cub || !step) { mover.pose({ idle: 1 }, 1); mover.settle(STANDS, 0, seconds, null); return; }
    const before = root.position.clone(), far = Math.hypot(step.at[0] - before.x, step.at[1] - before.y, step.at[2] - before.z) > 6, now = this.game.pos;
    // It stops beside her instead of inside her.
    if (far || Math.hypot(now[0] - step.at[0], now[2] - step.at[2]) > 1.5 || Math.abs(now[1] - step.at[1]) > 1) { const k = far ? 1 : 1 - Math.exp(-seconds * 14); root.position.lerp(new Vector3(...step.at), k); root.rotation.y = step.yaw; }
    const speed = seconds > 0 && !far ? Math.hypot(root.position.x - before.x, root.position.z - before.z) / seconds : 0;
    if (step.mode === 'air' && speed > 0.5) { clips.at('airborne', 0.3); mover.pose({ airborne: 1 }, seconds); }
    else mover.pose(gait.go(speed, seconds), seconds);
    mover.settle(STANDS, speed, seconds, null);
  }
  /** Where the cub is drawn, for the ending. */
  placeCub(at: V3, yaw: number) { this.cub.root.position.set(...at); this.cub.root.rotation.y = yaw; this.game.trail.length = 0; }

  /** Draws the state of the game at this moment. */
  update(seconds: number, time: number, eye: Vector3, focus: V3, effects: Effects) {
    const { game, stage } = this, frame: Frame = { seconds, time, eye, focus, effects };
    this.nature.update(frame);
    this.drawCub(time, seconds);
    stage.bulbs.emissiveIntensity = damp(stage.bulbs.emissiveIntensity, game.powerOff ? 0.02 : 5, 4, seconds);
    stage.hot.emissiveIntensity = damp(stage.hot.emissiveIntensity, game.powerOff ? 0.02 : 3, 1.2, seconds);

    this.shine(eye, focus, seconds); this.air(frame);
    this.shadows.focus.set(...focus); this.shadows.ahead.set(focus[0] - eye.x, 0, focus[2] - eye.z).normalize();
    // Shut grates still breathe, and hiss just before they blow.
    game.level.vents.forEach((v, n) => {
      if (game.powerOff || (v.off && game.levers.has(v.off)) || game.ventOpen(n) || Math.hypot(eye.x - v.at[0], eye.z - v.at[2]) > 32) return;
      const soon = v.period - ((game.time + v.phase) % v.period); effects.wisp(v.at, v.size[0], soon < 0.55 ? 5 : 0.7);
    });

    for (const { box, mesh, base } of this.drawn) {
      if (box.kind === 'gate') { const open = game.gates.get(box.id!) ?? 0; mesh.position.y = base.y - (box.max[1] - box.min[1] + 0.05) * open; mesh.visible = open < 1; if (open > 0 && open < 1) { mesh.position.x = base.x + Math.sin(time * 70) * 0.02; effects.puff([base.x + (Math.random() - 0.5) * 4, box.min[1], base.z - 0.6], 1, 1); } continue; }
      mesh.visible = box.on;
      if (box.kind === 'block' || box.delta) { mesh.position.x = (box.min[0] + box.max[0]) / 2; mesh.position.y = (box.min[1] + box.max[1]) / 2; mesh.position.z = (box.min[2] + box.max[2]) / 2; }
      if (box.kind === 'floe') { mesh.position.y = base.y - 0.03 + (1 - this.freeze) * Math.sin(time * 0.9 + base.z) * 0.035; mesh.rotation.z = (1 - this.freeze) * Math.sin(time * 0.7 + base.x) * 0.006; }
      if (box.kind === 'crumble') { const c = game.crumbles.find((q) => q.box === box)!; mesh.position.x = base.x + (c.time >= 0 && c.time < 1.1 ? Math.sin(time * 60) * 0.035 : 0); }
    }
    for (const tick of stage.ticks) tick(frame);
  }
}
