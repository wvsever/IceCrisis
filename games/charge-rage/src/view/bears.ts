/**
 * The polar bears, all upright and all only for the eye. One sits at the wheel of the open truck, leans into every slide and looks where the truck goes or back
 * at whoever watches. The other cooks
 * on the terrace, in the hat of a chef, and walks between its crates, its table and the green egg. Two smaller ones help it: one cuts carrots, one stirs the soup.
 */
import { BoxGeometry, BufferAttribute, type BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, LatheGeometry, MathUtils, Mesh, MeshStandardMaterial, Quaternion, SkinnedMesh, SphereGeometry, Vector2, Vector3, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, mix, sin, smoothstep, vec3 } from 'three/tsl';
import type { Model } from '../../../../arctic-engine/assets/models.ts';
import { Coat } from '../../../../arctic-engine/creatures/coat.ts';
import { cycleLength } from '../../../../arctic-engine/creatures/gait.ts';
import { BearLook } from '../../../../arctic-engine/creatures/look.ts';
import { Mover } from '../../../../arctic-engine/creatures/mover.ts';
import { Reach } from '../../../../arctic-engine/creatures/reach.ts';
import { scarf } from '../../../../arctic-engine/creatures/scarf.ts';
import { newWalker } from '../../../../arctic-engine/sim/walker.ts';
import { CRATE, GRATE, help, HELPERS, type Job, PLATES, POT, TABLE, meal, type Meal } from '../sim/meal.ts';
import { EGG } from '../sim/yard.ts';
import { RIM } from './truck.ts';

const { clamp, damp } = MathUtils, BENT = ['neck1', 'neck2', 'head'] as const, across = new Vector3(), turned = new Quaternion(), whole = new Quaternion();
/** A bear that stands up on its hind legs. The model walks on four, so all of it is tilted, and its neck is bent back to the level. */
class Upright {
  readonly root = new Group(); protected readonly stand = new Group(); protected readonly body: Group; protected time = 0;
  private readonly mover: Mover; private readonly look: BearLook; private readonly coat: Coat; private readonly still = newWalker(0, 0, 0, 0); private readonly neck: { joint: Object3D; was: Quaternion }[]; private readonly up: number; protected readonly arms: Reach[]; private walks = 0; private readonly step: number;
  /** `size`: times the model, which is a cub. `up`: how far it has stood up, in radians. `closely`: whether it is watched all the time. */
  constructor(model: Model, size: number, up: number, closely: boolean) {
    const body = this.body = clone(model.scene) as Group; body.animations = model.animations; this.up = up; this.step = cycleLength(body, 'walk') * size; let skin!: SkinnedMesh;
    body.traverse((o) => { if (!(o instanceof Mesh)) return; const m = o.material as MeshStandardMaterial; m.envMapIntensity = 0.75; if (m.name === 'bear-coat') skin = o as SkinnedMesh; }); body.updateMatrixWorld(true);
    const neck = this.joint('neck2'), wool = new Mesh(scarf(skin, neck, neck.worldToLocal(this.joint('head').getWorldPosition(new Vector3())).normalize()), knitted()); wool.castShadow = wool.receiveShadow = true; neck.add(wool); this.dress();
    this.coat = new Coat(body, size, closely, closely ? this.root : null); wool.renderOrder = 0.8; body.scale.setScalar(size); body.position.z = 0.42 * size; this.stand.add(body); this.root.add(this.stand);
    this.mover = new Mover(body, { walkSpeed: 0.65 * size, runSpeed: 2.4 * size, swimSpeed: 1.6 * size }); this.look = new BearLook(body); this.arms = [new Reach(body, 'L'), new Reach(body, 'R')]; this.mover.pose({ idle: 1 }, 0); this.neck = BENT.map((name) => ({ joint: this.joint(name), was: new Quaternion() })); for (const n of this.neck) n.was.copy(n.joint.quaternion);
  }
  /** What it can take in its right paw. */ readonly tools: Group[] = [];
  /** What it wears, put on while it still stands as in the model. */ protected dress() { /* Nothing but its scarf. */ }
  protected joint(name: string) { const o = this.body.getObjectByName(name) ?? this.body.getObjectByName(name.replace('.', '')); if (!o) throw new Error(`The bear has no ${name}`); return o; }
  /** `tilt`: more or less upright than it is made; `aim`: what it looks at; `up`: 1 on its hind legs, 0 on four paws; `way`, `speed`: what it has walked, in metres, and how fast. */
  protected pose({ tilt = 0, turn = 0, lean = 0, aim, quick = 1, left = null, right = null, points, hold = 1, up = 1, way = 0, speed = 0 }: Posed, seconds: number) {
    const { look, mover, neck, stand } = this; look.release(); for (const a of this.arms) a.release(); for (const { joint, was } of neck) joint.quaternion.copy(was);
    mover.clips.at('idle', this.time * quick, true); mover.clips.at('walk', (way / this.step) * mover.clips.length('walk'), true); this.walks = damp(this.walks, speed > 0 ? 1 : 0, 8, seconds); mover.pose({ idle: 1 - this.walks, walk: this.walks }, seconds); for (const { joint, was } of neck) was.copy(joint.quaternion);
    stand.rotation.set((-this.up + tilt) * up, turn, lean); this.root.updateWorldMatrix(true, true); mover.settle({ mode: 'ice', charge: -1 }, speed, seconds, null);
    // Forward again, a third in each joint, about the line from ear to ear.
    across.set(1, 0, 0).applyQuaternion(stand.getWorldQuaternion(whole)); for (const { joint } of neck) { joint.parent!.getWorldQuaternion(whole); turned.setFromAxisAngle(across.clone().applyQuaternion(whole.invert()), this.up * 0.32 * up); joint.quaternion.premultiply(turned); joint.updateWorldMatrix(false, false); }
    if (left) this.arms[0]!.grip(left, points ?? across, hold); if (right) this.arms[1]!.grip(right, points ?? across, hold); look.apply(aim, seconds); this.coat.update(this.still, 0, seconds);
  }
}
interface Posed { tilt?: number; turn?: number; lean?: number; aim: Vector3; quick?: number; left?: Vector3 | null; right?: Vector3 | null; /** The way its paws point, one long. */ points?: Vector3; /** How firmly the paws go to their places. */ hold?: number; up?: number; way?: number; speed?: number }
/** Where the hind paws of the driver are, from the ground under the middle of the truck. */ const PLACE = new Vector3(0.4, 0.84, -0.2), rim = new Vector3(), paws = new Vector3();
export class Driver extends Upright {
  private lean = 0; private nod = 0; private glee = 0; private readonly aim = new Vector3();
  constructor(model: Model) { super(model, 1.75, 0.95, true); this.stand.position.copy(PLACE); }
  /** `push`: how hard the truck turns and brakes, in metres a second squared, to its left and ahead. `eye`: who watches. `good`: something went well. `steering`: what it holds. */
  /** Where it breathes out. */ mouth(out: Vector3) { return this.joint('tongue').getWorldPosition(out); }
  update(push: readonly [number, number], eye: Vector3, good: boolean, steering: Object3D, seconds: number) {
    this.time += seconds; this.glee = good ? 1 : Math.max(0, this.glee - seconds * 0.7); const { stand, root, glee, time } = this;
    this.lean = damp(this.lean, clamp(push[0] * 0.03, -0.24, 0.24), 5, seconds); this.nod = damp(this.nod, clamp(push[1] * 0.015, -0.1, 0.1), 5, seconds); stand.position.y = PLACE.y + Math.abs(Math.sin(time * 9)) * 0.05 * glee;
    // Mostly where the truck goes, now and then back at the camera, and always at the camera when something went well.
    if (glee > 0.1 || time % 9 > 7) this.aim.copy(eye); else root.localToWorld(this.aim.set(this.lean * 20, 1.5, 20)); steering.updateWorldMatrix(true, false); const held = ([1, -1] as const).map((s) => steering.localToWorld(rim.set(s * RIM, 0.03, -0.03).clone()));
    this.pose({ tilt: -this.nod - Math.sin(time * 9) * 0.04 * glee, lean: this.lean, aim: this.aim, quick: 1 + glee, left: held[0]!, right: held[1]!, points: paws.set(0, -0.62, 0.78).transformDirection(root.matrixWorld) }, seconds);
  }
}
const glazed = (g: BufferGeometry, hex: number) => { const c = new Color(hex), all = new Float32Array(g.getAttribute('position').count * 3); for (let n = 0; n < all.length; n += 3) c.toArray(all, n); return g.setAttribute('color', new BufferAttribute(all, 3)); };
const y = EGG[1], FISH = { crate: new Vector3(CRATE.x + 0.1, y + CRATE.high - 0.02, CRATE.z + 0.05), board: new Vector3(TABLE.x - 0.1, y + TABLE.high + 0.06, TABLE.z + 0.2), grate: new Vector3(EGG[0], y + GRATE + 0.03, EGG[2] + 0.02) }, plate = (n: number) => new Vector3(TABLE.x + 0.5 + (n % 2) * 0.32, y + TABLE.high + 0.035, TABLE.z + 0.22 - n * 0.28);
const RAW = new Color(0x9fb0b8), DONE = new Color(0xb8622a), wave = (t: number) => Math.max(0, Math.sin(t)), bump = (t: number) => (t > 0 && t < 1 ? Math.sin(t * Math.PI) : 0);
const plain = (color: number, roughness = 0.8, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness }), bar = (r: number, long: number, z: number) => new CylinderGeometry(r, r, long, 10).rotateX(Math.PI / 2).translate(0, 0, z);
function trout(material: MeshStandardMaterial) {
  const body = new LatheGeometry(([[0, -0.19], [0.022, -0.16], [0.042, -0.05], [0.042, 0.02], [0.024, 0.12], [0.009, 0.165], [0.03, 0.215], [0, 0.217]] as const).map(([r, h]) => new Vector2(r, h)), 14).rotateX(Math.PI / 2).scale(0.75, 1.25, 1), m = new Mesh(body, material); m.castShadow = m.receiveShadow = true; return m;
}
/** The cook, and what it works with. Everything stands in the world, on the terrace. */
export class Cook {
  readonly root = new Group(); private readonly bear: Chef; private readonly fish = trout(plain(0xffffff, 0.35)); private readonly full = [0, 1, 2].map(() => trout(plain(DONE.getHex(), 0.5))); private readonly was = new Vector3(); private readonly where = new Vector3(); private place = ''; private moved = 9; private time = 0; private stare = 0;
  private readonly lying: Group[]; private readonly helpers: Helper[]; private turn = 0;
  constructor(model: Model) {
    this.helpers = [new Helper(model, 'cut', 1.55), new Helper(model, 'stir', 1.6)]; this.root.add(...this.helpers.map((h) => h.root), ...kitchen());
    this.bear = new Chef(model); this.root.add(this.bear.root, this.fish, ...this.full); const blue = new MeshStandardMaterial({ vertexColors: true, roughness: 0.2, side: DoubleSide }), board = new Mesh(new BoxGeometry(0.62, 0.03, 0.4).translate(TABLE.x - 0.1, y + TABLE.high + 0.015, TABLE.z + 0.2), plain(0xa9783f)); board.receiveShadow = board.castShadow = true; this.root.add(board);
    this.full.forEach((f, n) => { const p = plate(n), dish = new Mesh(mergeGeometries([glazed(new LatheGeometry([[0, 0], [0.1, 0], [0.165, 0.024], [0.172, 0.03]].map(([r, h]) => new Vector2(r, h)), 40), 0x27639a), glazed(new LatheGeometry([[0.172, 0.03], [0.158, 0.029]].map(([r, h]) => new Vector2(r, h)), 40), 0x1d4f86), glazed(new LatheGeometry([[0.158, 0.029], [0.112, 0.01], [0, 0.008]].map(([r, h]) => new Vector2(r, h)), 40), 0xf1efe8)])!.translate(p.x, p.y - 0.033, p.z), blue); dish.castShadow = dish.receiveShadow = true; f.position.copy(p); f.rotation.y = Math.PI / 2 + 0.3; this.root.add(dish); });
    for (const [x, z, turn] of [[-0.12, -0.08, 0.3], [0.1, -0.12, -0.4], [-0.05, 0.12, 1.2], [-0.2, 0.1, 2]] as const) { const f = trout(plain(RAW.getHex(), 0.35)); f.position.set(CRATE.x + x, y + CRATE.high - 0.05, CRATE.z + z); f.rotation.y = turn; this.root.add(f); }
    this.lying = this.bear.tools.map((tool, n) => { const copy = tool.clone(); copy.position.fromArray(([[TABLE.x - 0.58, y + TABLE.high + 0.02, TABLE.z + 0.2], [TABLE.x - 0.58, y + TABLE.high + 0.01, TABLE.z - 0.1], [EGG[0] + 0.6, y + 0.82, EGG[2]]] as const)[n]! as unknown as number[]); copy.rotation.set(0, n === 2 ? 0.2 : Math.PI, 0); copy.scale.setScalar(1.8); this.root.add(copy); return copy; });
  }
  /** Goes to this moment of its work, for tests and pictures. */ skip(to: number, truck: Vector3) { this.time = to - 1.5; for (let n = 0; n < 30; n++) this.update(truck, false, 0.05, 0); }
  /** It minds its work, and now and then looks up at the truck; for a good donut at once. `far`: how far away whoever watches is; from afar the helpers move in every other picture. */
  update(truck: Vector3, good: boolean, seconds: number, far: number) {
    this.time += seconds; this.stare = good ? 2.5 : Math.max(0, this.stare - seconds); const { bear, fish, where, time } = this, now = meal(time), held = ['knife', 'salt', 'slice'].indexOf(now.holds ?? ''); bear.tools.forEach((t, n) => { t.visible = n === held; }); this.lying.forEach((t, n) => { t.visible = n !== held; });
    bear.work(now, truck, this.stare > 0, this.time, seconds);
    this.turn = far > 18 ? 1 - this.turn : -1; this.helpers.forEach((h, n) => { h.late += seconds; if (this.turn < 0 || this.turn === n) { h.assist(truck, this.stare > 0, this.time, h.late); h.late = 0; } });
    // The fish goes to its next place in a third of a second. On the grill it is turned over once, high up.
    if (now.fish !== this.place) { this.was.copy(fish.position); this.moved = this.place ? 0 : 9; this.place = now.fish; } this.moved += seconds;
    const wide = Math.atan2(Math.cos(now.yaw), -Math.sin(now.yaw)), toss = now.task === 'grill' ? (now.done - 0.5) / 0.07 : -1; fish.rotation.set(0, 0, 0);
    if (now.fish === 'paw') bear.paw(where); else if (now.fish === 'mouth') { bear.mouth(where); fish.rotation.y = now.yaw + Math.PI / 2; } else if (now.fish === 'plate') where.copy(plate((now.served + PLATES - 1) % PLATES)); else where.copy(FISH[now.fish]);
    if (now.fish === 'board' || now.fish === 'grate') fish.rotation.y = now.fish === 'board' ? wide : 0.2; if (toss > 0) { where.y += bump(toss) * 0.5; fish.rotation.z = Math.PI * Math.min(1, toss); }
    fish.position.lerpVectors(this.was, where, this.moved < 9 ? MathUtils.smoothstep(this.moved, 0, 0.33) : 1); (fish.material as MeshStandardMaterial).color.lerpColors(RAW, DONE, now.cooked); fish.visible = now.fish !== 'plate' || this.moved < 0.35; this.full.forEach((f, n) => { f.visible = n < now.served && !(fish.visible && n === now.served - 1); });
  }
}
class Chef extends Upright {
  private readonly aim = new Vector3(); private readonly left = new Vector3(); private readonly right = new Vector3(); private hold = 1; private readonly tongue: Object3D; private readonly jaw: Object3D;
  constructor(model: Model, size = 1.8) { super(model, size, 0.98, false); this.tongue = this.joint('tongue'); this.jaw = this.joint('jaw'); }
  protected override dress() {
    // The hat stands straight up between the ears.
    const head = this.joint('head'), l = this.joint('ear.L').getWorldPosition(new Vector3()), r = this.joint('ear.R').getWorldPosition(new Vector3()), hat = new Group(), puffs = [0, 1, 2, 3, 4, 5].map((n) => new SphereGeometry(0.062, 14, 10).translate(Math.cos((n / 6) * Math.PI * 2) * 0.06, 0.165, Math.sin((n / 6) * Math.PI * 2) * 0.06));
    hat.add(new Mesh(mergeGeometries([...puffs, new SphereGeometry(0.08, 16, 10).translate(0, 0.185, 0), new CylinderGeometry(0.086, 0.078, 0.14, 24).translate(0, 0.07, 0)])!, plain(0xfbfbf8, 0.9)), new Mesh(new CylinderGeometry(0.081, 0.08, 0.03, 24).translate(0, 0.016, 0), plain(0xc81e12, 0.9))); hat.position.copy(l).add(r).multiplyScalar(0.5); hat.position.y += 0.015;
    // A knife, a pot of salt and a slice, each in the right paw when it is used.
    const steel = plain(0xb9bec2, 0.35, 1), wood = plain(0x6a4426), paw = this.joint('fingers.R'), at = paw.getWorldPosition(new Vector3()), grip = () => new Mesh(bar(0.013, 0.1, -0.03), wood), make = (...parts: Mesh[]) => { const g = new Group(); g.add(...parts); g.position.copy(at); g.rotation.x = 0.5; this.tools.push(g); return g; };
    const all: [Group, Object3D][] = [[hat, head], [make(grip(), new Mesh(new BoxGeometry(0.006, 0.045, 0.17).translate(0, -0.01, 0.1), steel)), paw], [make(new Mesh(bar(0.024, 0.07, 0.03), plain(0xf0f0ea, 0.4)), new Mesh(bar(0.025, 0.018, 0.072), steel)), paw], [make(grip(), new Mesh(bar(0.007, 0.2, 0.09), steel), new Mesh(new BoxGeometry(0.075, 0.005, 0.085).translate(0, 0, 0.22), steel)), paw]];
    for (const [o, on] of all) { o.updateMatrix(); o.applyMatrix4(on.matrixWorld.clone().invert()); on.add(o); o.traverse((m) => { m.castShadow = m.receiveShadow = true; }); }
  }
  paw(out: Vector3) { return this.arms[1]!.end.getWorldPosition(out); }
  /** Between its front teeth. */ mouth(out: Vector3) { const j = this.jaw.getWorldPosition(rim); this.tongue.getWorldPosition(out); return out.addScaledVector(rim.subVectors(out, j), 0.9); }
  work(now: Meal, truck: Vector3, stare: boolean, time: number, seconds: number) {
    this.time = time; const { left, right, aim, root } = this, { task, done } = now; root.position.set(now.x, y + 0.03, now.z); root.rotation.y = now.yaw; let hold = 1, tilt = Math.sin(time * 2.1) * 0.03, turn = 0; const points = paws.set(0, -0.55, -0.83);
    if (task === 'fetch') { const dip = bump(done / 0.8); aim.copy(FISH.crate); right.copy(FISH.crate).setY(FISH.crate.y + 0.06 + (1 - dip) * 0.5); left.set(CRATE.x - 0.36, y + CRATE.high + 0.06, CRATE.z + 0.25); tilt += dip * 0.28; }
    else if (task === 'prepare') {
      // Chop, chop, chop along the fish, and then salt from high up.
      const cut = now.holds === 'knife', along = (done - 0.14) / 0.41; aim.copy(FISH.board); left.copy(FISH.board).add(rim.set(-0.2, 0.05, 0.06)); right.copy(FISH.board).add(cut ? rim.set(0.2 - along * 0.26, 0.1 + wave(time * 11) * 0.16, 0.06) : rim.set(Math.sin(time * 3) * 0.12, 0.42 + Math.abs(Math.sin(time * 10)) * 0.07, 0.05)); tilt += cut ? 0.14 : 0;
    } else if (task === 'grill') {
      const toss = bump((done - 0.47) / 0.1); aim.set(EGG[0], y + 0.9 + toss * 0.6, EGG[2]); left.set(EGG[0] - 0.55, y + 0.9, EGG[2] + 0.24); right.set(EGG[0] - 0.02 + Math.sin(time * 1.3) * 0.1, y + 1.12 + Math.abs(Math.sin(time * 1.7)) * 0.08 + toss * 0.25, EGG[2] + 0.42); turn = Math.sin(time * 0.9) * 0.06; if (!toss && done > 0.6 && done < 0.8) aim.copy(truck);
    } else if (task === 'serve') { const proud = bump((done - 0.4) / 0.55); aim.copy(proud > 0.1 ? truck : plate(now.served)); const high = y + 1.05 + proud * 1.05; left.set(TABLE.x - 0.4 - proud * 0.15, high, TABLE.z + 0.55); right.set(TABLE.x + 0.45 + proud * 0.1, high, TABLE.z + 0.5); points.set(0, -0.55 + proud * 1.5, -0.83 + proud * 0.5).normalize(); tilt -= proud * 0.1; turn = Math.sin(time * 6) * 0.08 * proud; }
    else { hold = 0; aim.set(now.x + Math.sin(now.yaw) * 6, y + 0.9 + now.up * 0.6, now.z + Math.cos(now.yaw) * 6); tilt = 0; }
    if (stare && task !== 'walk') aim.copy(truck); this.hold = damp(this.hold, hold, 7, seconds); this.pose({ tilt, turn, aim, left, right, points, hold: this.hold, up: now.up, way: now.way, speed: now.speed }, seconds);
  }
}
/** One that helps the cook. It faces the office, so that its face is seen from the roof. */
class Helper extends Chef {
  /** Seconds since it last moved. */ late = 0; private readonly job: Job; private readonly to = new Vector3(); private readonly a = new Vector3(); private readonly b = new Vector3();
  constructor(model: Model, job: Job, size: number) { super(model, size); this.job = job; const [x, z] = HELPERS[job]; this.root.position.set(x, y + 0.03, z); this.tools.forEach((t, n) => { t.visible = n === (job === 'cut' ? 0 : 3); }); }
  protected override dress() {
    super.dress(); const slice = this.tools[2]!, ladle = new Group().copy(slice, false), steel = plain(0xb9bec2, 0.35, 1); ladle.add(new Mesh(bar(0.009, 0.36, 0.12), plain(0x6a4426)), new Mesh(new SphereGeometry(0.045, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(0, 0.01, 0.33), steel)); ladle.traverse((m) => { m.castShadow = true; }); slice.parent!.add(ladle); this.tools.push(ladle);
  }
  assist(truck: Vector3, stare: boolean, time: number, seconds: number) {
    const { job, to, a, b } = this, { works, up } = help(job, time); this.time = time + (job === 'cut' ? 1.7 : 3.9); const t = this.time;
    if (job === 'cut') { to.copy(CUTS).setY(CUTS.y + up * 0.9); to.z += up * 3; a.copy(CUTS).add(rim.set(0.15, 0.05, -0.03)); b.copy(CUTS).add(rim.set(-0.1 + Math.sin(t * 0.8) * 0.06, 0.1 + wave(t * 13) * 0.13 * works + up * 0.06, -0.04)); }
    else { const round = t * 2.3; to.set(POT.x, y + POT.high + up * 0.35, POT.z); a.set(POT.x + POT.r + 0.05, y + POT.high + 0.02, POT.z - 0.1); b.set(POT.x + Math.cos(round) * 0.09 * works, y + POT.high + 0.24 + up * 0.28, POT.z - 0.17 + Math.sin(round) * 0.08 * works - up * 0.12); }
    if (stare) to.copy(truck); this.pose({ tilt: Math.sin(t * 2.1) * 0.03 + (job === 'cut' ? 0.2 : 0.05) * works, turn: Math.sin(t * 0.7) * 0.05, aim: to, left: a, right: b, points: paws.set(0, -0.6, 0.8) }, seconds);
  }
}
/** The middle of the board with carrots. */ const CUTS = new Vector3(TABLE.x - 0.4, y + TABLE.high + 0.05, TABLE.z - 0.32);
/** What the helpers work with: a small board, carrots, and an iron pot of soup on three legs. */
function kitchen(): Mesh[] {
  const at = (g: BufferGeometry) => g.translate(CUTS.x, CUTS.y - 0.05, CUTS.z), carrot = (x: number, z: number, way: number) => at(new CylinderGeometry(0.008, 0.022, 0.17, 10).rotateX(Math.PI / 2).rotateY(way).translate(x, 0.047, z)), slices = Array.from({ length: 9 }, (_, n) => at(new CylinderGeometry(0.02, 0.02, 0.01, 10).translate(-0.2 + (n % 5) * 0.034, 0.031, 0.02 + Math.floor(n / 5) * 0.045 + (n % 2) * 0.012)));
  const legs = [0, 1, 2].map((n) => { const a = (n / 3) * Math.PI * 2 + 0.5; return new CylinderGeometry(0.014, 0.014, 0.62, 8).translate(POT.x + Math.cos(a) * 0.19, y + 0.31, POT.z + Math.sin(a) * 0.19); }), { r, high } = POT, pot = new LatheGeometry(([[0, -0.28], [r * 0.7, -0.27], [r * 0.98, -0.2], [r, -0.06], [r * 0.95, 0], [r * 0.88, 0], [r * 0.9, -0.1], [0, -0.1]] as const).map(([x, h]) => new Vector2(x, h)), 32).translate(POT.x, y + high, POT.z), iron = plain(0x17191b, 0.55, 0.4); iron.side = DoubleSide;
  const all = [new Mesh(at(new BoxGeometry(0.5, 0.026, 0.27).translate(0, 0.013, 0)), plain(0xc79a5c)), new Mesh(mergeGeometries([carrot(0.1, -0.02, 1.3), carrot(0.19, 0.07, 1.1), ...slices])!, plain(0xf07a12, 0.55)), new Mesh(mergeGeometries([...legs, pot])!, iron), new Mesh(new CylinderGeometry(r * 0.9, r * 0.9, 0.01, 28).translate(POT.x, y + high - 0.05, POT.z), plain(0xd9822b, 0.25))]; for (const m of all) m.castShadow = m.receiveShadow = true; return all;
}
/** Red and white, in knitted ribs: the brightest thing in the yard. */
function knitted() {
  const m = new MeshStandardNodeMaterial({ roughness: 0.95 }), at = attribute<'vec4'>('ribbon', 'vec4') as unknown as Node<'vec4'>, band = smoothstep(0.35, 0.45, at.y.abs()); m.colorNode = mix(vec3(0.95, 0.9, 0.82), vec3(0.85, 0.05, 0.02), band).mul(sin(at.y.mul(40)).mul(0.08).add(0.95)); m.name = 'scarf'; return m;
}
