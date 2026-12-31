import { Bone, CanvasTexture, Color, Euler, Group, MathUtils, Matrix4, Mesh, Quaternion, Skeleton, SkinnedMesh, Sphere, Sprite, Vector3, type AnimationMixer, type BufferGeometry } from 'three';
import { SpriteNodeMaterial } from 'three/webgpu';
import { texture } from 'three/tsl';
import { COLORS } from '../../net/protocol.ts';
import type { Pose } from '../../net/pilot.ts';
import type { Fall } from '../../sim/calving.ts';
import { BOOST, boostPower, type Boat } from '../../sim/race.ts';
import type { SnowCourse } from '../../sim/snow-course.ts';
import type { Course } from '../../sim/track.ts';
import type { Moments } from '../boat.ts';
import { swimmer } from '../fish.ts';
import type { Models } from '../models.ts';
import type { Contact } from '../../../../../arctic-engine/land/tracks.ts';
import type { Racer } from './racer.ts';
import { lighter } from '../lighter.ts';
import { Rider } from './rider.ts';
import { BARS, BELT, BONES, FLAP, FRONT, GLASS, IDLER, LACQUER, PITCH, SCREEN, SKI, SKID, SOLID, TRACK, type BoneName, type Own } from './scooter-parts.ts';

const { clamp, damp } = MathUtils;
/** From here on the small parts are left out. */
const PLAIN = 32;
/** Length of an arm of the front suspension, how far it hangs down at rest, and how far a ski goes up and down. */
const ARM = Math.hypot(FRONT.across, FRONT.down), HANG = Math.asin(FRONT.down / ARM), UP = 0.25, DOWN = 0.13;

/** What is drawn from afar, with fewer triangles; made once. */
let plainer: Promise<BufferGeometry> | null = null;

/** The same as over the boats. */
function label(name: string, color: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const x = c.getContext('2d')!; x.font = '700 50px "Segoe UI", system-ui, sans-serif';
  const w = Math.min(470, x.measureText(name).width + 74), l = 256 - w / 2;
  x.fillStyle = 'rgba(5,26,38,.78)'; x.beginPath(); x.roundRect(l, 8, w, 80, 16); x.fill();
  x.fillStyle = color; x.beginPath(); x.roundRect(l + 16, 28, 14, 40, 5); x.fill();
  x.fillStyle = '#f2fafd'; x.textBaseline = 'middle'; x.fillText(name, l + 44, 50, w - 60);
  const map = new CanvasTexture(c), m = new SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false }); m.colorNode = texture(map);
  const s = new Sprite(m); s.renderOrder = 5; s.userData.wide = w / 512; m.addEventListener('dispose', () => map.dispose());
  return s;
}

/** Glides to a value, but never faster than `most` a second: a step in the ground or a correction from the server does not throw the scooter over. */
const ease = (from: number, to: number, soft: number, seconds: number, most: number) => from + clamp(damp(from, to, soft, seconds) - from, -most * seconds, most * seconds);

/** A weight on a spring: where it is and how fast it goes. It is worked out in small steps, so a slow picture does not make it jump. */
class Spring {
  at = 0; private speed = 0;
  private readonly stiff: number; private readonly slow: number;
  constructor(stiff: number, slow: number) { this.stiff = stiff; this.slow = slow; }
  push(v: number) { this.speed += v; }
  move(to: number, seconds: number) { for (let left = Math.min(seconds, 0.1); left > 1e-5; left -= 0.008) { const t = Math.min(left, 0.008); this.speed += ((to - this.at) * this.stiff - this.speed * this.slow) * t; this.at += this.speed * t; } return this.at; }
}

const AT = new Vector3(), IN = new Matrix4(), LIE = new Quaternion(), STEER = new Quaternion(), UPWARD = new Vector3(0, 1, 0);

/** A snow scooter with its bear and name. */
export class ScooterView implements Racer {
  readonly root = new Group(); readonly tag: Sprite | null; lifted = 0; readonly lift = 0; glance = 0; private gaze = 0;
  /** Left ski, right ski and track, where they are now. */
  readonly contacts: Contact[] = [{ kind: 'ski', x: 0, y: 0, z: 0, half: SKI.half, press: 0 }, { kind: 'ski', x: 0, y: 0, z: 0, half: SKI.half, press: 0 }, { kind: 'track', x: 0, y: 0, z: 0, half: SKID.half, press: 0 }];
  /** What stands on the springs. */
  private readonly body: Bone; private readonly bones: Record<BoneName, Bone>;
  private readonly near: SkinnedMesh; private far: SkinnedMesh; private gone = false; private readonly glass: Mesh; private readonly rider: Rider;
  private readonly own: Own;
  /** The fish that gives the boost, in the bear's mouth. */
  private readonly prey: { root: Group; mixer: AnimationMixer }; private readonly mouth = new Vector3();
  private readonly grips = [1, -1].map(() => ({ at: new Vector3(), along: new Vector3() }));
  private bend = 0; private bite = 0; private readonly heave = new Spring(190, 17); private readonly nod = new Spring(120, 14);
  /** How far each ski and the runners are from where they rest, and how they are tilted. */
  private readonly travel = [0, 0]; private readonly tilt = [new Euler(), new Euler()]; private sag = 0; private slope = 0;
  private height = 0; private pitch = 0; private roll = 0; private air = 0; private helm = 0; private speed = 0; private gain = 0; private brake = 0; private tuck = 0; private rise = 0; private way = 0; private rolled = 0;
  private boost = 0; private fish = 0; private peak = 0; private up = false; private vy = 0; private fresh = true; private readonly last = { caught: -9, fired: -9 }; private readonly phase = Math.random() * 9;

  constructor(models: Models, name: string, color: number, mine: boolean) {
    const own: Own = this.own = { paint: new Color(COLORS[color] ?? COLORS[0]).multiplyScalar(0.72), trim: new Color(color === 5 ? 0x14181b : 0xe9eef0), number: color % 8, wool: new Color(), bands: new Color(), brake: 0, way: 0, flow: this.phase, wind: 0 };
    // White on a white bear would not be seen.
    own.wool.copy(color === 5 ? own.trim : own.paint); own.bands.copy(color === 5 ? own.paint : own.trim);
    const bones = this.bones = Object.fromEntries(BONES.map((n) => [n, new Bone()])) as Record<BoneName, Bone>, body = this.body = bones.chassis;
    for (const n of BONES) if (n !== 'chassis') (n === 'idler' ? bones.skid : body).add(bones[n]);
    for (const [k, l] of [[1, 'L'], [-1, 'R']] as const) { bones[`low${l}`].position.set(FRONT.x * k, FRONT.low, FRONT.z); bones[`high${l}`].position.set(FRONT.x * k, FRONT.high, FRONT.z); bones[`shock${l}`].position.set(FRONT.top[0] * k, FRONT.top[1], FRONT.top[2]); }
    bones.bars.position.set(...BARS.at); bones.bars.rotation.x = BARS.tilt; bones.skid.position.z = SKID.z; bones.idler.position.set(0, IDLER.y, IDLER.z); bones.flap.position.set(0, FLAP.y, FLAP.z);
    // The parts are made around their bones, so nothing has to be undone.
    const skeleton = new Skeleton(BONES.map((n) => bones[n]), BONES.map(() => new Matrix4())), solid = (g: typeof SOLID.near) => { const o = new SkinnedMesh(g, LACQUER); o.bind(skeleton, new Matrix4()); o.boundingSphere = new Sphere(new Vector3(0, 0.6, 0), 2.3); o.castShadow = o.receiveShadow = true; o.userData.own = own; this.root.add(o); return o; };
    this.near = solid(SOLID.near); this.far = solid(SOLID.far); this.far.visible = false;
    void (plainer ??= lighter(SOLID.far, 0.004)).then((g) => { if (this.gone || g === SOLID.far) return; const { visible } = this.far; this.far.dispose(); this.far.removeFromParent(); this.far = solid(g); this.far.visible = visible; });
    const track = new Mesh(TRACK, BELT); track.castShadow = track.receiveShadow = true; track.userData.own = own; bones.skid.add(track);
    this.glass = new Mesh(GLASS, SCREEN); this.glass.renderOrder = 2; body.add(this.glass);
    this.rider = new Rider(models.bear, mine, own); body.add(this.rider.root);
    this.prey = swimmer(models, 1.7); this.prey.root.visible = false; body.add(this.prey.root);
    this.tag = mine ? null : label(name, `#${new Color(COLORS[color]).getHexString()}`); if (this.tag) this.root.add(this.tag);
    this.root.add(body); this.pose(0, 0);
  }

  update(course: Course, pose: Pose, boat: Boat, time: number, seconds: number, eye: Vector3, falls: readonly Fall[]): Moments {
    void falls;
    const { snow } = course as SnowCourse, s = Math.sin(pose.yaw), c = Math.cos(pose.yaw), ahead = boat.vx * s + boat.vz * c, fast = clamp(Math.abs(ahead) / 30, 0, 1), power = boostPower(boat), fresh = this.fresh; this.fresh = false;
    const under = snow.at(pose.x, pose.z), high = pose.y - under.y, up = high > (this.up ? 0.1 : 0.22);
    if (seconds > 0) { this.gain = damp(this.gain, clamp((ahead - this.speed) / seconds, -30, 30), 9, seconds); this.speed = ahead; }
    this.helm = damp(this.helm, boat.helm, 14, seconds); this.air = damp(this.air, up ? 1 : 0, up ? 9 : 22, seconds);
    // The ground under the skis and under both ends of the track, measured from where the scooter stands.
    const on = (out: number, z: number) => snow.at(pose.x + s * z + c * out, pose.z + c * z - s * out), skis = [on(SKI.x, SKI.z), on(-SKI.x, SKI.z)] as const, back = on(0, SKID.z + SKID.back), front = on(0, SKID.z + SKID.front), base = Math.max(pose.y, under.y);
    // Beyond a lip the ground falls away; there the skis hang in the air and the track carries it.
    const mid = (back.y + front.y) / 2, least = mid + ((front.y - back.y) / (SKID.front - SKID.back)) * (SKI.z - SKID.z) - 0.3, fore = (Math.max(skis[0].y, least) + Math.max(skis[1].y, least)) / 2, rise = (fore - mid) / (SKI.z - SKID.z), across = (under.dx * c - under.dz * s) * 0.5 + ((skis[0].y - skis[1].y) / (SKI.x * 2)) * 0.5;
    // In the air the nose follows the flight, a little high so that the track lands first.
    const flight = Math.atan2(boat.vy, Math.max(9, Math.abs(ahead))) * 0.75 + 0.07, still = fresh ? 1e3 : 1;
    this.pitch = ease(this.pitch, up ? flight : Math.atan(rise), (up ? 3.4 : 15) * still, seconds || 1, 3 * still); this.height = damp(this.height, up ? 0 : clamp(mid - base - rise * SKID.z, -0.3, 0.3), (up ? 6 : 18) * still, seconds || 1);
    const bend = clamp(-boat.spin * 0.18 * fast, -0.18, 0.18); this.roll = ease(this.roll, up ? this.roll * 0.5 : Math.atan(across), (up ? 1 : 15) * still, seconds || 1, 2.4 * still); this.bend = damp(this.bend, bend, 7, seconds);
    // Coming down: the springs give way, and the bear with them.
    if (up) { this.peak = Math.max(this.peak, high); this.vy = boat.vy; }
    let landed = 0; if (!up && this.up) { landed = this.peak > 0.7 ? this.peak : 0; const hit = clamp(-(this.vy - (under.dx * boat.vx + under.dz * boat.vz)), 0, 11); this.heave.push(-hit * 0.3); this.nod.push(hit * 0.09); this.peak = 0; } this.up = up;
    const push = clamp(this.gain, -14, 14), chop = (1 - this.air) * fast * 0.006, t = time + this.phase, wobble = Math.sin(t * 31) * chop + Math.sin(t * 19.3) * chop;
    this.heave.move(-0.012 * clamp(push, 0, 12) * 0.35 + 0.05 * this.air, seconds); this.nod.move(clamp(push, -14, 12) * 0.0052 + power * 0.022, seconds);
    this.brake = damp(this.brake, ahead > 1 && this.gain < -5 ? 1 : 0, 16, seconds);

    const { root, body, bones, own } = this; root.position.set(pose.x, base, pose.z); root.rotation.y = pose.yaw;
    body.position.y = this.height + clamp(this.heave.at, -0.15, 0.09) + wobble; body.rotation.set(-this.pitch - this.nod.at, 0, this.roll + this.bend); body.updateMatrix();
    IN.copy(body.matrix).invert();
    // Each ski lies on the ground as far as its spring lets it. In a hard bend the outer one comes up a little.
    const hard = clamp((Math.abs(this.bend) - 0.13) / 0.05, 0, 1) * (1 - this.air), out = this.bend < 0 ? 1 : 0;
    skis.forEach((g, n) => {
      const k = n ? -1 : 1, light = n === out ? 0.05 * hard : 0, y = AT.set(SKI.x * k, g.y - base - 0.012 + light, SKI.z).applyMatrix4(IN).y, to = clamp(y, -DOWN, UP), way = fresh ? to : damp(this.travel[n]!, to, up ? 12 : 55, seconds); this.travel[n] = way;
      // It lies flat on the ground however the scooter leans, also when it is steered; in the air it hangs from its spring.
      const tilt = this.tilt[n]!, soft = fresh ? 1e3 : up ? 7 : 30; tilt.x = damp(tilt.x, up ? body.rotation.x - 0.1 : -Math.atan(g.dx * s + g.dz * c), soft, seconds || 1); tilt.z = damp(tilt.z, up ? body.rotation.z : Math.atan(g.dx * c - g.dz * s), soft, seconds || 1);
      bones[n ? 'hubR' : 'hubL'].quaternion.copy(body.quaternion).invert().multiply(LIE.setFromEuler(tilt)).multiply(STEER.setFromAxisAngle(UPWARD, -this.helm * 0.42));
      const p = this.contacts[n]!, gap = Math.max(0, -DOWN - y) + light; p.press = up ? 0 : clamp(1 - gap / 0.045, 0, 1) * clamp(0.8 - push * 0.02 + (n === out ? -0.2 : 0.2) * Math.abs(this.bend) * 5, 0.35, 1);
    });
    {
      const y = AT.set(0, mid - base - 0.01, SKID.z).applyMatrix4(IN).y; this.sag = fresh ? clamp(y, -0.06, 0.14) : damp(this.sag, clamp(y, -0.06, 0.14), up ? 10 : 55, seconds); this.slope = damp(this.slope, up ? -0.1 : clamp(Math.atan((front.y - back.y) / (SKID.front - SKID.back)) + body.rotation.x, -0.16, 0.16), up ? 7 : 40, seconds);
      const p = this.contacts[2]!; p.press = up ? 0 : clamp(0.8 + push * 0.02, 0.5, 1);
    }
    // Faster than half a lug in one picture the track would seem to run the wrong way.
    const turn = clamp(ahead * seconds + (up ? 0.1 : 0), -0.44 * PITCH, 0.44 * PITCH); this.way = (((this.way - turn / PITCH) % 1) + 1) % 1; this.rolled += clamp((ahead * seconds) / IDLER.r, -0.5, 0.5);
    this.tuck = damp(this.tuck, clamp((fast - 0.45) * 1.1 + power * 0.45, 0, 1) * (1 - this.air), 4, seconds); this.rise = damp(this.rise, clamp(this.air * 0.9 - this.heave.at * 2.2 + Math.abs(rise - this.pitch) * 1.5, 0, 1), 11, seconds);
    this.bite = boat.fish > 0 ? 1 : clamp((boat.boost - BOOST + 20) / 20, 0, 1);
    const wind = clamp(Math.hypot(boat.vx, boat.vy, boat.vz) / 20, 0, 1); own.wind = damp(own.wind, wind, 3, seconds); own.flow += (1.2 + 15 * own.wind) * seconds;
    this.gaze = damp(this.gaze, this.glance * 0.8 * (1 - Math.abs(this.helm) * 0.6), 5, seconds); this.pose(time, fast); this.rider.fur?.feel(seconds);
    // Where they are now that everything leans.
    this.contacts.forEach((p, n) => { AT.copy(bones[(['hubL', 'hubR', 'skid'] as const)[n]!].position).applyMatrix4(body.matrix); p.x = pose.x + s * AT.z + c * AT.x; p.z = pose.z + c * AT.z - s * AT.x; p.y = snow.height(p.x, p.z); });

    const far = eye.distanceTo(root.position), plain = far > PLAIN; this.near.visible = !plain; this.far.visible = plain; this.glass.visible = far < 90; this.rider.seen(far); if (far < 40) this.rider.breathe(pose.yaw, boat.vx, boat.vz, time + this.phase, fast);
    if (this.tag) { const k = Math.min(far * 0.026, 2.4); this.tag.scale.set(k * 5.33 * 1.5, k * 1.5, 1); this.tag.position.y = 2.75 + k + this.lifted; this.tag.visible = far > 9 && far < 170; }
    // A correction from the server can take a fish away and give it back: that is still one catch, or one use.
    const caught = boat.fish > this.fish && time - this.last.caught > 0.4, fired = boat.boost > this.boost + 9 && time - this.last.fired > 0.6;
    this.boost = boat.boost; this.fish = boat.fish; if (caught) this.last.caught = time; if (fired) this.last.fired = time;
    const { bite } = this; this.prey.root.visible = bite > 0;
    if (bite > 0) {
      // Across the mouth, struggling, until the bear swallows it for the boost.
      root.updateMatrixWorld(true); this.prey.root.position.copy(body.worldToLocal(this.rider.mouth(this.mouth))); this.prey.root.rotation.set(Math.sin(time * 13) * 0.12, Math.PI / 2 + Math.sin(time * 9) * 0.16, 0);
      this.prey.root.scale.setScalar(Math.max(0.01, bite)); this.prey.mixer.update(seconds * 3);
    }
    return { caught, fired, landed };
  }

  /** Puts all moving parts and the bear where they belong. */
  private pose(time: number, fast: number) {
    const { bones, own } = this;
    ([['L', 1], ['R', -1]] as const).forEach(([l, k], n) => {
      const a = Math.asin(clamp((this.travel[n]! - FRONT.down) / ARM, -0.95, 0.95)), x = Math.cos(a) * ARM, y = Math.sin(a) * ARM;
      bones[`low${l}`].rotation.z = bones[`high${l}`].rotation.z = (a + HANG) * k;
      bones[`hub${l}`].position.set((FRONT.x + x + FRONT.out) * k, FRONT.low + y - (FRONT.low - FRONT.down), FRONT.z);
      const shock = bones[`shock${l}`], dx = (FRONT.x + x * FRONT.foot - FRONT.top[0]) * k, dy = FRONT.low + y * FRONT.foot - FRONT.top[1]; shock.rotation.z = Math.atan2(dx, -dy); shock.scale.y = Math.hypot(dx, dy);
    });
    bones.bars.rotation.y = -this.helm * 0.5; bones.bars.rotation.order = 'XYZ'; bones.skid.position.y = this.sag; bones.skid.rotation.x = -this.slope; bones.idler.rotation.x = this.rolled; bones.flap.rotation.x = 0.03 + (0.16 + Math.sin(time * 17 + this.phase) * 0.05) * fast;
    own.way = this.way; own.brake = this.brake;
    bones.bars.updateMatrix(); this.grips.forEach((g, n) => { const k = n ? -1 : 1; g.at.set(BARS.grip[0] * k, BARS.grip[1], BARS.grip[2]).applyMatrix4(bones.bars.matrix); g.along.set(1, 0, -0.14 * k).transformDirection(bones.bars.matrix); });
    this.rider.pose({ tuck: this.tuck, rise: this.rise, lean: -this.bend * 1.1, turn: -this.helm * 0.42 * (0.35 + 0.65 * fast) + this.gaze, pitch: this.pitch, bite: this.bite, brace: clamp(this.gain, -14, 14) / 14, time: time + this.phase }, this.grips);
  }

  dispose() {
    // The renderer remembers everything that it has drawn until it is told; shapes and materials that scooters share stay.
    this.gone = true; this.rider.dispose(); this.root.traverse((o) => { o.dispose(); if (o instanceof SkinnedMesh) o.skeleton.dispose(); }); this.root.removeFromParent(); this.tag?.material.dispose();
  }
}
