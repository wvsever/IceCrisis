import { Box3, Matrix4, Plane, Vector3, type Camera, type InstancedMesh, type Mesh, type Object3D, type PerspectiveCamera } from 'three';
import type { V3 } from '../sim/solid';
import type { Piece } from './light-joint';

/** A room, closed on all sides but for its ways out. */
export interface Cell { name: string; min: V3; max: V3 }
/** An opening between two rooms: a flat box, thin along one axis. `low` is the room on the side where that axis is lower. Everything under the sky is the room `outside`. */
export interface Way { low: string; high: string; min: V3; max: V3 }
/** The walls of a room name the rooms that they close in, as `userData.rooms`: they are seen only from within or through the ways in, but their box alone reaches out. */
/** Rooms, the ways between them, and solid boxes that nobody sees through from outside. The boxes have to lie within what is drawn, and may hold rooms but not the openings into them. */
export interface Plan { cells: Cell[]; ways: Way[]; solid: { min: V3; max: V3 }[]; /** Rooms that no light of the sky ever gets into. */ dark: string[] }

export const OUTSIDE = 'outside';
/** Things a little beyond the wall of a room still belong to it. */
const WALL = 0.7, /** How far beyond its size the box of a thing goes. */ ROUND = 0.05, /** What reaches further out of a room than this may be in one of its openings, or outside. */ SKIN = 0.06, /** Where the eye is this close to an opening, it sees all that lies behind it. */ CLOSE = 0.5;

const spot = new Vector3(), a = new Vector3(), b = new Vector3(), all = new Matrix4();
/** Whether a box lies wholly on the wrong side of one of the planes. */
const beyond = (box: Box3, planes: readonly Plane[]) => { for (const { normal: n, constant } of planes) if (n.x * (n.x > 0 ? box.max.x : box.min.x) + n.y * (n.y > 0 ? box.max.y : box.min.y) + n.z * (n.z > 0 ? box.max.z : box.min.z) + constant < 0) return true; return false; };
/** Whether the straight line from `from` to the point enters the box. */
function stops({ min, max }: Box3, from: Vector3, x: number, y: number, z: number): boolean {
  // Written out for each axis: this is asked tens of thousands of times for a picture.
  let enter = 0, leave = 1, d = x - from.x;
  if (Math.abs(d) < 1e-9) { if (from.x < min.x || from.x > max.x) return false; }
  else { const p = (min.x - from.x) / d, q = (max.x - from.x) / d; enter = Math.max(enter, Math.min(p, q)); leave = Math.min(leave, Math.max(p, q)); if (enter > leave) return false; }
  d = y - from.y;
  if (Math.abs(d) < 1e-9) { if (from.y < min.y || from.y > max.y) return false; }
  else { const p = (min.y - from.y) / d, q = (max.y - from.y) / d; enter = Math.max(enter, Math.min(p, q)); leave = Math.min(leave, Math.max(p, q)); if (enter > leave) return false; }
  d = z - from.z;
  if (Math.abs(d) < 1e-9) { if (from.z < min.z || from.z > max.z) return false; }
  else { const p = (min.z - from.z) / d, q = (max.z - from.z) / d; enter = Math.max(enter, Math.min(p, q)); leave = Math.min(leave, Math.max(p, q)); if (enter > leave) return false; }
  return true;
}
/** What a solid box hides from one place has no dents, so a thing is hidden when all corners of its box are. */
const hides = (solid: Box3, from: Vector3, { min, max }: Box3) => { for (let n = 0; n < 8; n++) if (!stops(solid, from, n & 1 ? max.x : min.x, n & 2 ? max.y : min.y, n & 4 ? max.z : min.z)) return false; return true; };

/**
 * Works out what walls hide, from the rooms of a level and the openings between them. It never leaves out something that can be seen: where it is not sure, it says yes.
 * That saves drawing whole parts of the ship and the ice, in the picture as in mirrors and the shadows of lamps.
 */
export class Sight {
  private readonly rooms: { name: string; box: Box3; wide: Box3; tight: Box3 }[];
  private readonly ways: { axis: 'x' | 'y' | 'z'; box: Box3; low: string; high: string }[];
  private readonly solid: Box3[]; private readonly dark: Set<string>;
  /** The box of each thing in its own space, and in the world for as long as it stays in its place. */
  private readonly boxes = new WeakMap<Object3D | Piece, { own: Box3; world: Box3; at: Matrix4; rooms: string[] }>();
  constructor(plan: Plan) {
    const box = ({ min, max }: { min: V3; max: V3 }) => new Box3(new Vector3(...min), new Vector3(...max));
    this.rooms = plan.cells.map((c) => ({ name: c.name, box: box(c), wide: box(c).expandByScalar(WALL), tight: box(c).expandByScalar(SKIN) })); this.solid = plan.solid.map(box); this.dark = new Set(plan.dark);
    this.ways = plan.ways.map((w) => ({ low: w.low, high: w.high, box: box(w), axis: (['x', 'y', 'z'] as const).find((_, n) => w.min[n] === w.max[n])! }));
  }

  /** The rooms in which a place lies: near a wall more than one. */
  private at(p: Vector3): string[] { const near = this.rooms.filter((r) => r.wide.containsPoint(p)).map((r) => r.name); return this.rooms.some((r) => r.box.containsPoint(p)) ? near : [...near, OUTSIDE]; }
  /** The rooms that a box reaches into. */
  private around(w: Box3): string[] { const rooms = this.rooms.filter((r) => r.wide.intersectsBox(w)).map((r) => r.name); if (!this.rooms.some((r) => r.tight.containsBox(w))) rooms.push(OUTSIDE); return rooms; }
  /** The box of a thing in the world and the rooms it is in. Undefined: it may be anywhere. */
  private of(o: Object3D | Piece) {
    let k = this.boxes.get(o);
    if (!('isObject3D' in o)) { if (!k) { const world = o.box.clone().expandByScalar(ROUND); this.boxes.set(o, k = { own: world, world, at: all, rooms: this.around(world) }); } return k; }
    if (!k) {
      const many = o as InstancedMesh, { geometry } = o as Mesh; if (!o.frustumCulled || (o as { isSkinnedMesh?: boolean }).isSkinnedMesh || !geometry) return undefined;
      const own = new Box3(); if (many.isInstancedMesh) { many.computeBoundingBox(); own.copy(many.boundingBox!); } else if ((geometry as { isInstancedBufferGeometry?: boolean }).isInstancedBufferGeometry) { if (!geometry.boundingSphere) return undefined; geometry.boundingSphere.getBoundingBox(own); } else { if (!geometry.boundingBox) geometry.computeBoundingBox(); own.copy(geometry.boundingBox!); }
      if (own.isEmpty() || !Number.isFinite(own.min.x + own.max.x)) return undefined;
      this.boxes.set(o, k = { own: own.expandByScalar(ROUND), world: new Box3(), at: new Matrix4().makeScale(0, 0, 0), rooms: [] });
    }
    if (!k.at.equals(o.matrixWorld)) { const w = k.world.copy(k.own).applyMatrix4(k.at.copy(o.matrixWorld)); k.rooms = (o.userData.rooms as string[] | undefined) ?? this.around(w); }
    return k;
  }
  /** What the camera can see, as rooms with the planes that bound the view into them. `rooms`: where the view begins, if not where the camera is. */
  private look(camera: Camera, rooms: string[]): Map<string, Plane[][]> {
    const eye = spot.setFromMatrixPosition(camera.matrixWorld).clone(), seen = new Map<string, Plane[][]>(), e = all.multiplyMatrices((camera as PerspectiveCamera).projectionMatrix, camera.matrixWorldInverse).elements;
    const view = ([[0, 1], [0, -1], [1, 1], [1, -1]] as const).map(([r, s]) => { const p = new Plane(); p.setComponents(e[3]! + s * e[r]!, e[7]! + s * e[4 + r]!, e[11]! + s * e[8 + r]!, e[15]! + s * e[12 + r]!); return p; });
    const go = (room: string, planes: Plane[], path: string[]) => {
      const list = seen.get(room); if (list) list.push(planes); else seen.set(room, [planes]);
      for (const w of this.ways) {
        const up = w.low === room, next = up ? w.high : w.high === room ? w.low : undefined; if (!next || path.includes(next) || beyond(w.box, planes)) continue;
        const { axis, box: { min, max } } = w, away = (min[axis] - eye[axis]) * (up ? 1 : -1); if (away < -CLOSE) continue; // Already behind the eye.
        const more = [...planes];
        if (away > CLOSE || w.box.distanceToPoint(eye) > CLOSE) {
          if (away > 0.01) {
            const [u, v] = axis === 'x' ? (['y', 'z'] as const) : axis === 'y' ? (['x', 'z'] as const) : (['x', 'y'] as const), corners = ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([i, j]) => { const c = min.clone(); if (i) c[u] = max[u]; if (j) c[v] = max[v]; return c; }), middle = min.clone().add(max).multiplyScalar(0.5);
            corners.forEach((c, n) => { const p = new Plane().setFromNormalAndCoplanarPoint(new Vector3().crossVectors(a.copy(c).sub(eye), b.copy(corners[(n + 1) % 4]!).sub(eye)).normalize(), eye); more.push(p.distanceToPoint(middle) < 0 ? p.negate() : p); });
          }
          const n = new Vector3(); n[axis] = up ? 1 : -1; more.push(new Plane().setFromNormalAndCoplanarPoint(n, min));
        }
        go(next, more, [...path, next]);
      }
    };
    for (const r of rooms) go(r, view, [r]);
    return seen;
  }
  /** Whether nothing that the camera sees is ever lit by the sun or the moon. */
  gloom(camera: Camera): boolean { return [...this.look(camera, this.at(new Vector3().setFromMatrixPosition(camera.matrixWorld))).keys()].every((r) => this.dark.has(r)); }
  /** Says of each thing whether the camera may see it. `real`: for a mirror, where the eye really is: the view then begins in all rooms that are seen from there. */
  from(camera: Camera, real?: Camera): (o: Object3D | Piece) => boolean {
    const eye = new Vector3().setFromMatrixPosition(camera.matrixWorld), begin = real ? [...this.look(real, this.at(new Vector3().setFromMatrixPosition(real.matrixWorld))).keys()] : this.at(eye);
    const seen = this.look(camera, begin), solid = real || begin.some((r) => r !== OUTSIDE) ? [] : this.solid;
    return (o) => {
      const k = this.of(o); if (!k) return !(o as Object3D).userData.outside || seen.has(OUTSIDE);
      return k.rooms.some((r) => !!seen.get(r)?.some((planes) => !beyond(k.world, planes)) && (r !== OUTSIDE || !solid.some((s) => hides(s, eye, k.world))));
    };
  }
}
