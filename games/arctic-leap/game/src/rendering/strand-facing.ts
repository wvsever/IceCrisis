import { Vector3 } from 'three';

/** A strand's chord defines a single facing plane for the entire curved
 * strip. Avoid independently twisting each segment around its tangent.
 * At an axial view the projected chord is degenerate; the width shrinks
 * continuously instead of inventing a perpendicular with an arbitrary sign.
 * The centerline and the physical half-width budget are unchanged. */
export const STRAND_AXIS_FADE = 0.02;
export function facingStrandSide(chord: Vector3, toEye: Vector3): Vector3 {
  const a=chord.clone().normalize(), b=toEye.clone().normalize();
  const cross=a.cross(b);
  return cross.divideScalar(Math.max(STRAND_AXIS_FADE,cross.length()));
}

/** Reference position for geometry qualification, not used per frame. */
export function facingStrandPoint(root: Vector3, normal: Vector3, groom: Vector3,
  eye: Vector3, t: number, edge: number, halfWidth: number): Vector3 {
  const side=facingStrandSide(groom,eye.clone().sub(root));
  return root.clone().addScaledVector(groom,t)
    .addScaledVector(normal,groom.length()*0.5*t*(1-t))
    .addScaledVector(side,halfWidth*(1-t)*edge);
}
