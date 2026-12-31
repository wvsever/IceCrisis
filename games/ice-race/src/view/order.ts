/**
 * What is drawn after what. three.js sorts things by their origin, but the water, the ground and the mountains all have theirs in the middle of the
 * course, so the water was worked out under the land and then painted over. Whatever covers much of the picture and is often hidden comes later here.
 * It goes by material, so it does not matter how many pieces something is cut into. Things you can see through come after all of this, as always.
 */
import type { Material } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

interface RenderItem { groupOrder: number; renderOrder: number; material: Material; z: number; id: number }

/** Houses, boats and all else are 0. */
const LATE = { iceberg: 5, ground: 10, mountain: 40, water: 50, sky: 60 } as const;
const late = new WeakMap<Material, number>(), NAMED: Record<string, number> = { iceberg: LATE.iceberg, 'ice-floe-a': LATE.iceberg, mountain: LATE.mountain };
/** Off, to measure what it gives: `?debug&order=0`. */
export const ORDER = { on: true };
/** Everything with this material is drawn in the place of the ground, the water or the sky. */
export function place<M extends Material>(m: M, as: keyof typeof LATE): M { late.set(m, LATE[as]); return m; }

const of = (m: Material) => (ORDER.on ? late.get(m) ?? NAMED[m.name] ?? 0 : 0);
export function inOrder(renderer: WebGPURenderer) {
  renderer.setOpaqueSort(((a: RenderItem, b: RenderItem) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || of(a.material) - of(b.material) || a.z - b.z || a.id - b.id) as never);
}
/** The dome of the sky has a radius of 700 m, and the camera sees 1500 m far. It has to be behind the furthest mountains when it is drawn last. */
export const SKY_SCALE = (0.97 * 1500) / 700;
