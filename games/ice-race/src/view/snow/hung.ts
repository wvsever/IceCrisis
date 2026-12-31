/** The fish that hang over the trail, each on its cord from a line between two poles (the line itself is part of the scenery). */
import { BufferAttribute, CylinderGeometry, Euler, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3, type AnimationMixer, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Race } from '../../sim/race.ts';
import type { SnowCourse } from '../../sim/snow-course.ts';
import { swimmer } from '../fish.ts';
import { tint } from '../../../../../arctic-engine/built/kit.ts';
import type { Models } from '../models.ts';
import { FISH_AT, HANGS } from './plan.ts';
import { clothMaterial, Flags, WIND } from './trail-cloth.ts';

/** Nothing further away than this is drawn; a fish is only a few pixels there. */
const FAR = 120, SIZE = 3.1;
/** From the middle of the fish up to its mouth, and up to where its model has its origin. */
const MOUTH = 0.7, ORIGIN = 0.64;
/** Seconds that a fish takes to come back, and to come to rest. */
const BACK = 0.7;
interface Fish { root: Group; mixer: AnimationMixer; knot: Vector3; long: number; here: boolean; /** Seconds since it came or went. */ since: number; swing: number; way: number }

export class HungFish {
  readonly root = new Group();
  private readonly fish: Fish[];
  private readonly cords: InstancedMesh; private readonly tags: InstancedMesh; private readonly cloth = clothMaterial(); private time = 0;

  constructor(course: SnowCourse, models: Models) {
    const hangs = HANGS();
    this.fish = course.FISH.map((_, n) => {
      const h = hangs[n >> 1]!, f = swimmer(models, SIZE), knot = new Vector3(...h.knots[n & 1]!), hang = new Group(); f.root.rotation.x = -Math.PI / 2; f.root.position.y = -ORIGIN; hang.add(f.root); this.root.add(hang);
      return { root: hang, mixer: f.mixer, knot, long: knot.y - h.ground[n & 1]! - FISH_AT - MOUTH, here: true, since: 9, swing: 0, way: n * 1.7 };
    });
    // The cord is one metre long and stretched to its length. Above the mouth of the fish sit a float and two ribbons that one sees from afar.
    const cord = tint(new CylinderGeometry(0.014, 0.014, 1, 5, 1, true).translate(0, -0.5, 0), 0xe4dcc0);
    this.cords = new InstancedMesh(cord, new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), this.fish.length); this.tags = new InstancedMesh(tag(), this.cloth.material, this.fish.length);
    for (const o of [this.cords, this.tags]) { o.castShadow = true; o.frustumCulled = false; this.root.add(o); }
    this.root.userData.moves = true;
  }

  update(race: Race | null, part: number, seconds: number, eye: Vector3) {
    void part; this.time += seconds; this.cloth.time.value = this.time;
    this.fish.forEach((f, n) => {
      const here = !race || race.tick >= race.fish[n]!, near = f.knot.distanceTo(eye) < FAR; if (here !== f.here) { f.here = here; f.since = 0; f.swing = here ? 0.25 : 0.7; } f.since += seconds; f.swing *= Math.exp(-seconds * 0.9);
      // A light swing in the wind, and a wide one after a bear has torn off the fish.
      const t = this.time * 2.1 + f.way, a = 0.05 + 0.045 * Math.sin(t) + f.swing * Math.sin(f.since * 4.6), b = 0.035 * Math.sin(t * 0.83 + 1) + f.swing * 0.4 * Math.cos(f.since * 4.1), g = Math.min(1, f.since / BACK);
      // It grows past its size and settles.
      const size = !here ? 0 : g < 1 ? 1 + 1.9 * (g - 1) ** 3 + 0.9 * (g - 1) ** 2 : 1, stretch = here ? 1 + 0.05 * Math.sin(f.since * 11) * Math.exp(-f.since * 3) : 0.82;
      turn.setFromEuler(euler.set(WIND.z * a + WIND.x * b, 0, -WIND.x * a + WIND.z * b)); f.root.visible = here && near && size > 0.02;
      f.root.quaternion.copy(turn).multiply(spin.setFromAxisAngle(UP, f.way + 0.5 * Math.sin(this.time * 0.7 + f.way))); f.root.position.set(0, -f.long * stretch, 0).applyQuaternion(turn).add(f.knot); f.root.scale.setScalar(Math.max(0.02, size));
      this.cords.setMatrixAt(n, m.compose(f.knot, turn, scale.set(1, near ? f.long * stretch : 0, 1))); // Out of sight it goes below the ground: its ribbons move in the world, so making it small would not hide them.
      // From far away the float and its ribbons are drawn larger, so that one can choose a line in time.
      this.tags.setMatrixAt(n, m.compose(f.root.visible ? f.root.position : DOWN, turn, scale.setScalar(Math.min(2, Math.max(1, f.knot.distanceTo(eye) / 28)))));
      if (f.root.visible && f.knot.distanceTo(eye) < 60) f.mixer.update(seconds * 0.55);
    });
    this.cords.instanceMatrix.needsUpdate = this.tags.instanceMatrix.needsUpdate = true;
  }
}
const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -30, 0), m = new Matrix4(), turn = new Quaternion(), spin = new Quaternion(), euler = new Euler(), scale = new Vector3();

/** A float in orange and white with ribbons that stream in the wind, just above the mouth of the fish. */
function tag(): BufferGeometry {
  const flags = new Flags(), still = (g: BufferGeometry) => { for (const name of ['fly', 'sway']) g.setAttribute(name, new BufferAttribute(new Float32Array(g.attributes.position!.count * 3), 3)); return g; };
  [0xf0530f, 0xffc21a].forEach((c, k) => flags.flag(new Vector3(0, 0.52 - k * 0.2, 0), 1.05 - k * 0.2, 0.17, () => c, k * 2.1, [0, 0.2, 0.4, 0.6, 0.8, 1], [0, 1], 0.7));
  const ribbons = flags.shape(), ball = (from: number, long: number, colour: number) => still(tint(new SphereGeometry(0.15, 14, 6, 0, Math.PI * 2, from, long).translate(0, 0.42, 0), colour));
  return mergeGeometries([ribbons, ball(0, Math.PI / 2, 0xf0530f), ball(Math.PI / 2, Math.PI / 2, 0xf2f2ea)].map((g) => { g.setIndex(Array.from(g.index!.array)); return g; }))!;
}
