import { AnimationMixer, BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Quaternion, SkinnedMesh, Sphere, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Forms } from '../bear-forms.ts';
import { breath } from '../breath.ts';
import { Coat, FUR, type Fur } from '../fur.ts';
import type { Models } from '../models.ts';
import { BOARD, TAILS, WOOL, type Own } from './scooter-parts.ts';

const SIZE = 1.75, X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

/** How the bear sits: everything from 0 to 1, but for the turns. */
export interface Ride { /** Flat over the bars, for speed. */ tuck: number; /** Up from the seat, for bumps and jumps. */ rise: number; /** Out to the left, in radians. */ lean: number; /** Where it looks, to the left, in radians. */ turn: number; /** The nose of the scooter against the horizon, so the head stays level. */ pitch: number; /** Something in its mouth, 0 to 1. */ bite: number; /** How hard it speeds up, 1, or brakes, -1. */ brace: number; /** Seconds, for its breath. */ time: number }

interface Bone { o: Object3D; /** As it is in the model at rest. */ local: Quaternion; /** The same, but turned as in the whole model. */ world: Quaternion; /** To the next joint, turned as in the whole model, and how far that is. */ way: Vector3; long: number }
interface Limb { upper: Bone; lower: Bone; end: Bone; tip: Bone; /** Which way its middle joint bends. */ bends: 1 | -1; side: 1 | -1 }

const scarves = new WeakMap<BufferGeometry, BufferGeometry>();
/** A scarf around the neck of the bear, measured on its coat as it stands at rest: from the root of a bone, across its line. For the space of that bone. */
function scarf(coat: SkinnedMesh, neck: Object3D, way: Vector3) {
  const known = scarves.get(coat.geometry); if (known) return known;
  const ROUND = 36, wide = new Float32Array(ROUND), into = neck.matrixWorld.clone().invert().multiply(coat.matrixWorld), v = new Vector3(), up = way.clone(), side = new Vector3(1, 0, 0).transformDirection(neck.matrixWorld.clone().invert()); side.addScaledVector(up, -side.dot(up)).normalize(); const front = side.clone().cross(up);
  const n = coat.geometry.attributes.position!.count, SHIFT = 0.03; for (let k = 0; k < n; k++) { coat.getVertexPosition(k, v).applyMatrix4(into); if (Math.abs(v.dot(up) - SHIFT) > 0.022) continue; const x = v.dot(side), z = v.dot(front), r = Math.hypot(x, z); if (r > 0.3) continue; const a = Math.round((Math.atan2(z, x) / (Math.PI * 2) + 1) * ROUND) % ROUND; wide[a] = Math.max(wide[a]!, r); }
  for (let pass = 0; pass < 3; pass++) { const was = wide.slice(); for (let k = 0; k < ROUND; k++) { const a = was[(k + ROUND - 1) % ROUND]!, b = was[(k + 1) % ROUND]!; wide[k] = was[k] ? Math.max(was[k]! * 0.5 + (a + b) * 0.25, was[k]! * 0.98) : Math.max(a, b); } }
  const S = 72, C = 10, at: number[] = [], ribbon: number[] = [], index: number[] = [];
  for (let i = 0; i <= S; i++) for (let j = 0; j <= C; j++) {
    const t = i / S, a = t * Math.PI * 2, f = t * ROUND, k = Math.floor(f), r = wide[k % ROUND]! * (1 - f + k) + wide[(k + 1) % ROUND]! * (f - k), b = (j / C) * Math.PI * 2;
    // Two turns that lie over one another, in folds.
    const fold = 1 + 0.16 * Math.sin(a * 5 + 1) + 0.1 * Math.sin(a * 9), out = r + 0.004 + (0.016 + 0.005 * Math.cos(b * 2)) * (Math.cos(b) + 0.35) * fold, high = SHIFT + Math.sin(b) * 0.042 * (1 + 0.12 * Math.sin(a * 4)) + 0.008 * Math.sin(a * 3 + 2);
    v.copy(up).multiplyScalar(high).addScaledVector(side, Math.cos(a) * out).addScaledVector(front, Math.sin(a) * out); at.push(v.x, v.y, v.z); ribbon.push(0, Math.sin(b), 0, 0);
    if (i < S && j < C) { const a = i * (C + 1) + j, b = a + C + 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('ribbon', new BufferAttribute(new Float32Array(ribbon), 4)); g.setIndex(index); g.computeVertexNormals();
  // The knot is on the nape: the place that lies highest while the bear stands.
  let top = -Infinity; const knot = new Vector3(); for (let k = 0; k < at.length; k += 3) { v.set(at[k]!, at[k + 1]!, at[k + 2]!); const y = v.clone().applyMatrix4(neck.matrixWorld).y; if (y > top) { top = y; knot.copy(v); } } g.userData.knot = knot;
  scarves.set(coat.geometry, g); return g;
}

const A = new Vector3(), B = new Vector3(), C = new Vector3(), D = new Vector3(), N = new Vector3(), P = new Quaternion(), Q = new Quaternion(), R = new Quaternion(), M = new Matrix4(), M2 = new Matrix4();
/** The turn that brings one pair of directions to another; `n` stands roughly across `d`. */
function basis(m: Matrix4, d: Vector3, n: Vector3) { const e = m.elements; D.copy(n).addScaledVector(d, -n.dot(d)).normalize(); N.crossVectors(d, D); e[0] = d.x; e[1] = d.y; e[2] = d.z; e[4] = D.x; e[5] = D.y; e[6] = D.z; e[8] = N.x; e[9] = N.y; e[10] = N.z; return m; }

/** The approved bear astride the seat. Its arms and legs are worked out anew for each picture, so its paws stay on the bars and the boards whatever it does. */
export class Rider {
  readonly root = new Group();
  private readonly model: Object3D; private readonly bones = new Map<string, Bone>();
  private readonly legs: Limb[]; private readonly arms: Limb[]; private readonly hip = new Vector3();
  private readonly coat: SkinnedMesh; private readonly forms: Forms; private air: ReturnType<typeof breath> | null = null; private readonly hair: Coat | null = null; readonly fur: Fur | null = null; private readonly neck: Object3D; private readonly knot: Vector3; private readonly tails: Mesh; private readonly little: SkinnedMesh[] = [];

  /** Without real fur, only the player's own bear has the fur of the model, as that costs a lot to draw. */
  constructor(bear: Models['bear'], mine: boolean, own: Own) {
    const model = this.model = clone(bear.scene), mixer = new AnimationMixer(model); mixer.clipAction(bear.animations.find((a) => a.name === 'idle')!).play(); mixer.update(0); let coat: SkinnedMesh | null = null;
    model.traverse((o) => {
      if (!(o instanceof SkinnedMesh)) return;
      const m = o.material as MeshStandardMaterial; m.envMapIntensity = 0.7; o.receiveShadow = true; o.castShadow = m.name !== 'bear-fur';
      // It never gets out of this ball, so nobody has to measure it again.
      o.boundingSphere = new Sphere(new Vector3(0, 0.4, 0), 1.3);
      if (m.name === 'bear-fur') { m.alphaTest = 0.4; o.visible = mine && !FUR.on; } else if (m.name === 'bear-coat') coat = o; else { o.castShadow = false; this.little.push(o); }
    });
    this.coat = coat!; if (FUR.on) { this.hair = new Coat(model as Group, SIZE, true, this.root, mine); this.fur = this.hair.locks; if (this.fur) this.fur.dry = true; } this.forms = new Forms(FUR.on ? this.little : [this.coat, ...this.little], SIZE, !!this.fur);
    model.updateMatrixWorld(true);
    const inverse = model.getWorldQuaternion(new Quaternion()).invert(), next: Record<string, string> = { shin: 'foot', thigh: 'shin', foot: 'toes', upperarm: 'forearm', forearm: 'paw', paw: 'fingers', neck1: 'neck2', neck2: 'head' };
    model.traverse((o) => {
      if (!(o as { isBone?: boolean }).isBone) return; const base = o.name.replace(/[LR]$/, ''), child = next[base] && model.getObjectByName(next[base] + o.name.slice(base.length)), way = new Vector3();
      if (child) way.copy(child.getWorldPosition(new Vector3())).sub(o.getWorldPosition(new Vector3())); const long = way.length(); this.bones.set(o.name, { o, local: o.quaternion.clone(), world: o.getWorldQuaternion(new Quaternion()).premultiply(inverse), way: way.normalize(), long: long * SIZE });
    });
    model.worldToLocal(this.bone('pelvis').o.getWorldPosition(this.hip));
    const limb = (names: string[], bends: 1 | -1) => ([['L', 1], ['R', -1]] as const).map(([k, side]): Limb => { const [upper, lower, end, tip] = names.map((n) => this.bone(n + k)); return { upper: upper!, lower: lower!, end: end!, tip: tip!, bends, side }; });
    this.legs = limb(['thigh', 'shin', 'foot', 'toes'], 1); this.arms = limb(['upperarm', 'forearm', 'paw', 'fingers'], -1);
    const neck = this.bone('neck2'), ring = new Mesh(scarf(this.coat, neck.o, neck.o.worldToLocal(this.bone('head').o.getWorldPosition(new Vector3())).normalize()), WOOL); this.neck = neck.o; this.knot = ring.geometry.userData.knot as Vector3; neck.o.add(ring); if (this.fur) this.fur.scarf = { on: neck.o, at: neck.o.worldToLocal(this.bone('head').o.getWorldPosition(new Vector3())).normalize().multiplyScalar(0.03), half: 0.08 };
    this.tails = new Mesh(TAILS, WOOL); this.root.add(this.tails); for (const o of [ring, this.tails]) { o.castShadow = o.receiveShadow = true; o.userData.own = own; }
    model.scale.setScalar(SIZE); this.root.add(model);
  }
  // The loader removes dots from names.
  private bone(name: string) { return this.bones.get(name)!; }

  /** Where a bone is and how it is turned, seen from the scooter. */
  private where(o: Object3D, at: Vector3 | null, q: Quaternion) {
    q.copy(o.quaternion); at?.copy(o.position);
    for (let p = o.parent; p && p !== this.root; p = p.parent) { q.premultiply(p.quaternion); at?.multiply(p.scale).applyQuaternion(p.quaternion).add(p.position); }
  }
  /** Turns a bone so that it stands like `q` seen from the scooter; `above` is how its parent stands. */
  private stand(b: Bone, q: Quaternion, above: Quaternion) { b.o.quaternion.copy(above).invert().multiply(q); }
  /** Points a bone along `d` with its joint lying along `n`, by the smallest change from how it is at rest. */
  private point(b: Bone, d: Vector3, n: Vector3, above: Quaternion, out: Quaternion) {
    basis(M, d, n); basis(M2, b.way, X); out.setFromRotationMatrix(M.multiply(M2.transpose())).multiply(b.world); this.stand(b, out, above);
  }
  /** Bends two bones until the end of the limb is at `goal`; the middle joint goes towards `pole`. Then the end points along `d`, lying along `n`. */
  private reach(l: Limb, goal: Vector3, pole: Vector3, d: Vector3, n: Vector3, curl: number) {
    this.where(l.upper.o.parent!, null, P); this.where(l.upper.o, A, Q);
    const a = l.upper.long, b = l.lower.long; B.subVectors(goal, A); const far = Math.max(Math.abs(a - b) * 1.05, Math.min((a + b) * 0.995, B.length())); B.normalize();
    // Height of the middle joint over the line from end to end.
    const along = (a * a + far * far - b * b) / (2 * far), off = Math.sqrt(Math.max(0, a * a - along * along)), side = C.copy(pole).addScaledVector(B, -pole.dot(B)).normalize(), across = this.across.crossVectors(side, B).multiplyScalar(l.bends).normalize();
    const joint = this.joint.copy(A).addScaledVector(B, along).addScaledVector(side, off), last = this.last.copy(A).addScaledVector(B, far);
    this.point(l.upper, this.dir.subVectors(joint, A).normalize(), across, P, Q); this.point(l.lower, this.dir.subVectors(last, joint).normalize(), across, Q, R); this.point(l.end, d, n, R, Q);
    l.tip.o.quaternion.copy(l.tip.local); if (curl) this.turn(l.tip, Q, n, curl);
  }
  private readonly across = new Vector3(); private readonly joint = new Vector3(); private readonly last = new Vector3(); private readonly dir = new Vector3(); private readonly goal = new Vector3(); private readonly pole = new Vector3(); private readonly line = new Vector3();
  /** Turns a bone around an axis of the scooter; `above` is how its parent stands. */
  private turn(b: Bone, above: Quaternion, axis: Vector3, angle: number) { D.copy(axis).applyQuaternion(R.copy(above).invert()); b.o.quaternion.premultiply(R.setFromAxisAngle(D, angle)); }

  /** `grips`: where the hands go, left and right, and along which line the bars lie there. */
  pose(ride: Ride, grips: readonly { at: Vector3; along: Vector3 }[]) {
    const { tuck, rise, lean, turn, pitch, bite, brace, time } = ride, { model } = this, back = 0.6 - 0.2 * tuck - 0.04 * rise + 0.05 * brace;
    model.quaternion.setFromAxisAngle(X, -back).premultiply(Q.setFromAxisAngle(Z, -lean));
    this.goal.set(lean * 0.3, 1.12 + 0.15 * rise - 0.02 * tuck, -0.75 + 0.14 * rise - 0.13 * tuck);
    model.position.copy(this.hip).multiplyScalar(SIZE).applyQuaternion(model.quaternion).negate().add(this.goal);
    // The back is round: the chest bends forward again.
    const chest = this.bone('chest'); chest.o.quaternion.copy(chest.local); this.where(chest.o.parent!, null, P); this.turn(chest, P, X, 0.22 + 0.06 * tuck - 0.05 * brace + Math.sin(time * 2.6) * 0.012);
    // Both ends of the neck share the way back to level, and the head looks where it goes.
    ([['neck1', 0.35], ['neck2', 0.6], ['head', 1]] as const).forEach(([name, part]) => {
      const b = this.bone(name); this.where(b.o.parent!, null, P); Q.copy(P).multiply(b.local);
      R.setFromAxisAngle(Y, turn).multiply(P.setFromAxisAngle(X, 0.1 - pitch * 0.7 - 0.12 * tuck)).multiply(b.world); Q.slerp(R, part);
      this.where(b.o.parent!, null, P); this.stand(b, Q, P);
    });
    const jaw = this.bone('jaw'); jaw.o.quaternion.copy(jaw.local); if (bite) { this.where(jaw.o.parent!, null, P); this.turn(jaw, P, X, 0.34 * bite); }
    // Its tails fly from the nape, over the fur.
    this.where(this.neck, A, P); this.tails.position.copy(this.knot).multiplyScalar(SIZE).applyQuaternion(P).add(A); if (this.fur) this.tails.position.y += 0.055;
    for (const l of this.legs) {
      // A foot stays on the board and slides back along it before the leg gets too short.
      this.where(l.upper.o, A, Q); const g = this.goal.set(BOARD.x * l.side, BOARD.y + 0.13, -0.44 - 0.1 * tuck), most = (l.upper.long + l.lower.long) * 0.97, room = Math.sqrt(Math.max(0, most * most - (g.x - A.x) ** 2 - (g.y - A.y) ** 2)); g.z = Math.min(g.z, A.z + room);
      this.reach(l, g, this.pole.set(l.side * 0.55, 0.35, 1).normalize(), this.dir2.set(0.16 * l.side, -0.24, 1).normalize(), X, 0);
    }
    this.arms.forEach((l, n) => {
      const g = grips[n]!, d = this.dir2.set(-0.1 * l.side, -0.42, 1).normalize();
      this.reach(l, this.goal.copy(g.at).addScaledVector(d, -0.165).addScaledVector(Y, 0.06), this.pole.set(l.side * 0.75, -0.75, -0.6).normalize(), d, this.line.copy(g.along), 0.75);
    });
  }
  private readonly dir2 = new Vector3();
  /** Between the jaws, in the world. */
  mouth(to: Vector3) { this.bone('jaw').o.getWorldPosition(to); return to.lerp(this.bone('tongue').o.getWorldPosition(A), 3); }
  /** From how far it is seen decides how much of it is drawn. */
  seen(far: number) { this.forms.seen(far); }
  /** Its breath shows in the cold air. */
  breathe(time: number, fast: number) { if (!this.air) { this.air = breath(); this.root.add(this.air.mesh); } this.air.update(this.root.worldToLocal(this.mouth(this.goal)), time, fast); }
  dispose() { this.hair?.dispose(); this.forms.dispose(); }
}
