import { Matrix4, Quaternion, Sphere, Vector3, type Camera, type InstancedMesh, type Mesh, type Object3D, type OrthographicCamera, type PerspectiveCamera } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { Sight } from './light-sight';
import { jointOf, type Piece } from './light-joint';
import type { N } from './tsl';

/** While a level is prepared nothing is left out, so that everything has its programs. */
export const CULL = { off: false, /** What has no program yet is left out of this picture instead of holding up the game. */ later: false, /** What walls hide in this level. */ sight: undefined as Sight | undefined };
const ball = new Sphere();
/** Counts the pictures. Mirrors are drawn in the odd ones and wide shadows in the even ones, so that no picture carries both. */
export const TURN = { n: 0 };
/** Says when a mirror has to be drawn again: every other picture, and at once when the camera jumped or something else changed. A mirror is read through the camera it was drawn with, so it stays in its place in between. */
export class Held {
  private readonly at = new Vector3(Infinity); private readonly way = new Quaternion(); private of = '';
  due(camera: Camera, of: string): boolean {
    if (!CULL.off && this.of === of && TURN.n % 2 === 0 && this.at.distanceTo(camera.position) < 0.8 && this.way.angleTo(camera.quaternion) < 0.25) return false;
    this.at.copy(camera.position); this.way.copy(camera.quaternion); this.of = of; return true;
  }
  /** Says again what was drawn, after `drop`. */
  keep(of: string) { this.of = of; }
  /** What was drawn is gone. */
  drop() { this.of = ''; }
}

/** The ball around a thing, if three.js knows it: many copies in one have a ball of their own, and what is never culled may be anywhere. */
function around(object: Object3D): Sphere | undefined {
  const own = (object as InstancedMesh).isInstancedMesh ? (object as InstancedMesh).boundingSphere : (object as Mesh).geometry?.boundingSphere;
  return own && Number.isFinite(own.radius) && own.radius > 0 ? ball.copy(own).applyMatrix4(object.matrixWorld) : undefined;
}
/** Half the size of a thing as a part of half the height of the picture. */
function share(object: Object3D, camera: Camera): number {
  return !object.frustumCulled || !around(object) ? Infinity : part(ball, camera);
}
function part(ball: Sphere, camera: Camera): number {
  if ((camera as OrthographicCamera).isOrthographicCamera) return ball.radius / (camera as OrthographicCamera).top;
  const e = camera.matrixWorld.elements, away = Math.sqrt((ball.center.x - e[12]!) ** 2 + (ball.center.y - e[13]!) ** 2 + (ball.center.z - e[14]!) ** 2) - ball.radius;
  return away <= 0 ? Infinity : (ball.radius / away) * (camera as PerspectiveCamera).projectionMatrix.elements[5]!;
}
/** How many metres half the height of the picture is at the near side of a ball. */
function off(ball: Sphere, camera: Camera): number { const a = part(ball, camera); return a === Infinity ? 0 : ball.radius / a; }
/** Whether something reaches below a height. What moves by its bones may. */
export function dips(object: Object3D, high: number): boolean {
  return !!(object as { isSkinnedMesh?: boolean }).isSkinnedMesh || !around(object) || ball.center.y - ball.radius < high + 0.1;
}
/** The views of this picture: the same camera often draws more than once, and nothing moves in between. */
interface Look { n: number; /** Its place among them. */ slot: number; world: Matrix4; lens: Matrix4; real: Camera | undefined; sight: ((o: Object3D | Piece) => boolean) | undefined; seen: Map<Object3D, boolean> }
const looks: Look[] = []; let turn = -1, last = 0;
function lookOf(camera: Camera, real: Camera | undefined): Look {
  if (turn !== TURN.n) { turn = TURN.n; looks.length = 0; }
  let look = looks.find((l) => l.real === real && l.world.equals(camera.matrixWorld) && l.lens.equals(camera.projectionMatrix)); if (look) return look;
  looks.push(look = { n: ++last, slot: looks.length, world: camera.matrixWorld.clone(), lens: camera.projectionMatrix.clone(), real, sight: CULL.sight?.from(camera, real), seen: new Map() }); return look;
}
/** Whether walls leave something of a thing in sight. */
function sees({ sight, seen }: Look, o: Object3D): boolean { if (!sight) return true; let is = seen.get(o); if (is === undefined) seen.set(o, is = sight(o)); return is; }
/** Half a point of a picture of 1080 rows. */
export const FINE = 0.0009;
/** Draws something without what would be smaller than `least` in it, as a part of half its height. `only`: what may be drawn at all. `real`: for a mirror, the camera that looks into it. `fine`: how far simpler shapes may be off, as a part of half its height. */
export function without(renderer: WebGPURenderer, least: number, draw: () => void, only?: (o: Object3D) => boolean, real?: Camera, fine = FINE) {
  const usual = renderer.getRenderObjectFunction(); let look: Look | undefined;
  renderer.setRenderObjectFunction((object: Object3D, scene: N, camera: Camera, ...rest: N[]) => {
    const joint = jointOf(object), flat = (camera as OrthographicCamera).isOrthographicCamera;
    if (!CULL.off && !flat) look ??= lookOf(camera, real);
    if (joint) { if (joint.pick(camera, { look: look?.n, slot: look?.slot, turn, sees: look?.sight, metres: (ball) => off(ball, camera), least, fine, only }, CULL.off)) (renderer.renderObject as N)(object, scene, camera, ...rest); return; }
    if ((CULL.off || share(object, camera) >= least && (!look || sees(look, object))) && (!only || only(object))) (renderer.renderObject as N)(object, scene, camera, ...rest);
  });
  try { draw(); } finally { renderer.setRenderObjectFunction(usual as N); }
}
