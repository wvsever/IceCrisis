import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Sphere, Vector3, type PerspectiveCamera } from 'three';
import { BrashCullIndex } from './brash-cull-index';
import { createRandom, lerp } from '../simulation/math';
import { PACK_CROWN, PACK_RIDGED, PACK_SHAPES, type PackFloe } from '../world/pack';

/** Decorative draft in units of freeboard, not a buoyancy simulation. */
const DRAFT = [2.4, 3.2, 4.1, 2.8, 3.6, 4.4] as const;
// Local planform families: broad slab, narrow lead fragment, asymmetric
// wedge, calved bite, elongated pressure ridge and compact pressure rubble.
// All factors contract the original geometry; none can expand its clearance.
const PLANFORMS = [
  { x: 0.98, z: 0.94, bite: 0.06, heading: 0 },
  { x: 1, z: 0.44, bite: 0.09, heading: Math.PI / 2 },
  { x: 0.96, z: 0.78, bite: 0.27, heading: Math.PI },
  { x: 0.94, z: 0.96, bite: 0.38, heading: Math.PI / 3 },
  { x: 1, z: 0.68, bite: 0, heading: 0 },
  { x: 0.78, z: 1, bite: 0, heading: 0 },
] as const;

/** Metres from the camera beyond which the simple shapes are enough. */
export const PACK_FAR = 45;
/** Keep already detailed floes for a small outward band. Never simplify
 * sooner than the original 45 m boundary, or delay restoring near detail.
 * This is a conservative presentation choice, not a measured performance target. */
export const PACK_FAR_EXIT = PACK_FAR + 2;

/** A floe of radius 1 whose snow lies at height 1. Broken floes have straight sides and corners, not a round rim. Everything stays within a radius of 1. The distant version retains the major outline corners and representative ridge slabs within the established triangle budget. */
export function packGeometry(shape: number, simple = false): BufferGeometry {
  const random = createRandom(611 + shape * 97), between = (lo: number, hi: number) => lo + (hi - lo) * random();
  const corners = 6 + Math.floor(random() * 3), turns = Array.from({ length: corners }, (_, i) => ((i + between(-0.3, 0.3)) / corners) * 2 * Math.PI);
  const places = turns.map((a) => { const reach = between(0.76, 0.97); return [Math.cos(a) * reach, Math.sin(a) * reach] as const; });
  // Each side is broken in the middle, a little in or out.
  const outline = places.flatMap(([x, z], i) => { const [u, v] = places[(i + 1) % corners]!, k = between(0.94, 1.04), at = between(0.35, 0.65); return [[x, z] as const, [lerp(x, u, at) * k, lerp(z, v, at) * k] as const]; });
  const positions: number[] = [], index: number[] = [];
  // Generate all random values before selecting corners so both LODs share the same shape stream.
  const fullRim = outline.map(() => between(0.72, 1.05)), fullInner = outline.map(() => between(0.80, 0.90));
  // An independent cosmetic stream leaves the original random stream intact.
  // Chipped shoulders and the melt notch vary along the wall, not across the landing surface.
  const erosion = createRandom(941 + shape * 137);
  const wall = outline.map(() => ({
    keel: lerp(0.73, 0.95, erosion()),
    draft: lerp(0.82, 1.06, erosion()) * DRAFT[shape]!,
    notch: lerp(0.80, 0.94, erosion()),
    shoulder: lerp(0.88, 0.99, erosion()),
  }));
  // Preserve the full chipped outline nearby. At the established distant LOD,
  // retain the exact major lip/keel corners and the same planform deformation,
  // without doubling the triangle cost of every distant instance.
  const selected = outline.map((_, i) => i).filter(i => !simple || i % 2 === 0);
  const edgePoints = selected.map(i => outline[i]!), rim = selected.map(i => fullRim[i]!), inner = selected.map(i => fullInner[i]!);
  const profile = selected.map(i => wall[i]!);
  const spokes = edgePoints.length;
  const bottom = (s: number) => [profile[s]!.keel, -profile[s]!.draft] as const;
  const edge = (s: number) => [1, rim[s]!] as const;
  const rings: ((s: number) => readonly [number, number])[] = simple ? [bottom, edge] : [
    bottom,
    (s) => [profile[s]!.shoulder, -0.55],
    (s) => [profile[s]!.notch, 0],
    (s) => [profile[s]!.shoulder, rim[s]! * 0.55],
    edge,
    (s) => [inner[s]!, 1.12],
    (s) => [inner[s]! * 0.5, lerp(1.05, PACK_CROWN, ((selected[s]! * 7) % 3) / 2)],
  ];
  rings.forEach((ring, r) => edgePoints.forEach(([x, z], s) => {
    const [reach, y] = ring(s), next = (s + 1) % spokes, i = r * spokes + s, j = r * spokes + next;
    positions.push(x * reach, y, z * reach);
    if (r) index.push(i - spokes, i, j - spokes, j - spokes, i, j);
  }));
  positions.push(0, 1.2, 0);
  for (let s = 0; s < spokes; s++) index.push((rings.length - 1) * spokes + s, rings.length * spokes, (rings.length - 1) * spokes + ((s + 1) % spokes));
  // Seal the submerged body as well as the snow surface. The pressure slabs
  // are separate intersecting cosmetic meshes, not part of this watertight shell.
  const underside = positions.length / 3;
  positions.push(0, -DRAFT[shape]!, 0);
  for (let s = 0; s < spokes; s++) index.push(s, (s + 1) % spokes, underside);
  if (shape >= PACK_SHAPES - PACK_RIDGED) ridge(positions, index, shape, simple);
  // Apply the same bounded planform to both LODs, including pressure slabs.
  // A directional radial bite preserves the radial order of the body rings.
  const family = PLANFORMS[shape]!;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!, z = positions[i + 2]!;
    const bite = 1 - family.bite * Math.max(0, Math.cos(Math.atan2(z, x) - family.heading)) ** 6;
    positions[i] = x * family.x * bite;
    positions[i + 2] = z * family.z * bite;
  }
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(positions), 3)).setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Pressure ridges contain tilted, overlapping ice plates, not upright snow
 * pillars. Keep the three main sails in both LODs; smaller rubble fills gaps
 * only at near LOD. Feet intersect the decorative crown, so their underside
 * is hidden. Each plate remains a bounded, ten-triangle shell.
 */
function ridge(positions: number[], index: number[], shape: number, simple: boolean) {
  const random = createRandom(1837 + shape * 233);
  const between = (lo: number, hi: number) => lerp(lo, hi, random());
  const elongated = shape === PACK_SHAPES - PACK_RIDGED;
  // Follow the long axis of the planform. The compact family has a curved,
  // staggered rubble crest rather than a straight row of identical blocks.
  const heading = (elongated ? 0 : Math.PI / 2) + between(-0.15, 0.15);
  for (let n = 0; n < 6; n++) {
    const main = n % 2 === 0;
    const along = -0.46 + n * 0.17 + between(-0.035, 0.035);
    const aside = (n % 2 ? -1 : 1) * between(0.055, 0.13) + (elongated ? 0 : 0.12 * Math.sin(n * 1.1));
    const x = Math.cos(heading) * along - Math.sin(heading) * aside;
    const z = Math.sin(heading) * along + Math.cos(heading) * aside;
    const wide = main ? between(0.14, 0.20) : between(0.10, 0.16);
    const deep = main ? between(0.075, 0.13) : between(0.09, 0.14);
    const top = main ? between(2.15, 2.85) : between(1.38, 1.78);
    const yaw = heading + between(-0.52, 0.52);
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    // Opposing plates have slipped past each other and lean into the crest.
    // The top ring is offset coherently, with an oblique broken upper face.
    const slide = (n % 2 ? -1 : 1) * between(0.055, 0.13);
    const taper = between(0.65, 0.85);
    const slope = between(-0.22, 0.22), crossSlope = between(-0.30, 0.30);
    const bevel = between(0.62, 0.85);
    // Generate the complete plate before applying the LOD decision.
    const plate: number[] = [];
    for (const [a, b, c] of [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]] as const) {
      const u = a * wide * (b ? taper * (a === c ? bevel : 1) : 1);
      const v = c * deep * (b ? taper : 1) + (b ? slide : 0);
      plate.push(x + u * cos - v * sin, b ? top + a * slope + c * crossSlope : 0.55, z + u * sin + v * cos);
    }
    if (simple && !main) continue;
    const first = positions.length / 3;
    positions.push(...plate);
    for (const [a, b, c, d] of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]] as const) index.push(first + a, first + d, first + b, first + b, first + d, first + c);
  }
}

const VERTEX = /* glsl */ `
#ifdef USE_INSTANCING
  vPackAt = (instanceMatrix * vec4(position, 1.0)).xyz;
  vPack = vec3(position.y, aPack);
#endif`;

/** Snow on top, blue broken ice at the sides, dark and wet at the water. Everything is placed in the world, so no two floes look alike. */
const COLOR = /* glsl */ `
  vec3 packFace = normalize(cross(dFdx(vPackAt), dFdy(vPackAt)));
  float packUp = smoothstep(0.45, 0.85, abs(packFace.y)), packPixel = length(fwidth(vPackAt.xz));
  float packBroad = packNoise(vPackAt.xz * 0.32 + vPack.y * 9.0), packFine = mix(0.5, packNoise(vPackAt.xz * vec2(1.3, 2.4)), 1.0 - smoothstep(0.3, 1.2, packPixel));
  // The wind has swept parts of the old floes down to blue ice.
  float packBare = smoothstep(0.50, 0.68, 0.7 * packBroad + 0.3 * packFine + 0.22 * (vPack.y - 0.5));
  // Long drifts across the wind, each with a lit and a shaded side.
  float packDrift = packNoise(vPackAt.xz * mat2(0.9, 0.44, -0.44, 0.9) * vec2(0.28, 1.1) + vPack.y * 5.0);
  vec3 packTop = mix(vec3(0.68, 0.78, 0.88), vec3(0.90, 0.93, 0.96), smoothstep(0.25, 0.65, 0.75 * packDrift + 0.25 * packFine));
  packTop = mix(packTop, vec3(0.36, 0.62, 0.74), 0.7 * packBare);
  // Near the course the snow is gone: wet, dull ice that is no place to land.
  packTop = mix(packTop, mix(vec3(0.20, 0.38, 0.48), vec3(0.42, 0.58, 0.66), packFine), 0.85 * vPack.z);
  vec3 packSide = mix(vec3(0.30, 0.62, 0.74), vec3(0.76, 0.90, 0.95), clamp(vPack.x * 0.7 + 0.5 * (packFine - 0.5), 0.0, 1.0));
  // Compressed growth layers on exposed walls and refrozen fractures across
  // scoured tops. Fade before subpixel detail becomes visible noise.
  float detail = 1.0 - smoothstep(18.0, 75.0, length(cameraPosition - vPackAt));
  float layer = (1.0 - smoothstep(0.06, 0.30, abs(sin(vPack.x * 11.0 + packBroad * 1.6)))) * detail;
  vec2 p = vPackAt.xz;
  float seamA = abs(sin(dot(p, vec2(0.80, 0.43)) + vPack.y * 6.0 + packBroad * 1.7));
  float seamB = abs(sin(dot(p, vec2(-0.31, 0.91)) + vPack.y * 3.0 - packBroad * 1.3));
  float seam = (1.0 - smoothstep(0.04, 0.18, min(seamA, seamB))) * detail;
  packSide = mix(packSide, vec3(0.23, 0.47, 0.59), layer * 0.32);
  packTop = mix(packTop, vec3(0.20, 0.46, 0.58), seam * 0.42 * max(packBare, vPack.z));
  // Slabs of a ridge are clear ice with snow on their shoulders.
  diffuseColor.rgb = mix(packSide, packTop, packUp);
  float packWet = 1.0 - smoothstep(0.03, 0.10 + 0.06 * packFine, vPackAt.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.30, 0.38), 0.75 * packWet);`;

const PARS = /* glsl */ `
varying vec3 vPackAt, vPack;
float packHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float packNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(packHash(i), packHash(i + vec2(1, 0)), f.x), mix(packHash(i + vec2(0, 1)), packHash(i + vec2(1, 1)), f.x), f.y);
}`;

function after(source: string, find: string, more: string) {
  if (!source.includes(find)) throw new Error(`Pack ice: the shader has no ${find}`);
  return source.replace(find, () => find + more);
}

interface Selection { current: number[]; next: number[] }
interface Batch { near: InstancedMesh; far: InstancedMesh; matrices: Float32Array; looks: Float32Array; spheres: Sphere[]; culler: BrashCullIndex; visibleIndices: number[]; detailed: Uint8Array; nearSelection: Selection; farSelection: Selection }
const selection = (): Selection => ({ current: [], next: [] });

/** Static instance data changes only when the ordered visible prefix changes.
 * Rewrite the whole live prefix on a change: this supersedes queued ranges
 * even if a renderer skipped an intervening frame. Empty batches never draw. */
function compact(mesh: InstancedMesh, chosen: Selection, matrices: Float32Array, looks: Float32Array) {
  const { current, next } = chosen;
  mesh.count = next.length;
  mesh.visible = mesh.count > 0;
  if (next.length === current.length && next.every((i, j) => i === current[j])) return;
  [chosen.current, chosen.next] = [next, current];
  if (!mesh.count) return;
  const matrix = mesh.instanceMatrix, appearance = mesh.geometry.getAttribute('aPack') as InstancedBufferAttribute;
  next.forEach((i, to) => {
    matrix.array.set(matrices.subarray(i * 16, i * 16 + 16), to * 16);
    appearance.array.set(looks.subarray(i * 2, i * 2 + 2), to * 2);
  });
  for (const attr of [matrix, appearance]) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, mesh.count * attr.itemSize);
    attr.needsUpdate = true;
  }
}

/** Draws the field of ice around the course. The floes lie still; only those in view are sent to the graphics card. */
export class PackIce {
  readonly group = new Group();
  private readonly batches: Batch[];
  private readonly frustum = new Frustum();
  private readonly seen = new Matrix4();
  /** Geometric query counts for the most recent look, not timings or GPU metrics. */
  readonly cullWork = { linearSpheres: 0, boxes: 0, spheres: 0, selected: 0 };

  constructor(floes: readonly PackFloe[]) {
    const material = new MeshStandardMaterial({ roughness: 0.62, flatShading: true });
    material.customProgramCacheKey = () => 'pack-fracture-strata-v1';
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = after(after(shader.vertexShader, '#include <common>', '\nattribute vec2 aPack;\nvarying vec3 vPackAt, vPack;'), '#include <begin_vertex>', VERTEX);
      shader.fragmentShader = after(after(shader.fragmentShader, '#include <common>', PARS), '#include <map_fragment>', COLOR);
    };
    const matrix = new Matrix4(), place = new Vector3(), size = new Vector3(), turn = new Quaternion(), lean = new Quaternion(), axis = new Vector3();
    this.batches = Array.from({ length: PACK_SHAPES }, (_, shape) => floes.filter((f) => f.shape === shape)).flatMap((mine, shape) => {
      if (!mine.length) return [];
      const matrices = new Float32Array(mine.length * 16), looks = new Float32Array(mine.length * 2);
      mine.forEach((f, i) => {
        lean.setFromAxisAngle(axis.set(Math.cos(f.tiltTowards), 0, Math.sin(f.tiltTowards)), f.tilt).multiply(turn.setFromAxisAngle(axis.set(0, 1, 0), f.yaw));
        matrix.compose(place.set(f.x, 0, f.z), lean, size.set(f.radius, f.height, f.radius * f.stretch)).toArray(matrices, i * 16);
        looks.set([f.tone, f.bare], i * 2);
      });
      const draw = (simple: boolean) => {
        const geometry = packGeometry(shape, simple).setAttribute('aPack', new InstancedBufferAttribute(new Float32Array(looks.length), 2));
        const mesh = new InstancedMesh(geometry, material, mine.length);
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        (geometry.getAttribute('aPack') as InstancedBufferAttribute).setUsage(DynamicDrawUsage);
        // Chosen one by one below.
        mesh.frustumCulled = false;
        this.group.add(mesh);
        return mesh;
      };
      // Reuse the existing sphere hierarchy: pack spheres are static, so
      // the same conservative branch rejection and ordered leaves apply.
      // Keep the exact legacy sphere envelope; LOD history is per source instance.
      const spheres = mine.map((f) => new Sphere(new Vector3(f.x, 0, f.z), f.radius + 1));
      return [{ near: draw(false), far: draw(true), matrices, looks, spheres,
        culler: new BrashCullIndex(spheres), visibleIndices: [], detailed: new Uint8Array(mine.length), nearSelection: selection(), farSelection: selection() }];
    });
  }

  /** Call when the camera has its place for this picture. */
  look(camera: PerspectiveCamera) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const totals = this.cullWork;
    totals.linearSpheres = totals.boxes = totals.spheres = totals.selected = 0;
    for (const { near, far, matrices, looks, spheres, culler, visibleIndices, detailed, nearSelection, farSelection } of this.batches) {
      nearSelection.next.length = farSelection.next.length = 0;
      const work = culler.select(this.frustum, visibleIndices);
      totals.linearSpheres += spheres.length;
      totals.boxes += work.boxes;
      totals.spheres += work.spheres;
      totals.selected += work.selected;
      for (const i of visibleIndices) {
        // Offscreen instances retain their last choice; when visible again,
        // evaluate distance before submission. History belongs to the source
        // instance, never its mutable compacted slot. Pack ice is not reflected.
        const distance = spheres[i]!.distanceToPoint(camera.position);
        const useNear = distance < (detailed[i] ? PACK_FAR_EXIT : PACK_FAR);
        detailed[i] = Number(useNear);
        (useNear ? nearSelection : farSelection).next.push(i);
      }
      compact(near, nearSelection, matrices, looks);
      compact(far, farSelection, matrices, looks);
    }
  }

  /** Geometry and material are released with the scene. */
  dispose() { for (const { near, far } of this.batches) { near.dispose(); far.dispose(); } }
}
