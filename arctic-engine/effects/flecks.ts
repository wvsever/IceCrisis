/** Many small soft things in the air, drawn in one go. Each is a square that faces the screen, drawn out along the way it moves while the shutter is open. */
import { BufferAttribute, InstancedBufferGeometry, Mesh } from 'three';
import { cameraProjectionMatrix, cameraViewMatrix, clamp, Fn, instanceIndex, length, max, mix, positionGeometry, select, varyingProperty, vec2, vec4, viewportSize } from 'three/tsl';
import { NodeMaterial, type Node } from 'three/webgpu';

export type F = Node<'float'>; export type V2 = Node<'vec2'>; export type V3 = Node<'vec3'>;
export const index = instanceIndex.toFloat() as unknown as F;
/** `run` is the way it goes while the shutter is open, `wide` its width in metres, `alpha` how much it hides. Colours are finished ones. */
export interface Fleck { at: V3; run: V3; wide: F; colour: V3; alpha: F }
export type Flecks = Mesh<InstancedBufferGeometry, NodeMaterial>;
/** How much the lens enlarges. */
const zoom = (cameraProjectionMatrix as unknown as { element(k: number): Node<'vec4'> }).element(1).y as unknown as F;
/** Nothing is thinner than this many pixels: it gets fainter instead, or fine snow would flicker. */
const LEAST = 1.5;
export function flecks(count: number, order: number, make: () => Fleck): Flecks {
  const g = new InstancedBufferGeometry(); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.instanceCount = count;
  const m = new NodeMaterial(); m.transparent = true; m.depthWrite = false; m.fog = false; const look = varyingProperty('vec4', 'vFleck'), place = varyingProperty('vec2', 'vPlace');
  m.vertexNode = Fn(() => {
    const { at, run, wide, colour, alpha } = make(), corner = positionGeometry.xy, clip = (p: V3) => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1))).toVar();
    const a = clip(at.sub(run.mul(0.5)) as unknown as V3), b = clip(at.add(run.mul(0.5)) as unknown as V3), half = viewportSize.mul(0.5).toVar(), pa = a.xy.div(a.w).mul(half).toVar(), pb = b.xy.div(b.w).mul(half).toVar();
    const way = pb.sub(pa).toVar(), long = length(way).toVar(), u = select(long.greaterThan(0.01), way.div(max(long, 0.01)), vec2(1, 0)).toVar();
    const real = wide.mul(zoom).mul(half.y).div(max(b.w, 0.05)).toVar(), drawn = max(real, LEAST).toVar(), r = drawn.mul(0.5).toVar();
    // What is drawn wider or longer than it is hides less in return.
    const faint = real.div(drawn).mul(mix(1, drawn.div(drawn.add(long)), 0.42)).mul(clamp(real.div(drawn).add(0.25), 0, 1)), shown = alpha.mul(faint).toVar(), on = a.w.greaterThan(0.25).and(b.w.greaterThan(0.25)).and(shown.greaterThan(0.004));
    look.assign(vec4(colour, shown)); place.assign(corner);
    const end = select(corner.x.greaterThan(0), pb, pa), p = end.add(u.mul(corner.x).mul(r)).add(vec2(u.y.negate(), u.x).mul(corner.y).mul(r)), w = select(corner.x.greaterThan(0), b, a);
    return select(on, vec4(p.div(half).mul(w.w), w.z, w.w), vec4(0, 0, 2, 1));
  })();
  m.fragmentNode = Fn(() => { const q = place.mul(place).oneMinus().max(0).toVar(), s = q.x.mul(q.y).toVar(); return vec4(look.xyz, look.w.mul(s).mul(s.mul(0.6).add(0.4))); })();
  const mesh: Flecks = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = order; return mesh;
}
