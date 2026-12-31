import { BoxGeometry, Color, Group, MathUtils, Mesh, MeshStandardMaterial, Vector3, type Sprite } from 'three';
import { COLORS } from '../../net/protocol.ts';
import type { Pose } from '../../net/pilot.ts';
import type { Fall } from '../../sim/calving.ts';
import type { Boat } from '../../sim/race.ts';
import type { SnowCourse } from '../../sim/snow-course.ts';
import type { Course } from '../../sim/track.ts';
import type { Moments } from '../boat.ts';
import type { Models } from '../models.ts';
import type { Contact, Racer } from './racer.ts';

/** A snow scooter with its bear and name. STUB: a box, until the real one is there. */
export class ScooterView implements Racer {
  readonly root = new Group(); readonly tag: Sprite | null = null; lifted = 0; readonly lift = 0;
  /** Left ski, right ski and track, where they are now. */
  readonly contacts: Contact[] = [{ kind: 'ski', x: 0, y: 0, z: 0, half: 0.09, press: 0 }, { kind: 'ski', x: 0, y: 0, z: 0, half: 0.09, press: 0 }, { kind: 'track', x: 0, y: 0, z: 0, half: 0.26, press: 0 }];
  private fish = 0; private boost = 0; private high = 0;
  private readonly body = new Mesh(new BoxGeometry(1.2, 1, 3.2).translate(0, 0.6, 0), new MeshStandardMaterial());
  constructor(models: Models, name: string, color: number, mine: boolean) { void models; void name; void mine; this.body.material.color = new Color(COLORS[color] ?? COLORS[0]); this.body.castShadow = this.body.receiveShadow = true; this.root.add(this.body); this.root.rotation.order = 'YXZ'; }
  update(course: Course, pose: Pose, boat: Boat, time: number, seconds: number, eye: Vector3, falls: readonly Fall[]): Moments {
    void time; void eye; void falls;
    const { snow } = course as SnowCourse, g = snow.at(pose.x, pose.z), s = Math.sin(pose.yaw), c = Math.cos(pose.yaw), up = pose.y > g.y + 0.25;
    this.root.position.set(pose.x, Math.max(pose.y, g.y), pose.z); this.root.rotation.y = pose.yaw;
    if (!up) { this.root.rotation.x = MathUtils.damp(this.root.rotation.x, -Math.atan(g.dx * s + g.dz * c), 14, seconds); this.root.rotation.z = MathUtils.damp(this.root.rotation.z, Math.atan(g.dx * c - g.dz * s), 14, seconds); }
    [[0.5, 1.2], [-0.5, 1.2], [0, -0.8]].forEach(([out, on], n) => { const k = this.contacts[n]!; k.x = pose.x + s * on! + c * out!; k.z = pose.z + c * on! - s * out!; k.y = snow.height(k.x, k.z); k.press = up ? 0 : 1; });
    this.high = up ? Math.max(this.high, pose.y - g.y) : this.high; const landed = !up && this.high > 0.7 ? this.high : 0; if (!up) this.high = 0;
    const caught = boat.fish > this.fish, fired = boat.boost > this.boost + 9; this.fish = boat.fish; this.boost = boat.boost;
    return { caught, fired, landed };
  }
  dispose() { this.root.removeFromParent(); this.body.geometry.dispose(); this.body.material.dispose(); }
}
