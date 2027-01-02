/** Lamps on posts beside a road, with a short arm over it. */
import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { attribute, length, smoothstep, vec3 } from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { TAR, type Stage } from '../sim/stage.ts';

/** `lamps`: where each stands, turned along the road, which lies to its left. `dark`: how much they shine, 0 to 1. */
export function posts(root: Group, lamps: readonly Matrix4[], dark: number) {
  const post = new MeshStandardMaterial({ color: 0xd4d8d9, roughness: 0.5, metalness: 0.3 }), glass = new MeshStandardMaterial({ color: 0xf4f1e6, emissive: 0xffe2b0, emissiveIntensity: 6 * dark });
  // Right of the road is -x for what points along it.
  for (const [g, m] of [[new CylinderGeometry(0.06, 0.1, 8.5, 8).translate(0, 4.25, 0), post], [new CylinderGeometry(0.045, 0.045, 1.6, 6).rotateZ(Math.PI / 2 - 0.12).translate(0.78, 8.52, 0), post], [new BoxGeometry(0.75, 0.12, 0.3).translate(1.6, 8.6, 0), post], [new BoxGeometry(0.6, 0.04, 0.22).translate(1.6, 8.52, 0), glass]] as const) { const o = new InstancedMesh(g, m, lamps.length); lamps.forEach((l, n) => o.setMatrixAt(n, l)); o.castShadow = m === post; o.computeBoundingSphere(); root.add(o); }
}
/** Metres from a lamp up to which its light is seen on the ground, and into how many squares the half of that is cut. */
const POOL = 15, CUT = 9;
/** The lamps that the rules have beside the road, and the warm light below them, which lies on the ground as it is. */
export function lamps({ solid, road, level, ground }: Stage, dark: number): Group {
  const root = new Group(), all = solid.all.filter((b) => b.kind === 'lamp'); root.name = 'lamps'; if (!all.length) return root;
  posts(root, all.map((b) => { const p = road.pointAt(b.s), way = b.side < 0 ? -1 : 1; return new Matrix4().compose(new Vector3(b.x, ground.height(b.x, b.z) - 0.1, b.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(p.tx * way, p.tz * way)), new Vector3(1, 1, 1)); }), dark); if (!dark) return root;
  const at: number[] = [], pool: number[] = [], index: number[] = [], wide = CUT * 2 + 1;
  for (const b of all) { const p = road.pointAt(b.s, b.side - Math.sign(b.side) * 1.6), from = at.length / 3; for (let j = -CUT; j <= CUT; j++) for (let i = -CUT; i <= CUT; i++) { const x = p.x + (i / CUT) * POOL, z = p.z + (j / CUT) * POOL, q = road.locate(x, z), y = ground.height(x, z); at.push(x, (q.far < TAR + 1 ? Math.max(y, level(q.s)) : y) + 0.12, z); pool.push(i / CUT, j / CUT, q.far); } for (let j = 0; j < wide - 1; j++) for (let i = 0; i < wide - 1; i++) { const a = from + j * wide + i; index.push(a, a + wide, a + 1, a + 1, a + wide, a + wide + 1); } }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('pool', new BufferAttribute(new Float32Array(pool), 3)); g.setIndex(index);
  // A lamp at this height: its light falls off with the cube of how slantwise it comes. Snow gives back most of it, asphalt hardly any.
  const m = new MeshBasicNodeMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false }), own = attribute('pool', 'vec3') as unknown as Node<'vec3'>, r = length(own.xy), snow = smoothstep(TAR - 0.05, TAR + 0.25, own.z).mul(0.9).add(0.1), slant = r.mul(r).mul(3.1).add(1); m.colorNode = vec3(1, 0.68, 0.36).mul(0.24 * dark).mul(snow).mul(slant.pow(-1.5)).mul(smoothstep(1, 0.6, r)); m.fog = false; m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1;
  const pools = new Mesh(g, m); pools.renderOrder = 2; root.add(pools); return root;
}
