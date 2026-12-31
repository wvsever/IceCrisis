/** A landscape from outside, made ready to stand around a game: real land up to the horizon, with the sea that reaches it. */
import { Mesh, RingGeometry, type Group, type Material, type Object3D, type PerspectiveCamera } from 'three';

/** Loose ice that a landscape may bring along. */
export type Afloat = 'floe' | 'raft' | 'brash' | 'growler' | 'iceberg';
export interface LandscapeOptions {
  /** The place in the landscape, in metres, that becomes the origin of the game. */ at: readonly [number, number];
  /** Whether floating ice may stand there: never where a player could take it for ice of the game. */ keep?: (kind: Afloat, x: number, z: number, radius: number) => boolean;
  /** Where players look from; decides how fine things are. */ eyes?: readonly (readonly [number, number, number])[]; scale?: number; anisotropy?: number;
}
export interface Landscape { root: Group; dispose(): void; /** What was opened, for the record of a build. */ receipt: { scene: { sceneId: string; revision: string }; lods: unknown; leftOut: number } }
/** Reads the package in the folder `base`. Whoever makes the package provides this function; the game passes it in. */
export type OpenLandscape = (base: string, options: LandscapeOptions) => Promise<Landscape>;

/** How far the landscape goes, in metres. The sky has to lie beyond it. */
export const HORIZON = 13_000;
/** Lets the camera see up to the horizon. */
export function seeFar(camera: PerspectiveCamera) { camera.near = 0.2; camera.far = 16_000; camera.updateProjectionMatrix(); }
/** The land with the sea around it. The near sea of the game covers a square; from `inner` metres on, a coarse ring with the same `water` goes on to the horizon, a little lower so the two do not flicker. */
export function landAndSea(land: Object3D, water: Material, inner = 690): Object3D[] {
  const far = new Mesh(new RingGeometry(inner, HORIZON, 96, 6), water); far.rotation.x = -Math.PI / 2; far.position.y = -0.2; return [land, far];
}
