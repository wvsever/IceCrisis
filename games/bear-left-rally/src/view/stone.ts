/** What is built of stone at Trollstigen: the arch of the bridge, and the low walls beside the road. */
import { BufferAttribute, BufferGeometry, DoubleSide } from 'three';
import { attribute, float, floor, fract, min, mix, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';
import { LOW, RUN } from '../sim/solid.ts';
import type { Stage } from '../sim/stage.ts';

/** Half the width of the bridge, and how thick the arch is at its crown. */
const HALF = 3.85, CROWN = 1.15;
/** Hewn blocks of grey gneiss in courses. `uv`: metres to the side and along the road. */
export function masonry() {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }), at = attribute('uv', 'vec2') as unknown as Node<'vec2'>, bent = texture(clouds(), vec2(at.y.add(at.x), positionWorld.y).mul(0.13)).z.sub(0.5), row = positionWorld.y.add(bent.mul(0.5)).div(0.36).toVar(), n = floor(row), one = fract(n.mul(0.618)).mul(3.7), along = at.y.add(at.x.mul(0.9)).add(one).add(bent.mul(0.9)).div(fract(n.mul(0.377)).mul(0.7).add(0.45)).toVar(), k = floor(along);
  const edge = min(min(fract(along), fract(along).oneMinus()).mul(0.75), min(fract(row), fract(row).oneMinus()).mul(0.39)), joint = smoothstep(0.0, 0.05, edge.add(texture(clouds(), vec2(at.y.add(at.x), positionWorld.y).mul(2.3)).z.sub(0.5).mul(0.07))), own = fract(n.mul(12.9898).add(k.mul(78.233)).sin().mul(437.58)), grain = texture(clouds(), vec2(at.y.add(at.x), positionWorld.y).mul(0.9)).z, stains = texture(clouds(), vec2(at.y.add(at.x).mul(0.11), positionWorld.y.mul(0.05))).z;
  m.colorNode = mix(vec3(0.075, 0.073, 0.07), mix(vec3(0.15, 0.15, 0.15), vec3(0.25, 0.243, 0.23), own).mul(grain.mul(1.3).add(0.35)), joint).mul(stains.mul(0.9).add(0.5)); m.roughnessNode = float(0.9); return m;
}
type Draw = (from: number, to: number, outline: (s: number) => readonly (readonly [number, number])[]) => BufferGeometry;
/** One arch from rock to rock, filled up to the road. */
export function arch(stage: Stage, a: number, b: number, along: Draw, show: (g: BufferGeometry) => void) {
  const { road, bed, level } = stage, middle = (a + b) / 2, half = (b - a) * 0.4, rise = half * 0.78, foot = (s: number) => Math.min(...[-HALF, 0, HALF].map((q) => { const p = road.pointAt(s, q); return bed.height(p.x, p.z); })) - 1.5;
  const under = (s: number) => { const u = (s - middle) / half, rock = foot(s) - level(s); return Math.abs(u) >= 1 ? Math.min(-CROWN, rock) : Math.min(-CROWN, Math.max(-CROWN - rise * (1 - Math.sqrt(1 - u * u)), rock)); };
  show(along(a - 2, b + 2, (s) => { const y = under(s); return [[-HALF, -0.04], [HALF, -0.04], [HALF, y], [-HALF, y]]; }));
}
/** The low walls, piece by piece where the rules have them: what is seen is what a car hits. A hundred pieces to a mesh. */
export function parapets({ solid, bridges, ground }: Stage): BufferGeometry[] {
  const all = solid.all.filter((o) => o.kind === 'rail').sort((p, q) => Math.sign(p.side) - Math.sign(q.side) || p.s - q.s), out: BufferGeometry[] = [];
  for (let from = 0; from < all.length; from += 100) {
    const at: number[] = [], uv: number[] = [];
    for (const b of all.slice(from, from + 100)) {
      const long = Math.hypot(b.ax, b.az) || 1, tx = b.ax / long, tz = b.az / long, half = long + 0.06, r = Math.max(b.r, LOW.half), on = bridges.some(([p, q]) => b.s > p && b.s < q), near = bridges.some(([p, q]) => b.s > p - RUN - 1 && b.s < q + RUN + 1);
      const corner = (u: number, v: number, y: number) => { const x = b.x + tx * half * u - tz * r * v, z = b.z + tz * half * u + tx * r * v, mx = b.x + tx * half * u, mz = b.z + tz * half * u; return [x, (near ? ground.height(mx, mz) + LOW.high : b.top + ground.height(mx, mz) - ground.height(b.x, b.z)) + y, z, r * v, b.s + half * u] as const; };
      const face = (...c: (readonly [number, number, number, number, number])[]) => { for (const k of [0, 1, 2, 0, 2, 3]) { const p = c[k]!; at.push(p[0], p[1], p[2]); uv.push(p[3], p[4]); } }, D = on ? -1.05 : -1.7;
      face(corner(-1, -1, 0), corner(1, -1, 0), corner(1, 1, 0), corner(-1, 1, 0)); face(corner(-1, 1, D), corner(-1, 1, 0), corner(1, 1, 0), corner(1, 1, D)); face(corner(1, -1, D), corner(1, -1, 0), corner(-1, -1, 0), corner(-1, -1, D)); face(corner(1, 1, D), corner(1, 1, 0), corner(1, -1, 0), corner(1, -1, D)); face(corner(-1, -1, D), corner(-1, -1, 0), corner(-1, 1, 0), corner(-1, 1, D));
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals(); out.push(g);
  }
  return out;
}
