import { directionToWorld, floePose, toLocal, type Course } from '../../simulation/course';
import { edgeInfo, FLOE_SHAPES } from '../../simulation/shapes';
import type { Point } from '../../simulation/math';

/** Cosmetic clearance from the authoritative floe outline, in metres. */
const CLEARANCE = 0.10;
const MAX_REACH = 0.55;

export interface StrokeContact extends Point {
  /** Outward horizontal normal, zero in open water. */
  nx: number;
  nz: number;
}

/**
 * A swimming forepaw can reach past an ice edge. Move its proposed water
 * contact to the nearby exposed side; reject contacts deep inside ice.
 * This is a presentation-only correction, never a support/collision query
 * that can change the bear's movement. Use the event-time floe transforms.
 */
export function strokeWaterContact(course: Course, time: number, x: number, z: number): StrokeContact | null {
  let nearest: { inset: number; nx: number; nz: number } | undefined;
  for (const floe of course.floes) {
    const pose = floePose(floe, time), local = toLocal(pose, x, z);
    const edge = edgeInfo(FLOE_SHAPES[floe.model].outline, local.x, local.z);
    if (edge.inset > MAX_REACH) return null;
    if (edge.inset <= -CLEARANCE || (nearest && edge.inset <= nearest.inset)) continue;
    const out = directionToWorld(pose, -edge.nx, -edge.nz);
    nearest = { inset: edge.inset, nx: out.x, nz: out.z };
  }
  if (!nearest) return { x, z, nx: 0, nz: 0 };
  const shift = nearest.inset + CLEARANCE;
  const contact = { x: x + nearest.nx * shift, z: z + nearest.nz * shift, nx: nearest.nx, nz: nearest.nz };
  // An adjacent floe may cover the projected point. Do not bounce repeatedly
  // between overlapping outlines or create a splash on solid ice.
  for (const floe of course.floes) {
    const local = toLocal(floePose(floe, time), contact.x, contact.z);
    if (edgeInfo(FLOE_SHAPES[floe.model].outline, local.x, local.z).inset >= 0) return null;
  }
  return contact;
}

/** Reflect the horizontal component heading into the nearby ice edge. */
export function outwardStrokeVelocity(contact: StrokeContact, x: number, z: number): Point {
  const inward = Math.min(0, x * contact.nx + z * contact.nz);
  return { x: x - 2 * inward * contact.nx, z: z - 2 * inward * contact.nz };
}
