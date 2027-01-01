import { AnimationMixer, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, SkinnedMesh, Sphere, type Vector3 } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { waterAt, type Fall } from '../sim/calving.ts';
import { isThere, leapAt, nextLeap } from '../sim/fish.ts';
import type { Race } from '../sim/race.ts';
import type { Course } from '../sim/track.ts';
import { live } from './live.ts';
import type { Models } from './models.ts';
import type { Spray } from './spray.ts';

/** Nothing further away than this is drawn; a fish is only a few pixels there. */
const FAR = 95, SIZE = 4;

/** The approved fish, swimming. */
export function swimmer(models: Models, size: number) {
  const root = new Group(), model = clone(models.fish.scene), mixer = new AnimationMixer(model);
  model.traverse((o) => {
    if (!(o instanceof Mesh)) return; o.receiveShadow = true;
    // Its eyes lie within the shadow of its head.
    o.castShadow = !o.name.includes('eyes');
    // One ball around it however it bends, so that it is only drawn where it can be seen. Left alone, three.js measures the pose it happens to have.
    if (o instanceof SkinnedMesh) { o.geometry.computeBoundingSphere(); const { center, radius } = o.geometry.boundingSphere!; o.boundingSphere = new Sphere(center.clone(), radius * 1.6 + center.length() * 0.6); } else o.frustumCulled = false;
  });
  mixer.clipAction(models.fish.animations.find((a) => a.name === 'swim')!).play();
  model.scale.setScalar(size); root.add(model); root.rotation.order = 'YXZ';
  return { root, mixer };
}

/** All fish that leap, with the rings in the water that announce them. */
export class Shoal {
  readonly root = new Group();
  private readonly fish: { root: Group; mixer: AnimationMixer; ring: Mesh<RingGeometry, MeshBasicMaterial>; up: boolean; x: number; z: number }[];
  private readonly spray: Spray;
  private readonly course: Course;
  constructor(course: Course, models: Models, spray: Spray) {
    this.course = course; this.spray = spray;
    const circle = new RingGeometry(0.8, 1, 40); circle.rotateX(-Math.PI / 2);
    this.fish = course.FISH.map(() => {
      const ring = new Mesh(circle, new MeshBasicMaterial({ color: 0xeaf7fc, transparent: true, depthWrite: false, side: DoubleSide })), f = swimmer(models, SIZE);
      ring.renderOrder = 1; this.root.add(f.root, ring);
      return { ...f, ring, up: false, x: 0, z: 0 };
    });
  }
  update(race: Race | null, part: number, seconds: number, eye: Vector3, falls: readonly Fall[]) {
    this.root.visible = !!race;
    if (!race) return;
    const tick = race.tick - 1 + part;
    this.fish.forEach((f, n) => {
      const spot = this.course.FISH[n]!, near = Math.hypot(spot.a.x - eye.x, spot.a.z - eye.z) < FAR, away = race.fish[n]!, leap = near ? leapAt(this.course, n, tick) : null, here = !!leap && isThere(leap.from, away);
      f.root.visible = here;
      if (here) {
        f.root.position.set(leap.x, leap.y + waterAt(falls, leap.x, leap.z, 6), leap.z); f.root.rotation.set(-leap.pitch, leap.yaw, 0); f.mixer.update(seconds * 2.2);
        if (!f.up) { this.spray.splash(leap.x, leap.z, 1.2); live()?.drop(leap.x, leap.z, 0.5, 2.6); }
        f.x = leap.x; f.z = leap.z;
      } else if (f.up && near && !leap) { this.spray.splash(f.x, f.z, 2); live()?.drop(f.x, f.z, 0.6, 4); }
      f.up = here;
      const next = nextLeap(this.course, n, tick), sign = 1 - next.wait / 66;
      f.ring.visible = near && !here && sign > 0 && isThere(tick + next.wait, away);
      if (f.ring.visible) { const k = (sign * 2.5) % 1; f.ring.position.set(next.at.x, 0.06 + waterAt(falls, next.at.x, next.at.z, 6), next.at.z); f.ring.scale.setScalar(0.3 + k * 2); f.ring.material.opacity = (1 - k) * 0.75; }
    });
  }
}
