/** The viewpoint that hangs out over the slope: a deck of planks on a frame of rusted steel, with a railing of wire mesh and a bench of slats that rises like a wave. Where it lies and how high was measured; its parts follow photographs. */
import { BoxGeometry, CatmullRomCurve3, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry, type Material } from 'three';
import { float, fract, positionWorld, smoothstep, texture, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';
import { VIEW } from '../sim/scenery.ts';
import type { Stage } from '../sim/stage.ts';

/** Metres between two planks, two posts of the railing, two threads of its mesh and two legs. */
const PLANK = 0.16, POST = 1.8, THREAD = 0.12, LEG = 6;
export function belvedere({ bed }: Stage, deck: readonly (readonly [x: number, z: number, y: number])[]): Group {
  const root = new Group(), line = new CatmullRomCurve3(deck.map(([x, z, y]) => new Vector3(x, y, z))), long = line.getLength(), { half, rail } = VIEW; root.name = 'viewpoint';
  /** A place on it: metres from its free end, to the side and up. */
  const at = (d: number, side: number, up: number) => { const u = Math.max(0, Math.min(1, d / long)), p = line.getPointAt(u), t = line.getTangentAt(u); return { x: p.x - t.z * side, y: p.y + up, z: p.z + t.x * side, turn: Math.atan2(t.x, t.z) }; };
  const wood = new MeshStandardNodeMaterial(), p = positionWorld, grain = texture(clouds(), p.xz.mul(0.9).add(p.y.mul(0.7))).z, own = texture(clouds(), p.xz.mul(0.11)).z; wood.colorNode = vec3(0.3, 0.255, 0.2).mul(grain.mul(0.7).add(0.62)).mul(own.mul(0.5).add(0.75)); wood.roughnessNode = float(0.86);
  const steel = new MeshStandardNodeMaterial({ metalness: 0.25 }), worn = texture(clouds(), p.xz.add(p.y).mul(0.6)).z; steel.colorNode = vec3(0.115, 0.055, 0.032).mul(worn.mul(0.9).add(0.55)); steel.roughnessNode = float(0.8);
  const wire = new MeshStandardMaterial({ color: 0x6f7477, roughness: 0.5, metalness: 0.6 }), snow = new MeshStandardNodeMaterial({ roughness: 0.9 }); snow.colorNode = vec3(0.78, 0.83, 0.88).mul(smoothstep(0, 1, fract(p.y)).mul(0.02).add(0.97));
  const put = (many: number, size: readonly [number, number, number], m: Material, where: (n: number) => { x: number; y: number; z: number; turn: number; tilt?: number; tall?: number }) => { const g: BufferGeometry = new BoxGeometry(...size), o = new InstancedMesh(g, m, many), own = new Matrix4(), part = new Matrix4(); for (let n = 0; n < many; n++) { const q = where(n); own.makeRotationY(q.turn); if (q.tilt) own.multiply(part.makeRotationX(q.tilt)); own.multiply(part.makeScale(1, q.tall ?? 1, 1)); own.setPosition(q.x, q.y, q.z); o.setMatrixAt(n, own); } o.castShadow = o.receiveShadow = true; root.add(o); return o; };
  // Planks across, on two beams of steel and a darker edge all around.
  const planks = Math.floor(long / PLANK); put(planks, [half * 2, 0.045, PLANK - 0.012], wood, (n) => at((n + 0.5) * PLANK, 0, -0.022));
  const pieces = Math.ceil(long / 1.5), step = long / pieces; for (const side of [-half + 0.06, half - 0.06]) put(pieces, [0.1, 0.42, step * 1.03], steel, (n) => at((n + 0.5) * step, side, -0.2)); for (const side of [-half * 0.45, half * 0.45]) put(pieces, [0.16, 0.34, step * 1.03], steel, (n) => at((n + 0.5) * step, side, -0.24));
  // Legs in pairs that lean outwards, down to the rock.
  for (const way of [-1, 1]) { const legs = Array.from({ length: Math.floor((long - 3) / LEG) + 1 }, (_, n) => at(3 + n * LEG, way * half * 0.45, 0)).map((q) => ({ q, foot: bed.height(q.x, q.z) - 0.6 })).filter(({ q, foot }) => q.y - foot > 0.9); if (legs.length) put(legs.length, [0.16, 1, 0.16], steel, (n) => { const { q, foot } = legs[n]!; return { ...q, y: (q.y - 0.3 + foot) / 2, tall: q.y - 0.3 - foot }; }); }
  // The railing along both sides and around the free end.
  const posts = Math.round(long / POST), run = (n: number) => 0.06 + ((long - 0.12) * n) / posts; for (const way of [-1, 1]) {
    put(posts + 1, [0.05, rail, 0.05], steel, (n) => at(run(n), way * (half - 0.05), rail / 2)); put(pieces, [0.09, 0.045, step * 1.02], wood, (n) => at((n + 0.5) * step, way * (half - 0.05), rail));
    const up = Math.floor((rail - 0.1) / THREAD); for (let k = 1; k <= up; k++) put(pieces, [0.007, 0.007, step * 1.02], wire, (n) => at((n + 0.5) * step, way * (half - 0.05), k * THREAD)); const many = Math.floor(long / THREAD); put(many, [0.007, rail - 0.08, 0.007], wire, (n) => at((n + 0.5) * THREAD, way * (half - 0.05), rail / 2));
  }
  const end = at(0.06, 0, 0), across = (w: number, h: number, t: number, y: number, m: Material) => { const o = new Mesh(new BoxGeometry(w, h, t), m); o.position.set(end.x, end.y + y, end.z); o.rotation.y = end.turn; o.castShadow = o.receiveShadow = true; root.add(o); }; across(half * 2, 0.42, 0.1, -0.2, steel); across(half * 2, 0.045, 0.09, rail, wood); for (let k = 1; k * THREAD < rail - 0.05; k++) across(half * 2, 0.007, 0.007, k * THREAD, wire); put(Math.floor((half * 2) / THREAD), [0.007, rail - 0.08, 0.007], wire, (n) => at(0.06, -half + (n + 0.5) * THREAD, rail / 2));
  // The wave: slats along the deck side of the road, flat at its ends, a seat and then a back towards the middle.
  const from = long * 0.3, slats = Math.floor((long * 0.45) / 0.1); for (const [side, low, high] of [[half - 0.5, 0.1, 0.45], [half - 0.95, 0.06, 0.4]] as const) put(slats, [0.5, 0.05, 0.085], wood, (n) => { const u = (n + 0.5) / slats; return at(from + (n + 0.5) * 0.1, side, low + (high - low) * Math.sin(u * Math.PI) ** 2); });
  // Snow that the wind has left in the corner under the railing.
  put(pieces, [0.5, 0.05, step * 1.01], snow, (n) => { const q = at((n + 0.5) * step, -(half - 0.32), 0.02); return { ...q, tall: 0.5 + 1.2 * Math.abs(Math.sin(n * 1.7)) }; });
  return root;
}
