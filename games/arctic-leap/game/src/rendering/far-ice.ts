import { BufferAttribute, BufferGeometry } from 'three';
import type { BergKind, FarBerg } from '../world/decoration';
import { FAR_ICE } from './far-ice-data';

/** Two icebergs of each kind; seen mirrored they are two more. */
const KINDS: Record<BergKind, readonly [keyof typeof FAR_ICE, keyof typeof FAR_ICE]> = { table: ['table-a', 'table-b'], peaks: ['peaks-a', 'peaks-b'], wedge: ['wedge-a', 'wedge-b'], dome: ['dome-a', 'dome-b'] };
const bytes = (text: string) => { const from = atob(text), out = new Uint8Array(from.length); for (let n = 0; n < out.length; n++) out[n] = from.charCodeAt(n); return out; };

interface Shape { readonly at: Float32Array; readonly open: Float32Array; readonly crown: Float32Array; readonly index: Uint16Array }
const made = new Map<string, Shape>();
/** Corners from -1 to 1 along X and Z, the top at 1 and the water at 0. `crown` is how high the ice stands around a corner. */
function shape(name: keyof typeof FAR_ICE): Shape {
  let one = made.get(name);
  if (one) return one;
  const [corners, sky, triangles] = FAR_ICE[name], at = Float32Array.from(new Int16Array(bytes(corners).buffer), (v) => v / 16384), open = Float32Array.from(bytes(sky), (v) => v / 255);
  const crown = open.map((_, n) => {
    let high = 0.12;
    for (let m = 0; m < at.length; m += 3) if (Math.hypot(at[m]! - at[n * 3]!, at[m + 2]! - at[n * 3 + 2]!) < 0.16) high = Math.max(high, at[m + 1]!);
    return high;
  });
  made.set(name, one = { at, open, crown, index: new Uint16Array(bytes(triangles).buffer) });
  return one;
}

/** The far icebergs at their places in one geometry. `aLocal`: how open to the sky a corner is, its height in metres, a number of this iceberg, and its height as a share of the ice around it. */
export function farBergGeometry(bergs: readonly FarBerg[]): BufferGeometry {
  const positions: number[] = [], local: number[] = [], index: number[] = [];
  for (const b of bergs) {
    const { at, open, crown, index: corners } = shape(KINDS[b.kind][b.seed & 1]!), side = b.seed & 2 ? -1 : 1, first = positions.length / 3, cos = Math.cos(b.yaw), sin = Math.sin(b.yaw);
    for (let n = 0; n < open.length; n++) {
      const x = at[n * 3]! * side * b.width / 2, y = Math.max(-2, at[n * 3 + 1]! * b.height), z = at[n * 3 + 2]! * b.depth / 2;
      positions.push(b.x + x * cos + z * sin, y, b.z - x * sin + z * cos);
      local.push(open[n]!, y, (b.seed % 1000) / 100, at[n * 3 + 1]! / crown[n]!);
    }
    for (let n = 0; n < corners.length; n += 3) index.push(first + corners[n]!, first + corners[n + (side < 0 ? 2 : 1)]!, first + corners[n + (side < 0 ? 1 : 2)]!);
  }
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(positions), 3)).setIndex(index);
  geometry.setAttribute('aLocal', new BufferAttribute(new Float32Array(local), 4));
  geometry.computeVertexNormals();
  return geometry;
}
