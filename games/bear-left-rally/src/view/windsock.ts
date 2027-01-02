/** Windsocks along the bridges, as on windy ones in Norway, but closer together so that a driver always has one ahead. They hang in a calm and stand out in a gust, with the same wind that pushes the car. */
import { CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { RAIL, type Stage } from '../sim/stage.ts';
import { windAt, type Blowing } from '../sim/wind.ts';

/** Rings of cloth, the length of one, and the height of the pole over the road, in metres. */
const RINGS = 5, LONG = 0.72, HIGH = 4.6;
/** Farther than this nobody sees one move. */ const SEEN = 400;
interface Sock { x: number; y: number; z: number; s: number; rings: Object3D[]; root: Group }

export class Windsocks {
  readonly root = new Group(); private readonly socks: Sock[] = []; private readonly wind: Blowing;
  constructor(stage: Stage, wind: Blowing) {
    this.wind = wind; const red = new MeshStandardMaterial({ color: 0xe0470f, roughness: 0.8, side: DoubleSide }), white = new MeshStandardMaterial({ color: 0xf1f1ec, roughness: 0.8, side: DoubleSide }), steel = new MeshStandardMaterial({ color: 0x8d9497, roughness: 0.5, metalness: 0.5 }), pole = new CylinderGeometry(0.035, 0.055, HIGH + 1, 8).translate(0, (HIGH - 1) / 2, 0);
    const wide = (n: number) => 0.4 - 0.045 * n, cloth = Array.from({ length: RINGS }, (_, n) => new CylinderGeometry(wide(n), wide(n + 1), LONG, 14, 1, true).translate(0, -LONG / 2, 0)), { bridges, road, level } = stage;
    for (const [a, b] of bridges) { const many = Math.max(1, Math.round((b - a) / 65)); for (let n = 0; n <= many; n++) {
      const s = a + 4 + ((b - a - 8) * n) / many;
      // Outside of the railing where no wheel comes, on the side to which the wind blows, so the cloth is not over the road.
      const q = road.pointAt(s), p = [1, -1].map((way) => road.pointAt(s, way * (RAIL + 0.42))).reduce((k, l) => ((k.x - q.x) * wind.x + (k.z - q.z) * wind.z > (l.x - q.x) * wind.x + (l.z - q.z) * wind.z ? k : l)), y = level(s), stand = new Mesh(pole, steel), root = new Group(), rings: Object3D[] = [];
      stand.position.set(p.x, y, p.z); root.position.set(p.x, y + HIGH - 0.1, p.z); root.rotation.y = Math.atan2(-wind.z, wind.x); let on: Object3D = root;
      // One ring hangs on the other, so the cloth bends.
      cloth.forEach((g, n) => { const ring = new Mesh(g, n % 2 ? white : red); ring.castShadow = true; ring.position.y = n ? -LONG : 0; on.add(ring); rings.push(ring); on = ring; }); stand.castShadow = true; this.root.add(stand, root); this.socks.push({ x: p.x, y, z: p.z, s, rings, root });
    } }
  }
  /** `run`: seconds into the run, `time`: of the picture. */
  update(run: number, time: number, eye: { readonly x: number; readonly z: number }) {
    for (const k of this.socks) {
      const seen = k.root.visible = Math.hypot(k.x - eye.x, k.z - eye.z) < SEEN; if (!seen) continue;
      const up = liftOf(windAt(this.wind, k.x, k.z, k.s, run)), slack = 1 - up;
      // The mouth is held open, the end hangs deepest.
      k.rings.forEach((ring, n) => { ring.rotation.z = (n ? -0.17 * slack : 0.12 + 1.42 * Math.min(1, up + 0.22)) + Math.sin(time * (5 + 7 * up) - n * 1.3 + k.s) * (0.02 + 0.05 * up) * (n ? 1 : 0.5); });
    }
  }
}
/** How far a sock stands out, 0 to 1, in a wind of so many metres a second. */
export const liftOf = (speed: number) => Math.min(1, Math.max(0, speed - 1.5) / 14);
