import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, Object3D, Vector3, type PerspectiveCamera,
} from 'three';
import type { AssetLibrary } from '../assets/loader';
import type { Course } from '../simulation/course';
import { lerp, type Vec3 } from '../simulation/math';
import { FLOE_SHAPES } from '../simulation/shapes';
import { placePack } from '../world/pack';
import { decorate, type FarBerg } from '../world/decoration';
import { farBergGeometry } from './far-ice';
import { createPanorama } from './panorama';
import { createBackdrop, type Backdrop } from './backdrop';
import type { NodeScene } from './node-scene';
import { PackIce } from './pack-ice';
import { brokenIce, iceVariant, ICE_VARIANTS } from './brash-ice';
import type { Quality, QualityName } from './quality';
import type { LightProfile } from './light';

/** Quality changes how much is drawn, never where: each level shows the first part of the same lists. */
export const SCENERY: Record<QualityName, { ice: number; pack: number; farBergs: number; columns: number }> = {
  low: { ice: 0.35, pack: 0.35, farBergs: 7, columns: 4096 },
  medium: { ice: 0.65, pack: 0.6, farBergs: 10, columns: 4096 },
  high: { ice: 1, pack: 1, farBergs: 13, columns: 8192 },
};

/** Everything that is only there to be looked at: land, icebergs, broken ice and the finish flag. It never touches the rules. */
export class Scenery {
  readonly group = new Group();
  /** Belongs on the last floe. */
  readonly flag: Object3D;
  /** Too small or too flat to be worth drawing in the water's reflection. */
  readonly unreflected: Object3D[];
  /** The larger icebergs, one object each. */
  readonly icebergs: Object3D[];
  private readonly land: Mesh;
  /** Moves the sea smoke in front of the land. */
  private readonly smoke?: (time: number) => void;
  private readonly ice: ReturnType<typeof brokenIce>[];
  /** Floes out of the player's reach, all around the course. */
  readonly pack: PackIce;
  private readonly slush: ReturnType<typeof slush>;
  private readonly cloth: { mesh: Mesh<BufferGeometry>; rest: Float32Array };
  private readonly nodeCull: InstanceType<NodeScene['SceneryCullCamera']>;

  constructor(course: Course, quality: Quality, assets: AssetLibrary, light: LightProfile, nodes: NodeScene, backdrop?: Backdrop | null) {
    const plan = decorate(course), level = SCENERY[quality.name];
    this.nodeCull = new nodes.SceneryCullCamera();
    const land = backdrop ? createBackdrop(backdrop, light) : createPanorama(plan.horizon, level.columns, light);
    this.land = land;
    const original = land.material;
    if (backdrop) {
      const fjord = nodes.createFjordNodeMaterial(original, light);
      this.land.material = fjord.material;
      this.smoke = fjord.setTime;
    } else this.land.material = nodes.createPanoramaNodeMaterial(original);
    original.dispose(); // Texture stays attached to the new material.
    this.icebergs = plan.nearBergs.map((b) => {
      const berg = assets.create('iceberg');
      berg.position.set(b.x, -0.3, b.z);
      berg.rotation.y = b.yaw;
      berg.scale.set(...b.scale);
      return berg;
    });
    this.slush = slush(this.icebergs, light, nodes);
    const pieces = plan.ice.slice(0, Math.round(plan.ice.length * level.ice));
    this.ice = Array.from({ length: ICE_VARIANTS }, (_, variant) => pieces.filter((p) => iceVariant(p) === variant))
      .flatMap((batch, variant) => batch.length ? [brokenIce(variant, batch, nodes.brashNodeResources(variant))] : []);
    const pack = placePack(course, plan.nearBergs);
    this.pack = new PackIce(pack.slice(0, Math.round(pack.length * level.pack)), nodes.createPackNodeMaterial());
    this.flag = new Group();
    this.cloth = pennant(light);
    this.flag.position.set(plan.flag.x, FLOE_SHAPES[course.floes.at(-1)!.model].top, plan.flag.z);
    this.flag.add(this.cloth.mesh);
    this.unreflected = [this.slush.mesh, this.pack.group, ...this.ice.map((i) => i.mesh)];
    this.group.add(this.land, farBergs(byLooks(plan.farBergs).slice(0, level.farBergs), light, quality.name, nodes), ...this.icebergs, ...this.unreflected);
  }

  /** `time` is game time, so the scenery stands still while the game is paused. */
  update(time: number, bear: Vec3, camera?: PerspectiveCamera) {
    this.land.position.x = bear.x;
    this.land.position.z = bear.z;
    this.slush.setTime(time);
    this.smoke?.(time);
    // Existing CPU compactors consume a WebGL clip-space projection. Adapt
    // only the diagnostic/culling camera, never the actual renderer camera.
    const cull = camera && this.nodeCull.view(camera);
    for (const batch of this.ice) batch.update(time, cull);
    if (cull) this.pack.look(cull);
    wave(this.cloth, time);
  }

  /** Geometry, materials and textures are released with the scene. */
  dispose() { for (const { mesh } of this.ice) mesh.dispose(); this.pack.dispose(); }
}

function geometryOf(positions: number[], index: number[], colors?: number[]): BufferGeometry {
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(positions), 3)).setIndex(index);
  if (colors) geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  return geometry;
}

/** The ones that take up most of the view first, so that a lower graphics level never loses the largest. */
export const byLooks = (bergs: readonly FarBerg[]) => [...bergs].sort((a, b) => (b.width * b.height) / (b.x ** 2 + b.z ** 2) - (a.width * a.height) / (a.x ** 2 + a.z ** 2));

/** Icebergs too far away to need a model. Each has its own mesh, so those out of view are not drawn. */
function farBergs(bergs: readonly FarBerg[], light: LightProfile, quality: QualityName, nodes: NodeScene): Group {
  const group = new Group(), material = nodes.createFarBergNodeMaterial(quality, light);
  for (const b of bergs) group.add(new Mesh(farBergGeometry([b]), material));
  return group;
}

/** Just above flat water; the iceberg models end at their waterline, slightly sunk. */
const WATER = 0.05;

/** Foam and slush around the larger icebergs. The outline is measured on the model, so it fits any of them. */
function slush(icebergs: readonly Object3D[], light: LightProfile, nodes: NodeScene) {
  const positions: number[] = [], out: number[] = [], index: number[] = [], spokes = 72, point = new Vector3(), wide = nodes.BERG_FOOT;
  for (const berg of icebergs) {
    berg.updateMatrixWorld(true);
    const reach = new Float32Array(spokes), { x, z } = berg.position;
    berg.traverse((o) => {
      const { geometry } = o as Partial<Mesh>, position = geometry?.getAttribute('position');
      if (!geometry || !position) return;
      const corners = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position as BufferAttribute, i).applyMatrix4(o.matrixWorld));
      const count = geometry.index?.count ?? position.count, at = (i: number) => corners[geometry.index ? geometry.index.getX(i) : i]!;
      for (let i = 0; i < count; i += 3) {
        // Where this triangle cuts the water.
        const cut: Vector3[] = [];
        for (const [p, q] of [[at(i), at(i + 1)], [at(i + 1), at(i + 2)], [at(i + 2), at(i)]] as const)
          if (p.y > WATER !== q.y > WATER) cut.push(new Vector3().lerpVectors(p, q, (WATER - p.y) / (q.y - p.y)));
        if (cut.length < 2) continue;
        const steps = Math.ceil(cut[0]!.distanceTo(cut[1]!) / 0.3);
        for (let n = 0; n <= steps; n++) {
          point.lerpVectors(cut[0]!, cut[1]!, n / (steps || 1));
          const s = Math.floor(((Math.atan2(point.z - z, point.x - x) / (2 * Math.PI) + 1) % 1) * spokes) % spokes;
          reach[s] = Math.max(reach[s]!, Math.hypot(point.x - x, point.z - z));
        }
      }
    });
    if (reach.some((r) => !r)) continue;
    const first = positions.length / 3;
    for (let s = 0; s < spokes; s++) {
      const a = ((s + 0.5) / spokes) * 2 * Math.PI, smooth = (reach[(s + spokes - 1) % spokes]! + 2 * reach[s]! + reach[(s + 1) % spokes]!) / 4;
      for (const [add, value] of [[-1.2, 0], [0.1, 0], [wide, 1]] as const) { positions.push(x + Math.cos(a) * (smooth + add), 0.03, z + Math.sin(a) * (smooth + add)); out.push(value); }
      const i = first + s * 3, next = first + ((s + 1) % spokes) * 3;
      for (const r of [0, 1]) index.push(i + r, next + r, i + r + 1, i + r + 1, next + r, next + r + 1);
    }
  }
  const geometry = geometryOf(positions, index);
  geometry.setAttribute('aOut', new BufferAttribute(new Float32Array(out), 1));
  const { material, setTime } = nodes.createSlushNodeMaterial(light);
  const mesh = new Mesh(geometry, material);
  // On top of the water.
  mesh.renderOrder = 1;
  return { mesh, setTime };
}

const CLOTH = { across: 14, down: 4, length: 0.95, height: 0.5, top: 2.32 };

/** A bamboo pole and a worn expedition pennant: orange with a dark band, unlike any of the landing colours. */
function pennant(light: LightProfile): { mesh: Mesh<BufferGeometry>; rest: Float32Array } {
  const positions: number[] = [], colors: number[] = [], index: number[] = [], tint = new Color(), { across, down, length, height, top } = CLOTH;
  for (let i = 0; i <= across; i++) for (let j = 0; j <= down; j++) {
    const u = i / across, v = j / down;
    // Tapers towards a shallow swallowtail.
    positions.push(0.02 + length * u * (1 - 0.16 * u ** 8 * (1 - Math.abs(2 * v - 1))), top - height * lerp(v, 0.5 + (v - 0.5) * 0.55, u), 0);
    tint.set(u < 0.24 ? 0x16283a : 0xd4560f).multiplyScalar(1 - 0.12 * ((i + j) % 2)).toArray(colors, colors.length);
    if (i && j) { const n = i * (down + 1) + j; index.push(n - down - 2, n - down - 1, n, n, n - 1, n - down - 2); }
  }
  const cloth = positions.length / 3, sides = 7;
  for (const [y, radius] of [[-0.25, 0.026], [1.1, 0.023], [2.45, 0.016]] as const) for (let s = 0; s < sides; s++) {
    const a = (s / sides) * 2 * Math.PI, n = positions.length / 3, next = n - s + ((s + 1) % sides);
    positions.push(Math.cos(a) * radius + 0.012 * y * y, y, Math.sin(a) * radius);
    tint.set(0x6b5236).toArray(colors, colors.length);
    if (y > 0) index.push(n - sides, n, next - sides, next - sides, n, next);
  }
  // The cloth hangs from the pole, which bends a little.
  for (let n = 0; n < cloth; n++) positions[n * 3]! += 0.012 * positions[n * 3 + 1]! ** 2;
  const geometry = geometryOf(positions, index, colors);
  geometry.computeVertexNormals();
  // Moonlight has no red, so by night the finish shines a little by itself, like cloth with reflecting thread.
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: DoubleSide, ...(light.night ? { emissive: 0xd4560f, emissiveIntensity: 1.25 } : {}) }));
  mesh.rotation.z = 0.03;
  return { mesh, rest: new Float32Array(positions) };
}

/** Waves run along the cloth and grow towards its free end; gusts lift and drop it. */
function wave({ mesh, rest }: { mesh: Mesh<BufferGeometry>; rest: Float32Array }, time: number) {
  const position = mesh.geometry.getAttribute('position') as BufferAttribute, gust = 0.75 + 0.25 * Math.sin(time * 0.7) * Math.sin(time * 0.31 + 1);
  for (let n = 0; n < (CLOTH.across + 1) * (CLOTH.down + 1); n++) {
    const u = Math.floor(n / (CLOTH.down + 1)) / CLOTH.across, y = rest[n * 3 + 1]!, sag = (1 - gust) * 0.5 * u * u;
    const flutter = u * (0.11 * Math.sin(u * 7.5 - time * 5.2 + y * 1.6) + 0.045 * Math.sin(u * 14 - time * 8.3 - y * 4));
    position.setXYZ(n, rest[n * 3]! - sag * 0.3 - Math.abs(flutter) * 0.15, y - sag, flutter);
  }
  position.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}
