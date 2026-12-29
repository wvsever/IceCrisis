import { Box3, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Frustum, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Sphere, Vector3, type Material, type PerspectiveCamera } from 'three';
import { createRandom, lerp } from '../simulation/math';
import { icePose, type IcePiece } from '../world/decoration';
import { BrashCullIndex } from './brash-cull-index';

/** Four reusable silhouettes, independent of course and decoration generation. */
export const ICE_VARIANTS = 4;

/** Split each existing shape into two variants without consuming any random numbers. */
export function iceVariant(piece: IcePiece): number {
  return piece.shape * 2 + (piece.phase < Math.PI ? 0 : 1);
}

/**
 * Normalized brash ice: a submerged keel, a worn waterline and a back that slopes from
 * one high side to the water, as pieces do that have tipped over. No level top or playable-sized silhouette. Keep every
 * vertex within a horizontal radius of 0.5 and below normalized height 1.
 * The same geometry is reused across all pieces of a family.
 */
export function brashGeometry(variant: number): BufferGeometry {
  const random = createRandom(2024 + variant * 193), spokes = variant % 2 ? 8 : 7;
  const positions: number[] = [], colors: number[] = [], index: number[] = [], tint = new Color();
  const shoulder = [0.30, 0.25, 0.34, 0.27][variant]!;
  /** Middle height of the back, and how much it leans. */
  const [middle, lean] = ([[0.62, 0.34], [0.58, 0.22], [0.52, 0.42], [0.60, 0.30]] as const)[variant]!;
  const stretch = [0.82, 0.62, 1, 0.74][variant]!;
  const crestX = [-0.13, 0.17, 0.06, -0.07][variant]!;
  const crestZ = [0.08, -0.04, -0.14, 0.16][variant]!;
  const rings = [[0.30, -1.65, 0x327e99], [0.43, 0.15, 0x7db5c9], [shoulder, middle, 0xc9dde5]] as const;
  const chips = Array.from({ length: spokes }, () => lerp(0.75, 1.07, random()));
  rings.forEach(([radius, height, color], r) => {
    for (let s = 0; s < spokes; s++) {
      const angle = (s + (r === 2 ? 0.16 : 0) + 0.24 * (random() - 0.5)) / spokes * 2 * Math.PI;
      const reach = radius * chips[s]!;
      const shift = r === 2 ? 0.32 : 0;
      positions.push(Math.cos(angle) * reach + crestX * shift,
        r === 2 ? Math.min(0.97, middle + lean * Math.cos(angle - variant * 1.7) + 0.16 * (random() - 0.5)) : height * (r ? lerp(0.62, 1.12, random()) : lerp(0.85, 1.10, random())),
        Math.sin(angle) * reach * stretch + crestZ * shift);
      tint.set(color).multiplyScalar(lerp(0.82, 1.10, random())).toArray(colors, colors.length);
      const i = r * spokes + s, next = r * spokes + ((s + 1) % spokes);
      if (r) index.push(i - spokes, i, next - spokes, next - spokes, i, next);
    }
  });
  positions.push(crestX, Math.min(1, middle + [0.16, 0.30, 0.10, 0.24][variant]! + lean * 0.3), crestZ);
  tint.set(variant === 2 ? 0xe0e7e8 : 0xc5dce2).toArray(colors, colors.length);
  for (let s = 0; s < spokes; s++) index.push(2 * spokes + s, 3 * spokes, 2 * spokes + ((s + 1) % spokes));
  const geometry = new BufferGeometry()
    .setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
    .setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
    .setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Static, conservative world-space-local bound for an animated instance batch.
 * Rotation cannot increase the distance of a scaled vertex from its origin.
 * Account for both horizontal sway axes and the full bob envelope, not just
 * the matrices at construction time. The mesh remains at the scenery origin.
 */
export function brashBounds(geometry: BufferGeometry, pieces: readonly IcePiece[]): Sphere {
  return collectBrashBounds(geometry, pieces);
}

/** Build the batch envelope and optional per-instance envelopes in one vertex scan. */
export function collectBrashBounds(geometry: BufferGeometry, pieces: readonly IcePiece[], individual?: Sphere[]): Sphere {
  const bounds = new Box3(), pieceBox = new Box3(), position = geometry.getAttribute('position');
  const center = new Vector3(), extent = new Vector3();
  for (const piece of pieces) {
    let radius = 0;
    for (let i = 0; i < position.count; i++) {
      radius = Math.max(radius, Math.hypot(position.getX(i) * piece.size, position.getY(i) * piece.height, position.getZ(i) * piece.size * 0.8));
    }
    // A small margin also accommodates Float32 instance matrix rounding.
    extent.set(radius + piece.sway + 0.001, radius + 0.02 + 0.001, radius + piece.sway + 0.001);
    center.set(piece.x, 0, piece.z);
    pieceBox.min.copy(center).sub(extent);
    pieceBox.max.copy(center).add(extent);
    bounds.union(pieceBox);
    if (individual) individual.push(pieceBox.getBoundingSphere(new Sphere()));
  }
  return bounds.getBoundingSphere(new Sphere());
}

/** Geometry and material may be shared by multiple spatial batches of the same family. */
export interface BrashResources { geometry: BufferGeometry; material: Material }
export function brashResources(variant: number): BrashResources {
  return {
    geometry: brashGeometry(variant),
    material: new MeshStandardMaterial({ vertexColors: true, flatShading: variant % 2 === 0, roughness: variant === 2 ? 0.55 : 0.38 }),
  };
}

/** Only the compacted prefix can be drawn. Each refresh overwrites that entire
 * prefix, so it supersedes any queued range even if a renderer skipped a frame.
 * An empty batch does not require an attribute upload. Initial GPU allocation
 * remains the renderer's responsibility. Range counts are scalar components.
 */
function dirtyPrefix(attribute: BufferAttribute, instances: number) {
  if (instances === 0) return;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, instances * attribute.itemSize);
  attribute.needsUpdate = true;
}

export function brokenIce(variant: number, pieces: IcePiece[], resources: BrashResources = brashResources(variant)): { mesh: InstancedMesh; pieces: IcePiece[]; update(time: number, camera?: PerspectiveCamera): void } {
  const { geometry, material } = resources, tint = new Color();
  const mesh = new InstancedMesh(geometry, material, pieces.length);
  pieces.forEach((p, i) => mesh.setColorAt(i, tint.setRGB(lerp(0.62, 0.92, p.tone), lerp(0.82, 0.95, p.tone), lerp(0.95, 0.98, p.tone))));
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.instanceColor?.setUsage(DynamicDrawUsage);
  const bounds: Sphere[] = [];
  mesh.boundingSphere = collectBrashBounds(geometry, pieces, bounds);
  mesh.receiveShadow = true;
  // Keep mutable scratch storage per batch, never per instance or frame.
  const matrix = new Matrix4(), turn = new Quaternion(), lean = new Quaternion();
  const axis = new Vector3(), place = new Vector3(), size = new Vector3(), up = new Vector3(0, 1, 0);
  // Swept bounds include the complete sway, bob and rotated geometry envelope.
  // Keep the original colour array: compacting visible instances must not change their tint.
  const colors = new Float32Array(mesh.instanceColor?.array ?? []);
  const frustum = new Frustum(), view = new Matrix4(), culling = new BrashCullIndex(bounds);
  let selected = pieces.map((_, i) => i), next: number[] = [];
  let lastTime: number | undefined;
  return { mesh, pieces, update(time, camera) {
    next.length = 0;
    if (camera) {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      culling.select(frustum, next);
    } else {
      for (let i = 0; i < pieces.length; i++) next.push(i);
    }
    const changed = next.length !== selected.length || next.some((i, j) => i !== selected[j]);
    // A paused camera can turn independently of game time.
    if (!changed && time === lastTime) return;
    if (changed) {
      [selected, next] = [next, selected];
      mesh.count = selected.length;
      mesh.visible = mesh.count > 0;
      if (mesh.instanceColor) {
        selected.forEach((i, to) => mesh.instanceColor!.array.set(colors.subarray(i * 3, i * 3 + 3), to * 3));
        dirtyPrefix(mesh.instanceColor, selected.length);
      }
    }
    selected.forEach((i, to) => {
      const piece = pieces[i]!;
      const p = icePose(piece, time);
      turn.setFromAxisAngle(up, p.yaw);
      lean.setFromAxisAngle(axis.set(Math.cos(p.tiltTowards), 0, Math.sin(p.tiltTowards)), p.tilt);
      mesh.setMatrixAt(to, matrix.compose(place.set(p.x, p.y, p.z), lean.multiply(turn), size.set(piece.size, piece.height, piece.size * 0.8)));
    });
    dirtyPrefix(mesh.instanceMatrix, selected.length);
    lastTime = time;
  } };
}
