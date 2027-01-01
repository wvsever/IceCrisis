/** Ice, snow and rock: coloured, roughened and tilted from the position in the world. */
import { Color, DoubleSide, type Texture } from 'three';
import { MeshSSSNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  float, length, materialReference, max, positionGeometry, positionLocal, positionWorld, referenceAttribute, vec3, vec4,
} from 'three/tsl';
import { frozen } from './frozen.ts';

type Vec3 = Node<'vec3'>;
/** The water at a place in the world with `room` metres to the ice: its height, and how it slopes along x and z. */
export type Lift = (at: Node<'vec2'>, room: Node<'float'>) => Vec3;
/** Another surface in place of ice, such as the rock of `land/rocks.ts`. It gets the values of the material. */
export interface Rock { snow: Node<'float'>; rough: Node<'float'>; bands: Node<'float'>; deep: Vec3; light: Vec3 }
export type RockSurface = (own: Rock) => { colorNode: Node; roughnessNode: Node; normalNode: Node; emissiveNode: Node | null };
export interface Look {
  snow?: number; deep?: number; light?: number; glow?: number;
  /** Least roughness where there is no snow. */
  rough?: number;
  /** Below 1 for things far away and large. */
  scale?: number;
  /** Loose ice that these waves lift: only for an InstancedMesh. */
  floats?: Lift;
  /** One piece that moves about and has the size of its shape: the pattern stays on it. */
  drifts?: boolean;
  /** Ground without snow where the attribute `bare` is above zero. */
  bare?: boolean;
  /** The ice of a glacier in layers, which needs the attribute `deep`, see `frozen`; or a surface of rock. */
  geology?: 'glacier' | RockSurface;
  /** Only for rock: how strongly it is banded, 1 for gneiss and near 0 for basalt. */
  bands?: number;
}

/** A number or colour of the material that is being drawn: what `userData.ice` holds. It is not part of the program. */
const own = <T extends 'float' | 'color'>(name: string, type: T) => materialReference(`userData.ice.${name}`, type) as unknown as Node<T extends 'color' ? 'vec3' : 'float'>;

/** Ice on the waves. The three.js instancing has already put `positionLocal` in the mesh, so the lift goes along the upright of the instance. Shadows use it too. */
const lifted = (height: Lift) => {
  const matrix = referenceAttribute('instanceMatrix', 'mat4') as unknown as Node<'mat4'>;
  const upright = matrix.mul(vec4(0, 1, 0, 0)).xyz, origin = matrix.mul(vec4(0, 0, 0, 1)).xyz;
  // An instance without size is hidden; it has to stay a single point.
  return positionLocal.add(upright.div(max(length(upright), 1e-6)).mul(height(origin.xz, float(1.2)).x));
};
/** One node, and a number to tell them apart, for each kind of waves. */
const lifts = new Map<Lift, { at: Vec3; no: number }>();
const liftOf = (height: Lift) => { let l = lifts.get(height); if (!l) lifts.set(height, l = { at: lifted(height), no: lifts.size }); return l; };

const rocks = new Map<RockSurface, number>();
const rockOf = (r: RockSurface) => { let n = rocks.get(r); if (n === undefined) rocks.set(r, n = rocks.size); return n; };

/** The nodes of one kind of ice. All materials of that kind use the same ones, and so the same programs. */
function surface({ floats, bare, geology, drifts }: Look) {
  const uSnow = own('snow', 'float'), uGlow = own('glow', 'float'), uRough = own('rough', 'float'), uScale = own('scale', 'float'), uDeep = own('deep', 'color'), uLight = own('light', 'color');
  if (typeof geology === 'function') return { ...geology({ snow: uSnow, rough: uRough, bands: own('bands', 'float'), deep: uDeep, light: uLight }), positionNode: floats ? liftOf(floats).at : null };
  return { ...frozen({ snow: uSnow, glow: uGlow, rough: uRough, scale: uScale, deep: uDeep, light: uLight }, geology === 'glacier', bare ?? false, drifts ? vec3(positionGeometry.x, positionWorld.y, positionGeometry.z) : undefined), positionNode: floats ? liftOf(floats).at : null };
}

const kinds = new WeakMap<Texture, Map<string, ReturnType<typeof surface>>>();

/** Ice where it is steep, snow where it is flat, from the position in the world; needs no texture coordinates. */
export function iceMaterial(noise: Texture, look: Look = {}): MeshStandardNodeMaterial {
  let all = kinds.get(noise); if (!all) kinds.set(noise, all = new Map());
  const kind = `${look.floats ? liftOf(look.floats).no : false} ${look.drifts ?? false} ${look.bare ?? false} ${typeof look.geology === 'function' ? rockOf(look.geology) : look.geology ?? 'ice'}`;
  let nodes = all.get(kind); if (!nodes) all.set(kind, nodes = surface(look));
  const m = typeof look.geology === 'function'
    ? new MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0 })
    : new MeshSSSNodeMaterial({ roughness: 0.5, metalness: 0, ior: 1.31 });
  m.name = 'ice';
  m.shadowSide = DoubleSide;
  m.userData.ice = { snow: look.snow ?? 1, glow: look.glow ?? 0.05, rough: look.rough ?? 0.24, bands: look.bands ?? 1, scale: look.scale ?? 1, deep: new Color(look.deep ?? 0x1c5f86), light: new Color(look.light ?? 0xa9d8e6) };
  return Object.assign(m, nodes);
}
