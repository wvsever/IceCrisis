import type { Object3D } from 'three';
import type { Vec3 } from '../simulation/math';
import { ICE_EDGE, type FloeModel } from '../simulation/shapes';
import { ICE_EDGE_SLOTS, type OceanIceEdge } from './ocean-ice-edge';
import type { SubmergedIceSection } from './ocean-optics';
import type { QualityName } from './quality';

/** Rendered floe roots and their canonical model identities, in course order. */
export interface VisualOceanFloe {
  readonly root: Object3D;
  readonly model: FloeModel;
}

export interface OceanFloeSelection {
  readonly edges: readonly OceanIceEdge[];
  readonly section: SubmergedIceSection | null;
  readonly indices: readonly number[];
}

/** Select a bounded number of nearby floes from the already interpolated
 * render transforms, not from a new simulation clock or collision query.
 * The nearest visible edge to the bear's presentation anchor wins; course
 * order breaks exact ties. This is purely cosmetic. No new model geometry.
 */
export function selectOceanFloes(
  floes: readonly VisualOceanFloe[], anchor: Vec3, quality: QualityName,
): OceanFloeSelection {
  const candidates = floes.flatMap(({ root, model }, index) => {
    const { x, z } = root.position, yaw = root.rotation.y;
    if (!root.visible || ![x, z, yaw, anchor.x, anchor.z].every(Number.isFinite)) return [];
    const radius = Math.max(...ICE_EDGE[model]);
    const distance = Math.max(0, Math.hypot(x - anchor.x, z - anchor.z) - radius);
    if (distance >= 55) return [];
    const t = Math.max(0, Math.min(1, (distance - 25) / 30));
    const strength = 1 - t * t * (3 - 2 * t);
    return [{ index, distance, edge: { model, x, z, yaw, strength } }];
  }).sort((a, b) => a.distance - b.distance || a.index - b.index)
    .slice(0, ICE_EDGE_SLOTS[quality]);
  const first = candidates[0]?.edge;
  let section: SubmergedIceSection | null = null;
  if (first && quality !== 'low') {
    // Measured waterline radii along the axes, approximated as a submerged
    // elliptical section. A conservative visual proxy, not actual mesh depth.
    const r = ICE_EDGE[first.model];
    section = { x: first.x, z: first.z, yaw: first.yaw,
      radiusX: (r[0]! + r[16]!) / 2, radiusZ: (r[8]! + r[24]!) / 2,
      depth: 0.35, strength: first.strength * 0.8 };
  }
  return { edges: candidates.map(c => c.edge), indices: candidates.map(c => c.index), section };
}
