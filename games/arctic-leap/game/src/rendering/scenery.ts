import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, Object3D, Vector3, type PerspectiveCamera,
} from 'three';
import type { AssetLibrary } from '../assets/loader';
import type { Course } from '../simulation/course';
import { clamp, createRandom, lerp, type Vec3 } from '../simulation/math';
import { FLOE_SHAPES } from '../simulation/shapes';
import { placePack } from '../world/pack';
import { decorate, type FarBerg } from '../world/decoration';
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

/** Corners around a far iceberg and rings from its foot to its top; one more corner closes each ring and one is the middle of the top. */
export const FAR_BERG = { spokes: 90, rings: 10 } as const;

/** Four families of outline, and no two alike. Only drawn: no rule of the game reads these shapes. */
export function farBergGeometry(bergs: readonly FarBerg[]): BufferGeometry {
  const positions: number[] = [], local: number[] = [], index: number[] = [], { spokes } = FAR_BERG;
  for (const b of bergs) {
    const random = createRandom(b.seed), between = (lo: number, hi: number) => lo + (hi - lo) * random(), first = positions.length / 3;
    const table = b.kind === 'table', waves = Array.from({ length: 6 }, (_, i) => [i + 2, (0.13 / (i + 1.5)) * (0.4 + random()), random() * 7] as const);
    // Tabular ice breaks from a shelf with relatively straight faces and rounded corners;
    // weathered and overturned bergs retain a rounder, irregular footprint.
    const outline = (angle: number) => {
      const exponent = table ? 3.4 : 2;
      const shape = (Math.abs(Math.cos(angle)) ** exponent + Math.abs(Math.sin(angle)) ** exponent) ** (-1 / exponent);
      return shape * (1 + waves.reduce((sum, [n, h, p]) => sum + h * Math.sin(n * angle + p), 0));
    };
    // The wall is a row of blocks that broke off apart from each other. Each stands forward or back and leans in its own way.
    // Many have lost their top, which leaves a floor 'floor' wide with a short cliff behind it.
    // Its ledge lies at 'step' of the height, with the wall above it further in by 'back'.
    interface Block { readonly out: number; readonly drop: number; readonly lean: number; readonly step: number; readonly back: number; readonly floor: number }
    const block = (): Block => ({ out: between(-0.05, 0.05), drop: random() < (table ? 0.35 : 0.5) ? between(0.1, table ? 0.26 : 0.32) : between(0, 0.04), lean: between(0.4, 1.5), step: between(0.25, 0.75), back: random() < 0.25 ? between(0.05, 0.12) : 0, floor: between(0.08, 0.28) });
    const blocks: Block[] = [];
    while (blocks.length < spokes) { const one = block(), wide = 3 + Math.floor(random() * 8); for (let i = 0; i < wide; i++) blocks.push(one); }
    // Where a large piece fell, a low shelf is left in front of a wall further in. A gully between two blocks is two corners wide.
    for (let n = 2; n > 0; n--) {
      const from = Math.floor(random() * spokes), wide = 6 + Math.floor(random() * 7), fallen: Block = { out: 0.02, drop: between(0, 0.2), lean: 0.5, floor: 0.1, step: between(0.2, 0.5), back: between(0.14, 0.26) };
      for (let i = 0; i < wide; i++) blocks[(from + i) % spokes] = fallen;
    }
    for (let n = 5; n > 0; n--) { const at = Math.floor(random() * spokes); const gully = { ...blocks[at]!, out: blocks[at]!.out - between(0.06, 0.13), drop: blocks[at]!.drop + between(0.12, 0.3), back: 0, floor: between(0.1, 0.2) }; blocks[at] = blocks[(at + 1) % spokes] = gully; }
    // Within a block the wall still turns a little, or a wide one would be a smooth curve.
    const facets: number[] = [];
    while (facets.length < spokes) { const turn = between(-0.026, 0.026), wide = 2 + Math.floor(random() * 3); for (let i = 0; i < wide; i++) facets.push(turn); }
    const peaks = Array.from({ length: b.kind === 'peaks' ? 5 : 2 }, (_, i) => ({ x: between(-0.6, 0.6), z: between(-0.45, 0.45), high: i ? between(0.45, 0.85) : 1, wide: between(0.17, 0.38) }));
    // Along a fault the ice on one side has sunk, which leaves a terrace across the whole top.
    const faults = Array.from({ length: table ? 2 : 3 }, () => { const angle = between(0, 2 * Math.PI); return { x: Math.cos(angle), z: Math.sin(angle), at: between(0, 0.6), drop: between(0.08, table ? 0.2 : 0.22) }; });
    const lean = between(-0.16, 0.16), bumps = [random() * 7, random() * 7, random() * 7] as const;
    const taper = { table: 0.02, dome: 0.18, wedge: 0.11, peaks: 0.22 }[b.kind], cant = between(-0.065, 0.065), cantZ = between(-0.065, 0.065);
    /** Share of the full height, over a disc of radius 1. */
    const top = (x: number, z: number) => {
      const rough = 0.04 * Math.sin(5.1 * x + bumps[0]) * Math.sin(4.3 * z + bumps[1]) + 0.03 * Math.sin(11 * x + 7 * z + bumps[2]);
      const peak = peaks.reduce((most, p) => Math.max(most, p.high * Math.exp(-(((x - p.x) / p.wide) ** 2 + ((z - p.z) / (p.wide * 1.4)) ** 2))), 0);
      const sunk = faults.reduce((sum, p) => sum + p.drop * smoothRise((p.x * x + p.z * z - p.at) / 0.05), 0);
      const whole = table ? 0.96 + lean * x + rough
        : b.kind === 'peaks' ? 0.30 + 0.72 * peak + rough * 1.6
        : b.kind === 'wedge' ? 0.30 + 0.72 * smoothRise((x + 0.8) / 1.5) + rough * 1.2
        : 0.64 + 0.26 * Math.sqrt(Math.max(0, 1 - (x * x + z * z) * 0.95)) + 0.16 * peak + lean * x + rough;
      return Math.max(0.16, whole - sunk);
    };
    const cos = Math.cos(b.yaw), sin = Math.sin(b.yaw), add = (x: number, z: number, y: number, along: number, crown: number) => {
      const px = (x * b.width) / 2, pz = (z * b.depth) / 2;
      positions.push(b.x + px * cos + pz * sin, y, b.z - px * sin + pz * cos);
      local.push(along, y, (b.seed % 1000) / 100, y / Math.max(1, crown * b.height));
    };
    /** Reach and share of the height of each ring: foot, undercut by the sea, lip above it, both sides of the ledge, upper wall, broken edge, both ends of the floor behind it and the top. */
    const ring = (r: number, { step, back, floor }: Block): readonly [reach: number, rise: number] => r === 0 ? [1.03, -0.1] : r === 1 ? [0.96, 0.04] : r === 2 ? [1.01, 0.12]
      : r === 3 ? [0.995, step] : r === 4 ? [0.99 - back, step + 0.03] : r === 5 ? [0.98 - back, 0.93] : r === 6 ? [0.95 - back, 1] : r === 7 ? [0.95 - back - floor, 1] : r === 8 ? [0.92 - back - floor, 1] : [0.32, 1];
    for (let r = 0; r < FAR_BERG.rings; r++) for (let s = 0; s <= spokes; s++) {
      const angle = ((s % spokes) / spokes) * 2 * Math.PI, one = blocks[s % spokes]!, [reach, rise] = ring(r, one);
      const wall = r > 0 && r < 7, k = outline(angle) * (reach * (r > 1 ? 1 - taper * one.lean * rise : 1) + (wall ? (one.out + facets[s % spokes]!) * (r < 3 ? 0.5 : 1) : 0)), x = Math.cos(angle) * k, z = Math.sin(angle) * k;
      const crown = Math.max(0.14, top(x, z) - one.drop * (r < 8 ? 1 : 0)), y = rise < 0 ? -2 : crown * rise * b.height;
      // Asymmetric lean above the wave-cut notch, continuous with the crown.
      const tilt = Math.max(0, rise) ** 2;
      add(x + cant * tilt, z + cantZ * tilt, y, (s / spokes) * Math.PI * 0.5 * (b.width + b.depth), crown);
      if (!r || !s) continue;
      const i = first + r * (spokes + 1) + s;
      index.push(i - spokes - 2, i - 1, i, i, i - spokes - 1, i - spokes - 2);
    }
    const crown = top(0, 0);
    add(cant, cantZ, crown * b.height, 0, crown);
    // However much broke off, the highest point keeps the height that was planned for this place.
    let highest = 0;
    for (let i = first; i < positions.length / 3; i++) highest = Math.max(highest, positions[i * 3 + 1]!);
    const grow = ({ table: 0.95, dome: 1.02, wedge: 0.97, peaks: 1 }[b.kind] * b.height) / highest;
    for (let i = first; i < positions.length / 3; i++) if (positions[i * 3 + 1]! > 0) { positions[i * 3 + 1]! *= grow; local[i * 4 + 1]! *= grow; }
    const centre = positions.length / 3 - 1, last = first + (FAR_BERG.rings - 1) * (spokes + 1);
    for (let s = 0; s < spokes; s++) index.push(last + s, centre, last + s + 1);
  }
  const geometry = geometryOf(positions, index);
  geometry.setAttribute('aLocal', new BufferAttribute(new Float32Array(local), 4));
  geometry.computeVertexNormals();
  // The first and the last corner of a ring are the same place, so they share a normal.
  const normal = geometry.getAttribute('normal'), sum = new Vector3(), other = new Vector3(), each = FAR_BERG.rings * (spokes + 1) + 1;
  for (let berg = 0; berg < bergs.length; berg++) for (let r = 0; r < FAR_BERG.rings; r++) {
    const first = berg * each + r * (spokes + 1);
    sum.fromBufferAttribute(normal, first).add(other.fromBufferAttribute(normal, first + spokes)).normalize();
    for (const i of [first, first + spokes]) normal.setXYZ(i, sum.x, sum.y, sum.z);
  }
  return geometry;
}
const smoothRise = (u: number) => { const t = clamp(u, 0, 1); return t * t * (3 - 2 * t); };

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
