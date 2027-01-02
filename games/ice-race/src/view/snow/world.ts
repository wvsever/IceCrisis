/** A course over snow: the light, the ground, what stands on it, and what the scooters do to the snow. */
import { DirectionalLight, InstancedMesh, MathUtils, Mesh, Scene, SphereGeometry, Vector3, type BufferGeometry, type Object3D, type PerspectiveCamera } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { cameraProjectionMatrix, modelViewMatrix, positionLocal, vec4 } from 'three/tsl';
import type { Pose } from '../../net/pilot.ts';
import type { Fall } from '../../sim/calving.ts';
import { boostPower, speedOf, type Boat } from '../../sim/race.ts';
import type { SnowCourse } from '../../sim/snow-course.ts';
import type { Moments } from '../boat.ts';
import { breathe } from '../../../../../arctic-engine/gpu/breathe.ts';
import { drift } from '../../../../../arctic-engine/tsl/cloud-shadows.ts';
import { finished, hazed, shownOf, SUN } from '../../../../../arctic-engine/picture/film.ts';
import { DAY, NOW, useLight } from '../../../../../arctic-engine/sky/light.ts';
import type { Models } from '../models.ts';
import { drawScene, pictureOf } from '../../../../../arctic-engine/picture/picture.ts';
import { SLOPES } from '../slopes.ts';
import { place } from '../../../../../arctic-engine/gpu/order.ts';
import { QUIET, type Landscape } from '../setting.ts';
import { skyMaterial } from '../../../../../arctic-engine/sky/sky.ts';
import { shadeEverything, show, Still, SunShadow } from '../../../../../arctic-engine/light/still.ts';
import { skyLight } from '../world.ts';
import { SnowGround } from '../../../../../arctic-engine/land/snow-ground.ts';
import { snowfieldOf } from '../../../../../arctic-engine/land/snow-wind.ts';
import { landOf } from './course-land.ts';
import { HungFish } from './hung.ts';
import { Powder } from '../../../../../arctic-engine/effects/powder.ts';
import { scenery } from './scenery.ts';
import { mountains } from '../../../../../arctic-engine/land/mountain.ts';
import { farLand, IS_WIDE, SKY } from '../far-land.ts';
import { ScooterView } from './scooter.ts';

const { clamp, damp } = MathUtils;
/** Half the width of the land around the player that has the finest shadows. */
const NEAR = 26;

export class SnowWorld {
  readonly scene = new Scene();
  readonly noise = SLOPES;
  /** Snow shows no mirror image. */
  readonly mirror = null;
  private readonly course: SnowCourse;
  private readonly sun = new DirectionalLight(0xffe3c0, 4.3);
  private ground!: SnowGround; private powder!: Powder; private landscape!: Landscape; still!: Still;
  private sky!: ReturnType<typeof skyMaterial>; private dome!: Mesh;
  /** What the landscape of a development build is made of. */ land: Readonly<Record<string, unknown>> | null = null;
  private soar = 0; private tilt = 0;

  private constructor(course: SnowCourse) { this.course = course; }
  static async open(renderer: WebGPURenderer, course: SnowCourse) { const w = new SnowWorld(course); await w.build(renderer); return w; }
  private async build(renderer: WebGPURenderer) {
    const { scene, course, sun } = this;
    scene.fogNode = finished(); useLight(DAY); shadeEverything(renderer);
    this.sky = skyMaterial(renderer, { shown: shownOf }); this.dome = new Mesh(new SphereGeometry(700, 48, 24), this.sky.material); place(this.sky.material, 'sky'); scene.add(this.dome);
    // The sky is drawn last, behind everything: then it is only worked out where it shows.
    const spot = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(positionLocal, 1)).toVar(); this.sky.material.vertexNode = vec4(spot.xy, spot.w, spot.w); this.dome.renderOrder = 9; this.dome.frustumCulled = false;
    scene.environment = skyLight(renderer, this.dome.geometry as BufferGeometry); scene.environmentIntensity = 1.15; await breathe();
    if (IS_WIDE) this.dome.scale.setScalar(SKY); const over = await farLand(renderer, DAY, scene); this.land = over?.receipt ?? null;
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.05;
    Object.assign(sun.shadow.camera, { left: -NEAR, right: NEAR, top: NEAR, bottom: -NEAR, near: 1, far: 190 }); scene.add(sun, sun.target);
    const land = landOf(course); void land.ground.grid; await breathe();
    this.ground = new SnowGround(land, { still: SUN, now: NOW.sun }); scene.add(this.ground.root); await breathe();
    this.landscape = await scenery(course, this.noise, () => over?.stand() ?? mountains()); scene.add(this.landscape.root);
    this.still = new Still(course, SUN, this.ground.solid);
    // The mountains stand around everything, so the map around the player leaves them out.
    const far: Object3D[] = []; this.landscape.root.traverse((o) => { if (!(o instanceof Mesh) || o instanceof InstancedMesh) return; const g = o.geometry as BufferGeometry; if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere!.radius > 300) { o.receiveShadow = true; far.push(o); } });
    this.still.add([this.ground.solid, this.landscape.root], far); sun.shadow.shadowNode = new SunShadow(sun, this.still);
    const picture = pictureOf(renderer); this.powder = new Powder(renderer, snowfieldOf(land, SUN, { shown: shownOf, hazed }), picture?.over ? (ahead, soft) => picture.reveals(ahead, soft) : null); scene.add(this.powder.root);
  }

  /** The approved models are only used for the bears and the fish here. */
  furnish(models: Models) { void models; }
  racer(models: Models, name: string, color: number, mine: boolean) { return new ScooterView(models, name, color, mine); }
  fish(models: Models) { return new HungFish(this.course, models); }
  /** A new race begins: the snow is fresh. */
  clear() { this.ground.clear(); }

  /** What a scooter throws up and presses down since the last picture. */
  moved(n: number, v: ScooterView, pose: Pose, boat: Boat, is: Moments, seconds: number, eye: Vector3) {
    const { snow } = this.course, speed = speedOf(boat), s = Math.sin(pose.yaw), c = Math.cos(pose.yaw), slip = boat.vz * s - boat.vx * c, ahead = boat.vx * s + boat.vz * c;
    this.ground.press(n, v.contacts, speed, slip);
    const far = eye.distanceTo(v.root.position); if (far > 140 || !seconds) return;
    const less = clamp(1.3 - far / 110, 0.15, 1), ice = snow.ice(pose.x, pose.z), side = Math.abs(boat.side), { edge } = this.course.bank(boat.progress, boat.side < 0 ? -1 : 1), deep = side > this.course.slushFrom(edge) ? 1 : 0, power = boostPower(boat), track = v.contacts[2]!;
    if (is.landed) this.powder.emit(n * 8, { kind: 'powder', count: 260 * Math.min(3, is.landed) * less * (1 - 0.6 * ice), x: pose.x, y: pose.y + 0.15, z: pose.z, vx: boat.vx * 0.45, vy: 1.6 + is.landed * 0.5, vz: boat.vz * 0.45, wide: 1.1, wild: 3 + is.landed, size: 0.5, life: 1.8 });
    v.contacts.forEach((k, i) => {
      if (!k.press || speed < 2) return;
      const out = Math.sign(slip) || (i ? 1 : -1), hard = clamp(speed / 28, 0, 1), skid = clamp((Math.abs(slip) - 2) / 8, 0, 1);
      if (k.kind === 'track') {
        this.powder.emit(n * 8 + 1, { kind: 'powder', count: seconds * less * (90 + 980 * hard + 900 * deep * hard + 1100 * skid + 700 * power) * (1 - 0.85 * ice), x: k.x - s * 0.7, y: k.y + 0.12, z: k.z - c * 0.7, vx: boat.vx * 0.32, vy: 1.3 + hard * 2.7 + power * 1.6, vz: boat.vz * 0.32, wide: 0.3, wild: 0.9 + hard * 1.2, size: 0.34 + 0.3 * deep + 0.22 * power, life: 1.5 + deep * 0.7 + power * 0.5 });
        this.powder.emit(n * 8 + 2, { kind: 'clods', count: seconds * less * (20 + 100 * hard + 90 * deep + 110 * power) * (1 - ice), x: k.x - s * 0.8, y: k.y + 0.1, z: k.z - c * 0.8, vx: boat.vx * 0.15 - s * 3, vy: 3.2 + hard * 2.5, vz: boat.vz * 0.15 - c * 3, wide: 0.22, wild: 1.6, size: 0.052, life: 1.5 });
        if (ice > 0.4) this.powder.emit(n * 8 + 3, { kind: 'chips', count: seconds * less * (120 * hard + 700 * skid), x: k.x - s * 0.7, y: k.y + 0.05, z: k.z - c * 0.7, vx: boat.vx * 0.4 - s * 2, vy: 1.6 + skid * 2, vz: boat.vz * 0.4 - c * 2, wide: 0.25, wild: 1.8, size: 0.035, life: 0.8 });
      } else this.powder.emit(n * 8 + 4 + i, { kind: ice > 0.6 ? 'chips' : 'powder', count: seconds * less * (90 * hard + 420 * deep * hard + 900 * skid) * (ice > 0.6 ? 0.4 : 1), x: k.x, y: k.y + 0.08, z: k.z, vx: ahead * s * 0.45 - c * out * (1 + Math.abs(slip) * 0.55), vy: 0.8 + hard * 1.2 + skid * 1.8, vz: ahead * c * 0.45 + s * out * (1 + Math.abs(slip) * 0.55), wide: 0.12, wild: 0.8 + skid, size: ice > 0.6 ? 0.035 : 0.24 + 0.2 * deep, life: 0.9 + deep * 0.5 });
    });
    void track;
  }
  /** Two scooters, or a scooter and a rock. */
  bump(at: Boat, power: number) { this.powder.emit(-1, { kind: 'powder', count: 40 * power, x: at.x, y: at.y + 0.4, z: at.z, vx: at.vx * 0.3, vy: 1.8, vz: at.vz * 0.3, wide: 0.7, wild: 2 + power * 0.2, size: 0.3, life: 1 }); }

  /** Puts the camera behind a scooter. `heading` is the way it looks. It stays over the ground, and looks down a hill before the scooter goes there. */
  chase(camera: PerspectiveCamera, p: Pose, heading: number, speed: number, seconds: number, fresh: boolean, shake: Vector3) {
    const { snow } = this.course, s = Math.sin(heading), c = Math.cos(heading), back = 6.3 + speed * 0.05, x = p.x - s * back, z = p.z - c * back, on = 9 + speed * 0.35, slope = (snow.height(p.x + s * on, p.z + c * on) - snow.height(p.x, p.z)) / on;
    if (fresh) { this.soar = p.y; this.tilt = slope; }
    this.soar = damp(this.soar, p.y, 9, seconds); this.tilt = damp(this.tilt, clamp(slope, -0.4, 0.4), 3.5, seconds);
    let floor = -1; for (const k of [0, 0.35, 0.7]) floor = Math.max(floor, snow.height(x + s * back * k, z + c * back * k) + 1.15 - k);
    camera.position.set(x, Math.max(floor, this.soar + 2.75 - this.tilt * back * 0.55), z).add(shake); camera.lookAt(p.x + s * 6, this.soar + 1.15 + this.tilt * 6, p.z + c * 6);
  }
  /** The camera of the menu, that wanders along the start. */
  around(camera: PerspectiveCamera, time: number) {
    const { pointAt, snow } = this.course, p = pointAt(8 + Math.sin(time * 0.05), Math.sin(time * 0.07) * 1.5), q = pointAt(-8, 6);
    camera.position.set(p.x, snow.height(p.x, p.z) + 2.3 + Math.sin(time * 0.09) * 0.3, p.z); camera.lookAt(q.x, snow.height(q.x, q.z) + 0.7, q.z);
  }

  draw(renderer: WebGPURenderer, camera: PerspectiveCamera, over: readonly Object3D[] = []) { useLight(DAY); this.ground.render(renderer); this.powder.render(renderer); drawScene(renderer, this.scene, camera, null, { over: [this.powder.air, ...over] }); }
  update(time: number, eye: Vector3, focus: Vector3, height: number, falls: readonly Fall[], collapses: readonly number[], seconds: number) {
    this.landscape.update(time, eye, height, falls, collapses, seconds, QUIET); this.ground.update(time, eye, height); this.powder.update(time, seconds, eye, height); show(this.still);
    this.sky.time.value = drift.value = time; this.dome.position.copy(eye);
    // The shadow map moves in whole steps, so edges do not crawl.
    const grid = (NEAR * 2) / 2048 * 16, x = Math.round(focus.x / grid) * grid, z = Math.round(focus.z / grid) * grid, y = Math.round(this.course.snow.height(x, z) / grid) * grid;
    this.sun.target.position.set(x, y, z); this.sun.position.set(x, y, z).addScaledVector(SUN, 120);
  }
}
