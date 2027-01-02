import { SkinnedMesh, type Material, type MeshStandardMaterial, type Object3D, type PerspectiveCamera } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { WebGPURenderer } from 'three/webgpu';
import { comb, Fur, FUR } from '../../../../arctic-engine/creatures/simulated-fur.ts';
import { diffuseBounceVisibility } from '../../../../arctic-engine/tsl/indirect.ts';
import { aroundBones, GameLights, lightOpen, printSun } from './light-shade';
import { diffuseColor, dot, Fn, max, mix, uniform, vec3, type N } from './tsl';

/** 0 to 1: how much of the light around her has come through blue ice. Snow in the caves is tinted the same way (see materials.ts); without it she would look yellow there. */
export const CAVE = uniform(0);
/** Hair stands in the same light as everything else, but nothing is pressed into it, and it has to see to the light from all around by itself. */
class AmongHair extends GameLights {
  override setupLights(builder: N, lightNodes: N[]) {
    printSun.assign(1); super.setupLights(builder, lightNodes);
    builder.context.irradiance.mulAssign(diffuseBounceVisibility(lightOpen, max(diffuseColor.rgb, vec3(0))).mul(1.3)); // As on the baked coat.
  }
}
const AMONG = new AmongHair(), lit = new WeakSet<Material>();
/** Puts a material of the shared coat into the light of this game, and takes some of its yellow out: next to this blue ice and white snow cream looks like butter. All bears share it. */
function light(material: Material) {
  const m = material as N; if (lit.has(material)) return; lit.add(material);
  m.lightsNode = AMONG; m.fur = true; const own = m.colorNode as N; m.colorNode = Fn(() => { const c = own.toVar(); return mix(vec3(dot(c, vec3(0.333))), c, 0.5).mul(mix(vec3(1), vec3(0.84, 0.97, 1.04), CAVE)); })(); m.needsUpdate = true;
}

/** The swinging locks of the engine on a bear of this game. They take the place of its skin and its flat cards of hair while they are drawn: on WebGPU, close by, and not on low graphics. */
export class Locks {
  private readonly fur: Fur; private readonly instead: Object3D[] = [];
  /** `root`: what the model stands in, and `size`: how large it is in there. `reach`: metres from the eye within which the locks are drawn. */
  constructor(root: Object3D, size: number, mine: boolean, private readonly reach: number) {
    let skin!: SkinnedMesh; root.traverse((o) => { if (!(o instanceof SkinnedMesh)) return; const { name } = o.material as MeshStandardMaterial; if (name === 'bear-coat') skin = o; if (name === 'bear-coat' || name === 'bear-fur') this.instead.push(o); });
    const fur = this.fur = new Fur(root, skin, size, mine, true), below = fur.below!; fur.mesh.visible = below.visible = false; below.castShadow = true; below.userData.whereabouts = aroundBones(below as unknown as SkinnedMesh);
    light(fur.mesh.material as Material); light(below.material as Material);
  }
  /** Call it when the bear has its pose, before `combLocks`. */
  update(wet: number, seconds: number, low: boolean) { this.fur.reach = low ? 0 : this.reach; this.fur.setCoatWeather(wet, 9, 0); this.fur.feel(seconds); }
  /** Call it after `combLocks`, which settles whether they are drawn. */
  show() { const on = this.fur.mesh.visible; for (const o of this.instead) o.visible = !on; }
  dispose() { this.fur.dispose(); this.fur.mesh.removeFromParent(); this.fur.below!.removeFromParent(); for (const o of this.instead) o.visible = true; }
}
/** A copy of the bear as it was loaded. The model itself is the bear that is played: while she wears locks her own skin is hidden, and the skin below them hangs beside it. */
export function copyOf(model: Object3D): Object3D {
  const copy = clone(model), below: Object3D[] = []; copy.traverse((o) => { if (o.name === 'bare') below.push(o); else o.visible = true; });
  for (const o of below) o.removeFromParent(); return copy;
}
/** Whether this graphics card can have them. */
export const hasLocks = (renderer: WebGPURenderer): boolean => FUR.on = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
/** Before each picture: moves the locks of all bears. */
export function combLocks(renderer: WebGPURenderer, camera: PerspectiveCamera, time: number, seconds: number, bears: readonly (Locks | null)[]) { comb(renderer, camera, time, seconds); for (const b of bears) b?.show(); }
