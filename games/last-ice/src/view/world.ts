import { DirectionalLight, Group, MathUtils, PointLight, Scene, Vector3, type BufferGeometry, type MeshStandardMaterial, type Object3D, type WebGLRenderer } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Game } from '../sim/game';
import type { Box, V3 } from '../sim/solid';
import type { Models } from './assets';
import { Clips, dress } from './bear';
import type { Effects } from './effects';
import { machines } from './machines';
import { noiseTexture } from './materials';
import { Nature } from './nature';
import { drawInside, shipInside, type Room } from './ship-inside';
import { shipOutside } from './ship-outside';
import { Stage, type Draw, type Frame } from './stage';
import { drawStation, station } from './station';
import { surface } from './terrain';
import { things } from './things';

const { clamp, damp } = MathUtils;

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
  private readonly lights: PointLight[] = [];
  private readonly cub: { root: Object3D; clips: Clips };

  constructor(private readonly game: Game, models: Models, renderer: WebGLRenderer) {
    const { scene } = this, { level } = game, stage = this.stage = new Stage(scene, game, models, noiseTexture()), { first } = stage;
    for (let n = 0; n < 5; n++) { const l = new PointLight(0xffffff, 0, 17, 1.6); this.lights.push(l); scene.add(l); }
    const nature = this.nature = new Nature(stage, renderer);
    if (level.hull) {
      const { outside, ...walls } = surface(level.hull, { x: [0, 0], y: [0, 0], z: [0, 0], plain: true, part: (p) => room(p) ?? 'outside' }).reduce((all, g) => ({ ...all, [g.name]: g }), {} as Record<Room | 'outside', BufferGeometry>);
      shipOutside(stage, outside); shipInside(stage, walls);
    } else station(stage);
    const draws: Draw[] = [nature.draw, drawInside(stage), drawStation(stage)];
    for (const b of level.boxes) {
      if (b.kind === 'ice' || b.kind === 'hull') continue;
      const size = b.max.map((v, a) => v - b.min[a]!) as V3;
      let mesh: Object3D | undefined; for (const d of draws) if ((mesh = d(b, size))) break;
      mesh = stage.add(mesh ?? new Group());
      const base = new Vector3(...(b.min.map((v, a) => (v + b.max[a]!) / 2) as V3)); mesh.position.copy(base);
      this.drawn.push({ box: b, mesh, base });
    }
    things(stage, nature.ice); machines(stage, nature.ice);

    // Her cub waits on the last floe.
    const cub = clone(models.bear.scene); dress(cub); cub.scale.setScalar(0.95); cub.position.set(...(level.cub?.at ?? [-3, 0.55, -61.2] as V3)); cub.rotation.y = first ? 0.5 : Math.PI;
    scene.add(cub); this.cub = { root: cub, clips: new Clips(cub, models.bear.animations) };
  }

  /** Ice, for splinters. */
  get ice(): MeshStandardMaterial { return this.nature.ice; }
  get sun(): DirectionalLight { return this.nature.sun; }
  /** 0 to 1: daylight around her; how far the sea has frozen over; how dark the sky is. */
  get light() { return this.nature.light; }
  get freeze() { return this.nature.freeze; } set freeze(v: number) { this.nature.freeze = v; }
  get night() { return this.nature.night; } set night(v: number) { this.nature.night = v; }
  sink(wet: boolean) { this.nature.sink(wet); }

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
    const { game, stage } = this, frame: Frame = { seconds, time, eye, focus, effects };
    this.nature.update(frame);
    this.drawCub(time, seconds);
    stage.bulbs.emissiveIntensity = damp(stage.bulbs.emissiveIntensity, game.powerOff ? 0.02 : 5, 4, seconds);
    stage.hot.emissiveIntensity = damp(stage.hot.emissiveIntensity, game.powerOff ? 0.02 : 3, 1.2, seconds);

    // The nearest lamps get the real lights.
    const her = new Vector3(...focus);
    const near = stage.lamps.map((l) => ({ l, d: l.at.distanceTo(eye) * 0.35 + l.at.distanceTo(her) * 0.65, on: l.on() })).filter((n) => n.on > 0 && n.d < 26).sort((a, b) => a.d - b.d);
    this.lights.forEach((light, n) => { const x = near[n]; if (!x) { light.intensity = 0; return; } const edge = near[this.lights.length]?.d ?? 26; light.position.copy(x.l.at); light.color.copy(x.l.color); light.intensity = x.l.power * x.on * clamp((edge - x.d) / 2.5, 0, 1); });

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
