/**
 * What stands between the camera and your boat gives way: part of its points are left out, in a fine even grain, so what lies behind shows.
 * Nothing has to be sorted or mixed for that, it costs one sum for each point, and things keep their whole shadow.
 */
import { Mesh, type Material, type Object3D } from 'three';
import type { Node } from 'three/webgpu';
import { attribute, bool, dot, float, fract, length, positionView, screenCoordinate, smoothstep, uniform, vec2 } from 'three/tsl';

/** Off with `?debug&clear=0`, to see what it costs. */
export const CLEAR = { on: true };
type Masked = Material & { maskNode?: unknown; maskShadowNode?: unknown };
/** How much of a thing is there, 0 to 1. All its parts share it. */
export interface Presence { value: number }

const grain = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).mul(0.98).add(0.01);
const there = uniform(1).onObjectUpdate(({ object }) => (object?.userData.there as Presence | undefined)?.value ?? 1) as unknown as Node<'float'>;
const byPart = there.greaterThan(grain), byBoat = attribute<'vec4'>('look', 'vec4').w.greaterThan(grain), byDistance = smoothstep(float(5), float(8), length(positionView)).greaterThan(grain);
const give = (m: Masked, mask: unknown) => { if (CLEAR.on && !m.maskNode) { m.maskNode = mask; m.maskShadowNode = bool(true); } };

/** Lets a boat give way as a whole. Has to be called before it is drawn or prepared for the first time. */
export function yielding(root: Object3D): Presence {
  const all: Presence = { value: 1 };
  root.traverse((o) => { if (!(o instanceof Mesh)) return; o.userData.there = all; for (const m of [o.material].flat() as Masked[]) give(m, byPart); });
  return all;
}
/** For what all boats are made of: each of them gives way by the row that it has in the lists of fleet.ts. */
export const yieldingBoats = (m: Material) => give(m, byBoat);
/** Lets things of the course, such as flags, give way by themselves when the camera comes close. Your own boat is further away than that. */
export const yieldingNear = <T extends Material>(m: T): T => { give(m, byDistance); return m; };
