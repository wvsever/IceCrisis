/** Broken ice on the shore and in the water: irregular blocks that end in the faces along which ice parts. */
import { BufferAttribute, BufferGeometry } from 'three';
import { creased } from '../../../../arctic-engine/ice/ice-shapes.ts';
import { PIECES } from './broken-ice-data.ts';

const words = (text: string) => { const from = atob(text), b = new Uint8Array(from.length); for (let n = 0; n < b.length; n++) b[n] = from.charCodeAt(n); return b.buffer; };

/** One piece, always the same. A slab is about 1 across; a growler has radius 1, and the water lies at 0. `deep` is how much old, blue ice shows, more towards the foot; below zero, as on a slab, the ice is white with air and not blue in the shade either. */
export function broken(name: keyof typeof PIECES): BufferGeometry {
  const [corners, triangles] = PIECES[name], at = Float32Array.from(new Int16Array(words(corners)), (v) => v / 16384), raw = new BufferGeometry();
  raw.setAttribute('position', new BufferAttribute(at, 3)); raw.setIndex(new BufferAttribute(new Uint16Array(words(triangles)), 1));
  const g = creased(raw, name.startsWith('growler') ? 0.6 : 0.35), p = g.attributes.position!, deep = new Float32Array(p.count); g.computeBoundingBox();
  const { min, max } = g.boundingBox!; for (let n = 0; n < p.count; n++) { const low = 1 - (p.getY(n) - min.y) / (max.y - min.y); deep[n] = name.startsWith('growler') ? 0.4 * low : 0.35 * low - 0.85; }
  g.setAttribute('deep', new BufferAttribute(deep, 1)); return g;
}

/** Small ice that lies low in the water: full of air, so white down to the waterline and not blue in the shade. What looks straight down is never seen and is left out. */
export function floating(g: BufferGeometry): BufferGeometry {
  const from = g.index ? g.toNonIndexed() : g, p = from.attributes.position!, n = from.attributes.normal!, at: number[] = [], way: number[] = [];
  for (let k = 0; k < p.count; k += 3) if (n.getY(k) + n.getY(k + 1) + n.getY(k + 2) > -1.8) for (let c = k; c < k + 3; c++) { at.push(p.getX(c), p.getY(c), p.getZ(c)); way.push(n.getX(c), n.getY(c), n.getZ(c)); }
  const o = new BufferGeometry(); o.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); o.setAttribute('normal', new BufferAttribute(new Float32Array(way), 3)); o.setAttribute('deep', new BufferAttribute(new Float32Array(at.length / 3).fill(-0.85), 1)); return o;
}
