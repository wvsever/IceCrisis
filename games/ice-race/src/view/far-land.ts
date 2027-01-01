/**
 * The fjord of the Arctic Factory around a course, in a development build and nowhere else: real mountains at their real size and distance, in place of the small ones of the
 * engine that stand near by. They are drawn once from the middle of the course and then worn as a picture, see `Backdrop`. Nobody can get there and no rule knows them.
 */
import { DirectionalLight, Color, Group, Vector3, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import type { Node, WebGPURenderer } from 'three/webgpu';
import { cameraPosition, exp, length, mix, positionWorld, vec4 } from 'three/tsl';
import { openLand } from 'virtual:development-content';
import { Backdrop, paintable } from '../../../../arctic-engine/land/backdrop.ts';
import { seeFar } from '../../../../arctic-engine/land/landscape.ts';
import { DENSITY, horizon, shownOf } from '../../../../arctic-engine/picture/film.ts';
import { NOW, type Light } from '../../../../arctic-engine/sky/light.ts';
import { airAt, hidden } from '../../../../arctic-engine/tsl/haze.ts';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>;
/** Where a build keeps the landscape, seen from the page. */
const CONTENT = 'content/package/';
/** The place in the landscape where the courses lie: on the water where the fjord opens to the sea, with all shores beyond the pack ice. The sea lies to its south. */
const AT = [0, 120] as const;
/** Radians between the open sea and the sun, so its light falls across the walls and not straight onto them. */
const ASIDE = 0.55;
/** From here the land is painted: about as high as the camera behind a boat. */
const EYE = new Vector3(0, 4, 0);

export const IS_WIDE = !!openLand;
/** The sky and the sea have to reach this much further, in metres. */
export const REACH = 13_000, SKY = 20;
export const widen = (camera: PerspectiveCamera) => { if (IS_WIDE) seeFar(camera); };

export interface FarLand { /** The land for one more course. */ stand(): Object3D; /** What the water sees of it, `rough` being how steep its small waves are. */ mirrored(way: Vec3, rough: Float): Node<'vec4'>; receipt: Readonly<Record<string, unknown>> }
/** The air over real distances. The haze of the game is made for a small world; here it only lies on the sea, and hides the foot of the land as it hides the sea before it. */
function through(light: Vec3): Node<'vec4'> {
  const way = positionWorld.sub(cameraPosition).toVar(), far = length(way).toVar(), high = positionWorld.y;
  const clear = hidden(far.mul(0.00016).mul(airAt(high, 1400)), 1.3).oneMinus(), mist = hidden(far.mul(DENSITY).mul(airAt(high, 16))).oneMinus();
  return vec4(shownOf(mix(light, horizon(way.div(far).dot(NOW.sun)), clear.mul(mist).oneMinus())), 1);
}

/** Points along each side of the painted land, for a test that draws in software; 0 is what the game chooses. */
export const PAINTED = { size: 0 };
const made = new Map<Light, Promise<FarLand>>();
/** Opens the land in this light, once for all courses that have it. `like` has the light of the sky already. */
export function farLand(renderer: WebGPURenderer, light: Light, like: Scene): Promise<FarLand> | null {
  if (!openLand) return null;
  let land = made.get(light); if (!land) made.set(light, (land = paint(renderer, light, like))); return land;
}
async function paint(renderer: WebGPURenderer, light: Light, like: Scene): Promise<FarLand> {
  const webgpu = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true, size = PAINTED.size || paintable(renderer);
  const opened = await openLand!(new URL(CONTENT, document.baseURI).href, { at: AT, eyes: [EYE.toArray()], scale: webgpu ? 1 : 2, far: true, keep: (kind, x, z, r) => kind === 'iceberg' && Math.hypot(x, z) - r > 330 });
  if (!opened.far) throw new Error('The landscape has no far land');
  const sun = new DirectionalLight(new Color(...light.colour), light.strength); sun.position.copy(light.sun).multiplyScalar(100);
  const turn = Math.atan2(light.sun.x, light.sun.z) + ASIDE, drop = new Backdrop(renderer, opened.far, EYE, like, sun, null, { size, turn, finish: through }); opened.painted?.();
  return {
    receipt: opened.receipt,
    stand() { const all = new Group(); all.name = 'far land'; all.add(drop.root.clone(true)); return all; },
    mirrored(way, rough) {
      // Points of the picture in one radian, and how many of them the waves smear together.
      const seen = drop.towards(way, rough.mul(size * 1.3).max(1).log2()).toVar(), mist = exp(way.y.max(0).mul(-30)).mul(0.85).add(0.1);
      return vec4(mix(seen.rgb, horizon(way.dot(NOW.sun)), mist).mul(seen.a), seen.a);
    },
  };
}
