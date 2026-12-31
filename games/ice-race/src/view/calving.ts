import { BoxGeometry, BufferGeometry, Group, Mesh, Raycaster, Vector3, type Material, type Object3D } from 'three';
import { SPOTS, waterAt, WARNING, type Fall } from '../sim/calving.ts';
import type { Course } from '../sim/track.ts';
import type { Sound } from '../sound.ts';
import { live } from './live.ts';
import { CRUMB, MIST } from './jets.ts';
import type { Spray } from './spray.ts';

/** Breaks up a shape: corners that touch move together, and every face stays flat. */
export function rough(g: BufferGeometry, by: number, seed: number) {
  const p = g.attributes.position!, jitter = (n: number, x: number, y: number, z: number) => { const v = Math.sin(x * 57.3 + y * 131.9 + z * 83.1 + n * 17.7 + seed) * 43758.5453; return (v - Math.floor(v) - 0.5) * 2 * by; };
  for (let n = 0; n < p.count; n++) { const [x, y, z] = [p.getX(n), p.getY(n), p.getZ(n)].map((v) => Math.round(v * 1000) / 1000 + 0) as [number, number, number]; p.setXYZ(n, x + jitter(1, x, y, z), y + jitter(2, x, y, z), z + jitter(3, x, y, z)); }
  const flat = g.toNonIndexed(); flat.computeVertexNormals(); return flat;
}

/** The big block and the pieces around it: place beside it on the wall, up, size, seconds later, how far out it lands. */
const PIECES = [[0, 0, 1, 0, 0], [-2.6, 1.6, 0.5, 0.1, -1.5], [2.7, -0.6, 0.45, 0.06, 1.6], [1.6, 2.8, 0.36, 0.24, -2.4], [-1.7, -2.4, 0.4, 0.02, 2.6], [3.4, 2.2, 0.26, 0.34, 0.6], [-3.6, 0.2, 0.28, 0.28, 1.2]] as const;
const SIZE = [new Vector3(4.6, 6.4, 3.6), new Vector3(3.4, 3.6, 3)], clamp = (v: number) => Math.max(0, Math.min(1, v)), ease = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };

interface Set { root: Group; pieces: Mesh[]; id: number; last: number; from: Vector3 }
/** Blocks that come loose, fall, splash and melt away. Where they are follows from the falls of the rules. */
export class Calving {
  readonly root = new Group();
  private readonly sets: Set[] = [];
  private readonly faces: Vector3[][];
  private readonly spray: Spray; private readonly sound: Sound;

  constructor(walls: readonly Object3D[], ice: Material, spray: Spray, sound: Sound) {
    this.spray = spray; this.sound = sound;
    const block = [3, 8, 21].map((n) => rough(new BoxGeometry(1, 1, 1, 2, 3, 2), 0.13, n));
    // Two falls of each wall can be seen at once.
    for (let n = 0; n < 4; n++) { const root = new Group(), pieces = PIECES.map((_, k) => { const m = new Mesh(block[(k + n) % 3]!, ice); m.castShadow = m.receiveShadow = true; m.rotation.order = 'YXZ'; root.add(m); return m; }); root.visible = false; this.root.add(root); this.sets.push({ root, pieces, id: -1, last: 0, from: new Vector3() }); }
    // Blocks sit where the wall really is at that height.
    const ray = new Raycaster();
    this.faces = SPOTS.map((spots, w) => spots.map((s) => { walls[w]!.updateMatrixWorld(true); ray.set(new Vector3(s.x + s.dx * 4, s.high, s.z + s.dz * 4), new Vector3(-s.dx, 0, -s.dz)); const hit = ray.intersectObject(walls[w]!)[0]; return hit ? hit.point : new Vector3(s.x - s.dx * 9, s.high, s.z - s.dz * 9); }));
  }

  update(falls: readonly Fall[], seconds: number, ear: Vector3) {
    this.sets.forEach((set, n) => {
      const fall = falls.find((f) => !f.big && f.id % 4 === n);
      set.root.visible = !!fall;
      if (!fall) { set.id = -1; return; }
      const { spot, t } = fall, face = this.faces[spot.wall]![SPOTS[spot.wall]!.indexOf(spot)]!, near = clamp(1.15 - Math.hypot(spot.x - ear.x, spot.z - ear.z) / 130);
      if (set.id !== fall.id) { set.id = fall.id; set.last = t; }
      const before = set.last; set.last = t;
      const past = (at: number) => before < at && t >= at && t < at + 0.5;
      if (past(-spot.air - 1.4) || past(-spot.air)) this.sound.far('crack', near);
      if (past(0)) { this.sound.far('calve', near * (spot.wall ? 0.75 : 1)); this.spray.plume(spot.x, spot.z, spot.power); live()?.drop(spot.x, spot.z, 2.6, 7); }
      // Crumbs and powder while it comes loose and falls.
      const loose = t + spot.air;
      if (loose > -1.4 && t < 0.1 && near > 0) {
        const down = loose > 0 ? 4.9 * loose * loose : 0, from = { x: face.x - spot.dz * 3 + spot.dx * 1.5, y: Math.max(0.3, spot.high - down - 1.2), z: face.z + spot.dx * 3 + spot.dz * 1.5, ax: spot.dz * 6, az: -spot.dx * 6, tall: 4, ox: spot.dx * 2, oz: spot.dz * 2 }, many = seconds * (loose > 0 ? 1 : 0.2);
        this.spray.jet({ ...from, kind: CRUMB, count: many * 700, up: -2, loose: 0.8, size: 0.16, life: 1.6 }); this.spray.jet({ ...from, kind: MIST, count: many * 34, up: -1.5, loose: 1, size: 0.8, life: 1.8 });
      }

      const big = SIZE[spot.wall]!, turn = Math.atan2(spot.dx, spot.dz);
      set.pieces.forEach((m, k) => {
        const [aside, up, size, late, out] = PIECES[k]!, high = spot.high + up * (big.y / 6.4), air = Math.sqrt((2 * high) / 9.8), wait = Math.max(0, t + spot.air - late), fly = Math.min(1, wait / air), wet = wait - air;
        const come = ease((t + spot.air + WARNING) / 1.2), shake = wait <= 0 ? ease((t + spot.air + 1.4) / 1.2) * 0.07 : 0, start = -big.z * 0.5 * size * (2 - come * 1.75);
        const x0 = face.x + spot.dx * start + spot.dz * aside, z0 = face.z + spot.dz * start - spot.dx * aside, x1 = spot.x + spot.dx * out + spot.dz * aside * 1.3, z1 = spot.z + spot.dz * out - spot.dx * aside * 1.3;
        let y = high - 4.9 * Math.min(wait, air) ** 2;
        // Down into the water, up again, and rocking until it has fallen apart.
        if (wet > 0) y = waterAt(falls, x1, z1, 9) - 3.4 * big.y / 6.4 * size ** 0.5 * Math.exp(-wet * 1.3) * Math.sin(Math.min(1.57, wet * 5)) * Math.cos(wet * 2.4) - 0.15 * big.y * size;
        const gone = wet > 0 ? 1 - ease((wet - 2.6 - k * 0.12) / 2.6) : 1;
        m.position.set(x0 + (x1 - x0) * fly + Math.sin(t * 61 + k) * shake, y, z0 + (z1 - z0) * fly + Math.sin(t * 53 + k * 2) * shake);
        m.rotation.set(fly * (0.9 + k * 0.35) + (wet > 0 ? Math.sin(wet * 2.1 + k) * 0.22 * Math.exp(-wet * 0.4) : 0), turn + fly * (k - 3) * 0.25, fly * (k % 2 ? 0.7 : -0.35));
        m.scale.copy(big).multiplyScalar(size * Math.max(0.001, gone)); m.visible = gone > 0.01;
      });
    });
  }
}
/** Distance from any place in the channel to the ice, for the swell. */
export const roomAt = ({ bank }: Course, s: number, side: number) => bank(s, side < 0 ? -1 : 1).edge - Math.abs(side);
