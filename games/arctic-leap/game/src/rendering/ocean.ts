import { BufferAttribute, BufferGeometry, DataTexture, Frustum, LinearFilter, LinearMipmapLinearFilter, Matrix4, RepeatWrapping, Sphere, Vector3, type PerspectiveCamera } from 'three';
import { createRandom } from '../simulation/math';

export { swellAt } from './water-surface';

/** Repeating ripple slopes (red, green) and a cloudy pattern (blue), from seeded random waves. `spread`: radians to each side of the wind that they can run;
 * `least`: waves of the longest ones side by side in the picture. */
export function rippleTexture(size = 256, spread = 1, least = 1): DataTexture {
  const random = createRandom(41), slopes = new Float32Array(size * size * 2), pattern = new Float32Array(size * size);
  const table = Float32Array.from({ length: size }, (_, i) => Math.sin((2 * Math.PI * i) / size));
  const add = (from: number, reach: number, falloff: number, spread: number, write: (i: number, a: number, b: number, height: number, s: number, c: number) => void) => {
    const angle = (random() + random() - 1) * spread, k = from + reach * random() ** 1.6, a = Math.round(Math.cos(angle) * k), b = Math.round(Math.sin(angle) * k), phase = Math.floor(random() * size);
    if (!a && !b) return;
    const height = Math.hypot(a, b) ** -falloff;
    // The place in the table is (a x + b y + phase) modulo the size; going from one point to the next adds the same step.
    const step = ((a % size) + size) % size, quarter = size / 4;
    for (let y = 0; y < size; y++) {
      let i = (((b * y + phase) % size) + size) % size;
      for (let x = 0; x < size; x++) {
        const next = i + quarter;
        write(y * size + x, a, b, height, table[i]!, table[next < size ? next : next - size]!);
        i += step;
        if (i >= size) i -= size;
      }
    }
  };
  // Waves run with the wind. Their crests are more pointed than their troughs.
  for (let n = 0; n < 72; n++) add(least, 40, 1.35, spread, (i, a, b, h, s, c) => { const peaked = c * (1 + 0.75 * s); slopes[i * 2]! += a * h * peaked; slopes[i * 2 + 1]! += b * h * peaked; });
  for (let n = 0; n < 36; n++) add(1, 22, 0.9, Math.PI, (i, _a, _b, h, s) => { pattern[i]! += h * s; });
  const deviation = (values: Float32Array) => Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);
  const steep = deviation(slopes) * 3, deep = deviation(pattern) * 4.4, data = new Uint8Array(size * size * 4);
  const pack = (v: number) => Math.min(255, Math.max(0, Math.round((v * 0.5 + 0.5) * 255)));
  for (let i = 0; i < size * size; i++) data.set([pack(slopes[i * 2]! / steep), pack(slopes[i * 2 + 1]! / steep), pack((pattern[i]! / deep) * 2), 255], i * 4);
  const texture = new DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Disc of rings that grow with distance: fine waves nearby, few triangles far away. */
export function surface(rings: number, spokes: number, radius: number): BufferGeometry {
  const positions = new Float32Array((rings * spokes + 1) * 3), index: number[] = [];
  for (let r = 0; r < rings; r++) {
    const reach = 0.25 * ((radius / 0.25) ** (r / (rings - 1)));
    for (let s = 0; s < spokes; s++) {
      const angle = (2 * Math.PI * (s + (r % 2) / 2)) / spokes, i = 1 + r * spokes + s, next = 1 + r * spokes + ((s + 1) % spokes);
      positions.set([Math.cos(angle) * reach, 0, Math.sin(angle) * reach], i * 3);
      if (!r) index.push(0, next, i);
      else index.push(i, i - spokes, next, next, i - spokes, next - spokes);
    }
  }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3)).setIndex(index);
}

/** Spokes and rings of the water that are shown or left out together. */
const PATCH = 8;
/** Metres that waves can carry the water out of its place. */
const SWAY = 3;

/** Leaves out the water that the camera cannot see. The rest keeps its points and its order, so the picture is the same. */
export class Patches {
  private readonly all: ArrayLike<number>;
  private readonly spheres: Sphere[] = [];
  private readonly shown: boolean[] = [];
  private readonly frustum = new Frustum();
  private readonly seen = new Matrix4();
  private readonly sphere = new Sphere();
  private readonly across: number;

  constructor(private readonly geometry: BufferGeometry, private readonly rings: number, private readonly spokes: number) {
    this.across = Math.ceil(spokes / PATCH);
    this.all = geometry.index!.array.slice();
    const points: Vector3[][] = [], { position } = geometry.attributes;
    let from = 0;
    for (let r = 0; r < rings; r++) for (let s = 0; s < spokes; s++) {
      const mine = (points[this.patch(r, s)] ??= []);
      for (let end = from + (r ? 6 : 3); from < end; from++) mine.push(new Vector3().fromBufferAttribute(position!, this.all[from]!));
    }
    for (const mine of points) {
      const sphere = new Sphere().setFromPoints(mine);
      sphere.radius += SWAY;
      this.spheres.push(sphere);
      this.shown.push(true);
    }
  }

  private patch(ring: number, spoke: number) { return Math.floor(ring / PATCH) * this.across + Math.floor(spoke / PATCH); }

  look(camera: PerspectiveCamera, at: Vector3) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let changed = false;
    this.spheres.forEach((sphere, i) => {
      this.sphere.copy(sphere).center.add(at);
      const shown = this.frustum.intersectsSphere(this.sphere);
      changed ||= shown !== this.shown[i];
      this.shown[i] = shown;
    });
    if (!changed) return;
    const index = this.geometry.index!, into = index.array as Uint16Array;
    let from = 0, count = 0;
    for (let r = 0; r < this.rings; r++) for (let s = 0; s < this.spokes; s++) {
      const size = r ? 6 : 3;
      if (this.shown[this.patch(r, s)]) for (let i = 0; i < size; i++) into[count++] = this.all[from + i]!;
      from += size;
    }
    index.needsUpdate = true;
    this.geometry.setDrawRange(0, count);
  }
}
