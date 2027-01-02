/** A landscape from outside, made ready to stand around a game: real land up to the horizon, with the sea that reaches it. */
import { Mesh, RingGeometry, type Camera, type DirectionalLight, type Group, type Material, type PerspectiveCamera } from 'three';

/** Loose ice that a landscape may bring along. */
export type Afloat = 'floe' | 'raft' | 'brash' | 'growler' | 'iceberg';
/** Converts Factory window luminance to the normalized game lighting convention.
 * The existing isolated scenery preview uses 420 cd/m² as unit lamp luminance.
 * This is a DEV mapping, not a measured exposure calibration. */
export const FACTORY_LAMP_EXPOSURE = 1 / 420;

export interface StructureLighting {
  /** Multiplier of authored window luminance in cd/m²; zero disables emission. */ lampExposure?: number;
  /** Whether verified structure geometry casts shadows in the host scene. */ castShadows?: boolean;
}
export interface StructureReceipt { meshes: number; instances: number; shadowCasters: number; lampExposure: number }

export interface LandscapeOptions {
  /** The place in the landscape, in metres, that becomes the origin of the game. */ at: readonly [number, number];
  /** Whether floating ice may stand there: never where a player could take it for ice of the game. */ keep?: (kind: Afloat, x: number, z: number, radius: number) => boolean;
  /** Where players look from; decides how fine things are. */ eyes?: readonly (readonly [number, number, number])[]; scale?: number; anisotropy?: number;
  /** Optional lighting for Factory structures. An explicit shadows distance limits structure casters too. */ structures?: StructureLighting;
  /** Objects by name that the game wants to hide, show or copy; each comes as its own group in `pieces`. */ pieces?: readonly string[];
  /** Metres from the eyes within which objects cast shadows; none without it. */ shadows?: number;
  /** Gives land and its ice apart, in fine and in few triangles, for a `Backdrop`; a number only takes what lies more than so many metres from the eyes. */ far?: boolean | number; /** Whether an object by this name gets the cheap material, at this level of detail (0 is the finest). */ simple?: (node: string, level: number) => boolean;
  /** Whether an object by this name is drawn after the ground of the game, because that hides most of it. */ late?: (node: string) => boolean;
  /** Whether an object by this name comes without the snow that lies on it, because the game lays its own there. */ swept?: (node: string) => boolean;
  /** Objects change their level of detail along with the camera, as if it stood this many times as far away, and are left out behind it. */ follow?: number | ((node: string) => number);
  /** With `follow`: a layer that only the camera of the shadows sees. Shadows then come from a simpler shape of everything near. */ shade?: number;
}
export interface Landscape { root: Group; /** The objects that were asked for by name, already in `root`. */ pieces?: ReadonlyMap<string, Group>; /** Land that is not in `root`, if it was asked for. */ far?: { fine: Group; coarse: Group } | null; /** Far land has been drawn for good: lets go of the materials and pictures, if nothing else needs them. */ painted?(): void; /** Before each picture, with `follow`. */ look?(camera: Camera, /** Its shadows, already in their place, and the lowest ground: what throws no shadow into the picture is then left out of their map. */ sun?: DirectionalLight, floor?: number): void; /** How bright lamps behind windows are, as a share of candelas; dark without it. */ glow?(much: number): void; dispose(): void; /** What was opened, for the record of a build. */ receipt: { scene: { sceneId: string; revision: string }; lods: unknown; leftOut: number; structures?: StructureReceipt } }
/** Reads the package in the folder `base`. Whoever makes the package provides this function; the game passes it in. */
export type OpenLandscape = (base: string, options: LandscapeOptions) => Promise<Landscape>;

/** How far the landscape goes, in metres. The sky has to lie beyond it. */
export const HORIZON = 13_000;
/** Lets the camera see up to the horizon. */
export function seeFar(camera: PerspectiveCamera) { camera.near = 0.2; camera.far = 16_000; camera.updateProjectionMatrix(); }
/** The sea beyond the square of near sea: from `inner` metres on, a coarse ring with the same `water` goes on to the horizon, a little lower so the two do not flicker. A mirror of the scene has to leave it out, as it leaves out the near sea. */
export function seaBeyond(water: Material, inner = 690): Mesh {
  const far = new Mesh(new RingGeometry(inner, HORIZON, 96, 6), water); far.rotation.x = -Math.PI / 2; far.position.y = -0.2; return far;
}
