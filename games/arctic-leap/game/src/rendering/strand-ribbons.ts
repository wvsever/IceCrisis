import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry } from 'three';
import { attribute, positionGeometry } from 'three/tsl';
import type { StrandRoot } from './strand-roots';

/** Static rest-space prototype. Only one topology strip is uploaded; the
 * vertex graph expands it into a curved tapered ribbon for each root.
 * This is GPU vertex generation, not a compute pass or skeletal integration. */
export function strandRibbons(roots: readonly StrandRoot[], segments = 4) {
  if (!Number.isInteger(segments) || segments < 2 || segments > 16) throw Error('Invalid ribbon segments');
  const geometry = new InstancedBufferGeometry();
  const positions = [], indices = [];
  for (let i = 0; i <= segments; i++) {
    positions.push(-1, i / segments, 0, 1, i / segments, 0);
    if (i < segments) { const j = i*2; indices.push(j,j+1,j+2,j+1,j+3,j+2); }
  }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  const vectors = (key: 'root' | 'normal' | 'groom' | 'side') => {
    const data = new Float32Array(roots.length * 3);
    roots.forEach((root,i) => root[key].toArray(data, i*3));
    return new InstancedBufferAttribute(data, 3);
  };
  geometry.setAttribute('strandRoot', vectors('root'));
  geometry.setAttribute('strandNormal', vectors('normal'));
  geometry.setAttribute('strandGroom', vectors('groom'));
  geometry.setAttribute('strandSide', vectors('side'));
  const detail = new Float32Array(roots.length*2);
  roots.forEach((root,i) => detail.set([root.halfWidth, Number(root.guard)], i*2));
  geometry.setAttribute('strandDetail', new InstancedBufferAttribute(detail, 2));
  geometry.instanceCount = roots.length;
  const bytes = Object.values(geometry.attributes).reduce((sum,a) => sum + a.array.byteLength, 0) + geometry.index!.array.byteLength;
  return { geometry, capacity: roots.length, segments, logicalBytes: bytes };
}

/** Select a nested stable prefix; no reallocations or new random roots.
 * An eventual AR-11 policy owns distance thresholds and hysteresis. */
export function strandPrefix(ribbons: ReturnType<typeof strandRibbons>, count: number) {
  if (!Number.isInteger(count) || count < 0 || count > ribbons.capacity) throw Error('Invalid strand prefix');
  ribbons.geometry.instanceCount = count;
}

/** For rest-space diagnostic node materials only. An animated consumer must
 * deform both root and frame consistently with the authored skeleton. */
export function strandPositionNode() {
  const root = attribute('strandRoot', 'vec3'), normal = attribute('strandNormal', 'vec3');
  const groom = attribute('strandGroom', 'vec3'), side = attribute('strandSide', 'vec3');
  const detail = attribute('strandDetail', 'vec2'), t = positionGeometry.y;
  // Initially stand off the skin; follow the authored groom at the tip.
  const bow = normal.mul(groom.length().mul(0.5).mul(t).mul(t.oneMinus()));
  const taper = detail.x.mul(t.oneMinus()).mul(positionGeometry.x);
  return root.add(groom.mul(t)).add(bow).add(side.mul(taper));
}
