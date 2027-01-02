/** The walls of ploughed snow, drawn from the numbers of the rules: an upright face that the plough has cut and the sun has pitted, in beds of old snow with dirt between them, and behind its edge a brim that goes over into the snow of the land. */
import { BufferAttribute, BufferGeometry, Group, LOD, Mesh } from 'three';
import { attribute, float, mix, normalWorldGeometry, positionWorld, smoothstep, texture, transformNormalToView, vec2, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';
import { LEAN } from '../sim/snow-walls.ts';
import type { Stage } from '../sim/stage.ts';

/** Metres of wall in one mesh, from where on it is drawn with fewer points, and metres that the brim reaches back. */
const LONG = 48, AFAR = 70, BRIM = 4.6;

/** `wall`: metres along the road, height over the foot, height as a share of the wall, and how high the wall is. */
function surface() {
  const m = new MeshStandardNodeMaterial(), w = attribute('wall', 'vec4') as unknown as Node<'vec4'>, along = w.x, up = w.y, share = w.z, map = clouds(), face = smoothstep(0.75, 0.35, normalWorldGeometry.y).toVar();
  const big = texture(map, vec2(along.mul(0.021), up.mul(0.05))).toVar(), pits = texture(map, vec2(along.mul(0.34), up.mul(0.52))).toVar(), cuts = texture(map, vec2(along.mul(0.9), up.mul(0.07))).toVar(), fine = texture(map, vec2(along.mul(1.7), up.mul(2.1))).toVar(), flat = texture(map, positionWorld.xz.mul(0.21)).toVar();
  // Each bed is the snow of one storm; where it lay open for weeks dust has gathered. The beds lie a little askew and are broken here and there.
  const bed = up.mul(0.55).add(big.z.sub(0.5).mul(0.9)).add(pits.z.sub(0.5).mul(0.12)), layer = texture(map, vec2(along.mul(0.004).add(0.3), bed.mul(0.41))).z.toVar(), line = smoothstep(0.055, 0, bed.mul(1.35).fract().sub(0.5).abs()).mul(smoothstep(0.42, 0.62, big.z.mul(0.5).add(pits.z.mul(0.5)))).toVar();
  const foot = smoothstep(0.75, 0.02, up.add(pits.z.sub(0.5).mul(0.9)).add(fine.z.sub(0.5).mul(0.3))).mul(face).toVar(), hollow = pits.z.sub(0.5).mul(-1.1).add(cuts.z.sub(0.5).mul(-0.9)).mul(face).clamp(-0.2, 0.6).toVar();
  const clean = mix(vec3(0.86, 0.89, 0.92), vec3(0.6, 0.76, 0.89), hollow.add(layer.sub(0.5).mul(1.3).mul(face)).clamp(0, 1)), grey = vec3(0.5, 0.5, 0.49);
  m.colorNode = mix(mix(clean, grey, line.mul(0.5).mul(face).add(smoothstep(0.55, 0.75, flat.z).mul(face.oneMinus()).mul(0.1))), vec3(0.2, 0.175, 0.145), foot.mul(0.8).mul(fine.z.mul(0.8).add(0.5)).min(0.85)).mul(fine.z.mul(0.1).add(0.95));
  m.roughnessNode = float(0.82).sub(smoothstep(0.5, 0.75, pits.z).mul(0.25).mul(face)).add(foot.mul(0.1));
  // Light that has gone through the snow comes out blue: most in the hollows, and near the edge where it is thin.
  m.emissiveNode = vec3(0.012, 0.03, 0.048).mul(hollow.max(0).add(smoothstep(0.7, 1, share).mul(0.4))).mul(face);
  const lean = (t: Node<'vec4'>) => t.xy.mul(2).sub(1.004), p = lean(pits).mul(0.95).add(vec2(lean(cuts).x.mul(0.8), line.mul(0.5))).add(lean(fine).mul(0.3)).toVar(), n = normalWorldGeometry, top = lean(flat).mul(0.25);
  m.normalNode = transformNormalToView(n.sub(vec3(n.z.mul(p.x), p.y, n.x.negate().mul(p.x)).mul(face)).sub(vec3(top.x, 0, top.y).mul(face.oneMinus())).normalize()); return m;
}
/** How far the face stands out from its plane. It stays within a hand of what a car hits. */
const relief = (s: number, y: number, way: number) => 0.2 * (rolling(s * 0.75, y * 1.1 + way * 30, 121) - 0.5) + 0.09 * (rolling(s * 2.4, y * 2.6 + way * 30, 122) - 0.5);

export function snowWalls(stage: Stage): Group {
  const root = new Group(), { road, level, ground } = stage, walls = stage.walls!, m = surface(); root.name = 'snow walls';
  const shape = (from: number, to: number, way: number, every: number, rows: number, back: number): BufferGeometry => {
    const cols = Math.round((to - from) / every) + 1, W = cols + 2, H = rows + back + 1, at = new Float32Array(W * H * 3), wall = new Float32Array(W * H * 4), nor = new Float32Array(W * H * 3);
    for (let i = 0; i < W; i++) {
      const s = Math.max(0, Math.min(road.length, from + (i - 1) * every)), h = walls.high(s, way), face = walls.face(s, way), y0 = level(s);
      for (let j = 0; j < H; j++) {
        // Up the face, over a round edge, and then back to where the land is as high.
        const u = Math.min(1, j / rows), t = Math.max(0, (j - rows) / back), round = Math.min(0.35, h * 0.3), y = u * h, curve = smooth(h - round, h + round * 0.6, y); let side = face + LEAN * y + round * curve * 0.8 + relief(s, y, way) * Math.min(1, h) * (1 - 0.5 * curve) + t * BRIM, up = j ? y - round * 0.35 * curve * (1 - Math.min(1, t * 4)) : -0.45;
        const p = road.pointAt(s, way * side); let high = y0 + up; if (t > 0) { const land = ground.height(p.x, p.z), on = y0 + h + 0.12 * (rolling(s * 0.5, side * 0.6, 123) - 0.5); high = t === 1 ? land - 0.25 : on + (Math.max(land + 0.03, on - 0.5) - on) * smooth(0.45, 0.95, t); } if (!h) { side = face + 0.4; high = y0 - 0.5; const q = road.pointAt(s, way * side); p.x = q.x; p.z = q.z; }
        const n = i * H + j; at.set([p.x, high, p.z], n * 3); wall.set([s + (way > 0 ? 7000 : 0), Math.max(0, up) + t * BRIM, u, h], n * 4);
      }
    }
    for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) { const a = Math.min(W - 1, i + 1) * H + j, b = Math.max(0, i - 1) * H + j, c = i * H + Math.min(H - 1, j + 1), d = i * H + Math.max(0, j - 1), v = (n: number, k: number) => at[n * 3 + k]!, ax = v(a, 0) - v(b, 0), ay = v(a, 1) - v(b, 1), az = v(a, 2) - v(b, 2), bx = v(c, 0) - v(d, 0), by = v(c, 1) - v(d, 1), bz = v(c, 2) - v(d, 2); let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = (Math.hypot(x, y, z) || 1) * -way; x /= l; y /= l; z /= l; nor.set([x, y, z], (i * H + j) * 3); }
    const index: number[] = []; for (let i = 1; i < W - 2; i++) { const s = from + (i - 1) * every; if (!walls.high(s, way) && !walls.high(Math.min(road.length, s + every), way)) continue; for (let j = 0; j < H - 1; j++) { const a = i * H + j, b = a + H; if (way < 0) index.push(a, b, a + 1, a + 1, b, b + 1); else index.push(a, a + 1, b, a + 1, b + 1, b); } }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setAttribute('wall', new BufferAttribute(wall, 4)); g.setIndex(index); return g;
  };
  for (const way of [-1, 1]) for (let s = 0; s < road.length; s += LONG) {
    const to = Math.min(road.length, s + LONG), near = shape(s, to, way, 0.5, 12, 6); if (!near.index!.count) continue; const middle = road.pointAt((s + to) / 2), y = level((s + to) / 2), o = new LOD(); o.position.set(middle.x, y, middle.z);
    for (const [g, from] of [[near, 0], [shape(s, to, way, 2, 4, 3), AFAR]] as const) { const mesh = new Mesh(g.translate(-middle.x, -y, -middle.z), m); mesh.castShadow = mesh.receiveShadow = true; o.addLevel(mesh, from); } root.add(o);
  }
  return root;
}
