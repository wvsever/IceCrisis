import { Vector4 } from 'three';
import type { Node } from 'three/webgpu';
import { atan, float, Fn, If, int, Loop, mix, uniformArray, vec2, vec3 } from 'three/tsl';
import type { Course } from '../simulation/course';
import { FLOE_MODELS, ICE_EDGE } from '../simulation/shapes';

type Float = Node<'float'>;

/** Distance from the nearest ice edge in x, large when no floe is near and negative inside, and in yz the direction from the middle of that floe.
 * `floes` holds the place of every floe, with the cosine and sine of its turn; the caller moves them. */
export function floeDistanceNode(course: Course, floes: readonly Vector4[]) {
  const places = uniformArray([...floes], 'vec4'), models = uniformArray(course.floes.map((f) => FLOE_MODELS.indexOf(f.model)), 'float');
  const edges = uniformArray(FLOE_MODELS.flatMap((id) => ICE_EDGE[id]), 'float');
  // The types of Three do not know what an element of an array is.
  const place = (i: Node<'int'>) => places.element(i) as unknown as Node<'vec4'>, model = (i: Node<'int'>) => models.element(i) as unknown as Float, rim = (i: Node<'int'>) => edges.element(i) as unknown as Float;
  return Fn(([p]: [Node<'vec2'>]) => {
    const closest = vec3(9, 0, 0).toVar();
    Loop(course.floes.length, ({ i }) => {
      const f = place(i).toVar(), d = p.sub(f.xy).toVar(), r2 = d.dot(d).toVar();
      If(r2.lessThan(30.25), () => {
        const local = vec2(d.x.mul(f.z).sub(d.y.mul(f.w)), d.x.mul(f.w).add(d.y.mul(f.z))).toVar();
        const turn = r2.greaterThan(1e-8).select(atan(local.y, local.x).div(2 * Math.PI).mul(32).add(32), float(32)).toVar();
        const a = int(turn).mod(32).toVar(), first = int(model(i)).mul(32).toVar(), r = r2.sqrt().toVar();
        const edge = r.sub(mix(rim(first.add(a)), rim(first.add(a.add(1).mod(32))), turn.fract())).toVar();
        If(edge.lessThan(closest.x), () => { closest.assign(vec3(edge, d.div(r.max(0.0001)))); });
      });
    });
    return closest;
  });
}
