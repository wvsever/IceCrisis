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
