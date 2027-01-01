import { FINE } from '../../../../arctic-engine/contracts/layers.ts';
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { Shake } from '../../../../arctic-engine/camera/shake.ts';
import { turn } from '../../../../arctic-engine/core/angles.ts';
import { raycast, type V3 } from '../sim/solid';
import type { Game } from '../sim/game';

const { clamp, damp } = MathUtils;

/** Follows behind her, stays out of the walls, and lets the player look around. */
export class Follow {
  readonly camera = new PerspectiveCamera(56, 1, 0.1, 900);
  constructor() { this.camera.layers.enable(FINE); }
  yaw = 0;
  pitch = 0.26;
  private far = 5.4;
  private idle = 9;
  /** How much higher the camera sits because there is no room behind her. */
  private lift = 0;
  private readonly jolt = new Shake({ fade: 1, reach: 0.13, pace: [71, 83] });
  private readonly target = new Vector3();
  private fresh = true;

  get distance() { return this.fresh ? 9 : this.far; }
  look(dx: number, dy: number) { this.yaw -= dx; this.pitch = clamp(this.pitch + dy, -0.75, 1.25); this.idle = 0; }
  shake(power: number) { this.jolt.add(power); }
  /** Turns the wish of the keys into a direction in the world. */
  steer(right: number, ahead: number): { x: number; z: number } {
    const l = Math.max(1, Math.hypot(right, ahead)), s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return { x: (s * ahead - c * right) / l, z: (c * ahead + s * right) / l };
  }
  behind(yaw: number) { this.yaw = yaw; this.pitch = 0.26; this.fresh = true; }

  update(game: Game, at: V3, seconds: number, time: number) {
    this.idle += seconds;
    const speed = Math.hypot(game.vel[0], game.vel[2]), off = turn(game.yaw - this.yaw);
    // Drifts in behind her while she runs and the player is not looking around; never when she runs at the camera.
    // Slowly, or running sideways would become running in circles.
    if (this.idle > 2 && speed > 2 && Math.abs(off) < 2.3) this.yaw += clamp(off * 1.1, -0.45, 0.45) * seconds;
    if (this.idle > 2 && speed > 2) this.pitch = damp(this.pitch, game.under ? 0.1 : 0.26, 0.8, seconds);
    const goal = new Vector3(at[0], at[1] + (game.mode === 'hang' ? 1.7 : 1.45), at[2]);
    if (this.fresh || this.target.distanceTo(goal) > 8) { this.target.copy(goal); this.fresh = false; }
    this.target.x = damp(this.target.x, goal.x, 16, seconds); this.target.z = damp(this.target.z, goal.z, 16, seconds); this.target.y = damp(this.target.y, goal.y, 9, seconds);
    const floating = game.mode === 'swim' && !game.under;
    const want = game.under ? 4.2 : 5.4, from: V3 = [this.target.x, this.target.y, this.target.z], boxes = game.mode === 'swim' ? game.level.boxes.filter((b) => b.kind !== 'floe') : game.level.boxes;
    const behind = (pitch: number): V3 => [-Math.sin(this.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(this.yaw) * Math.cos(pitch)], space = (pitch: number) => raycast(boxes, from, behind(pitch), want + 0.2, 0.22);
    // With a wall at her back the camera looks down from above her instead of creeping into her neck.
    let lift = 0, most = space(this.pitch);
    if (most < 3 && this.pitch > -0.2) for (const more of [0.3, 0.6, 0.9]) { if (this.pitch + more > 1.3) break; const r = space(this.pitch + more); if (r > most + 0.3) { most = r; lift = more; } if (r >= 3) break; }
    this.lift = damp(this.lift, lift, 5, seconds);
    const back = behind(this.pitch + this.lift), room = space(this.pitch + this.lift);
    this.far = room < this.far ? Math.max(0.6, room - 0.05) : damp(this.far, Math.min(want, room), 4, seconds);
    this.camera.position.set(this.target.x + back[0] * this.far, this.target.y + back[1] * this.far, this.target.z + back[2] * this.far);
    if (floating) this.camera.position.y = Math.max(this.camera.position.y, (game.waterAt(at)?.max[1] ?? -99) + 0.5);
    this.camera.lookAt(this.target);
    const [aside, up] = this.jolt.step(seconds, time); this.camera.position.x += aside; this.camera.position.y += up;
  }
}
