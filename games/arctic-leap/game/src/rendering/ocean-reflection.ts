import { Matrix4, PerspectiveCamera, Quaternion, Vector3, Vector4 } from 'three';
import { RenderTarget, type WebGPURenderer, type Node } from 'three/webgpu';
import type { Scene } from 'three';
import { float, mix, smoothstep, texture, uniform, vec4 } from 'three/tsl';
import { QUALITY, type QualityName } from './quality';

/** Low has no reflection target. Medium/high use the existing mirror budget,
 * capped to avoid unbounded render-target allocations on dense displays.
 * Dimensions refer to physical drawing-buffer pixels, not CSS pixels.
 */
export function oceanReflectionSize(quality: QualityName, width: number, height: number): readonly [number, number] | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Invalid ocean reflection dimensions');
  }
  const scale = QUALITY[quality].mirror;
  if (scale === 0) return null;
  const factor = Math.min(scale, 1024 / Math.max(width, height));
  return [Math.max(1, Math.floor(width * factor)), Math.max(1, Math.floor(height * factor))];
}

/** Mirror camera across the fixed cosmetic water plane at world y=0.
 * A reflected up direction reverses handedness; use this camera's actual
 * view-projection matrix to project water points rather than assuming a
 * particular screen-space flip. No changes to the source camera.
 */
export function mirrorOceanCamera(source: PerspectiveCamera, mirror: PerspectiveCamera) {
  source.updateWorldMatrix(true, false);
  const position = source.getWorldPosition(new Vector3());
  const direction = source.getWorldDirection(new Vector3());
  const up = new Vector3(0, 1, 0).applyQuaternion(source.getWorldQuaternion(new Quaternion()));
  position.y = -position.y; direction.y = -direction.y; up.y = -up.y;
  mirror.copy(source, false);
  mirror.position.copy(position);
  mirror.up.copy(up);
  mirror.lookAt(position.clone().add(direction));
  mirror.updateMatrixWorld(true);
  return new Matrix4().multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
}

/** Small bounded, world-space ripple displacement (metres). This is a
 * planar reflection approximation, not a ray-traced reflected intersection.
 * Projecting the displaced point naturally scales distortion with perspective
 * and rotates with the camera, unlike a constant offset in texture UVs.
 */
export const OCEAN_REFLECTION_RIPPLE_REACH = 0.18;

/** CPU witness of the node projection, with the same bounded displacement. */
export function projectOceanReflection(matrix: Matrix4, world: Vector3, normal: Vector3) {
  const clip = new Vector4(world.x + normal.x * OCEAN_REFLECTION_RIPPLE_REACH, 0,
    world.z + normal.z * OCEAN_REFLECTION_RIPPLE_REACH, 1).applyMatrix4(matrix);
  const w = Math.max(0.001, clip.w);
  return { u: clip.x / w * 0.5 + 0.5, v: clip.y / w * 0.5 + 0.5, w: clip.w };
}

/**
 * Opt-in planar reflection owner for an initialized node renderer.
 * The caller supplies a SEPARATE scene of above-water reflection proxies,
 * excluding water, effects and submerged geometry. No oblique clipping of
 * arbitrary crossing meshes; do not pass the main playable scene.
 * Owns only the target/camera; borrows scene, source camera and renderer.
 * Call before the main draw, outside any nested renderer pass.
 */
export function createOceanReflection(quality: QualityName, width: number, height: number) {
  const size = oceanReflectionSize(quality, width, height);
  if (!size) return null;
  const target = new RenderTarget(size[0], size[1]);
  const mirror = new PerspectiveCamera();
  const projection = uniform(new Matrix4());
  const ready = uniform(0);
  let disposed = false, drawing = false;
  let passes = 0;
  return {
    get dimensions(): readonly [number, number] { return [target.width, target.height]; },
    get passes() { return passes; },
    resize(width: number, height: number) {
      if (disposed || drawing) throw new Error('Ocean reflection unavailable for resize');
      const next = oceanReflectionSize(quality, width, height)!;
      if (next[0] !== target.width || next[1] !== target.height) {
        ready.value = 0;
        target.setSize(next[0], next[1]);
      }
    },
    render(renderer: WebGPURenderer, reflectionScene: Scene, source: PerspectiveCamera) {
      if (disposed || drawing) throw new Error('Ocean reflection unavailable for render');
      ready.value = 0;
      if (source.getWorldPosition(new Vector3()).y <= 0.02) return false;
      const previous = renderer.getRenderTarget();
      if (previous === target) throw new Error('Ocean reflection recursion');
      drawing = true;
      try {
        projection.value.copy(mirrorOceanCamera(source, mirror));
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(reflectionScene, mirror);
        passes++;
        ready.value = 1;
        return true;
      } finally {
        drawing = false;
        renderer.setRenderTarget(previous);
      }
    },
    /** Sample the borrowed target in linear radiance. Fade near projected
     * edges and behind the mirror camera; sky remains the safe fallback.
     */
    shade(world: Node<'vec3'>, normal: Node<'vec3'>, sky: Node<'vec3'>) {
      // Perturb the world-space water point before perspective division.
      // Distant reflections then receive less apparent ripple displacement;
      // the perturbation also follows camera yaw and projection aspect.
      const point = world.xz.add(normal.xz.mul(OCEAN_REFLECTION_RIPPLE_REACH)).toVar();
      const clip = projection.mul(vec4(point.x, 0, point.y, 1)).toVar();
      const uv = clip.xy.div(clip.w.max(0.001)).mul(0.5).add(0.5).toVar();
      const edge = uv.x.min(uv.y).min(float(1).sub(uv.x)).min(float(1).sub(uv.y));
      const weight = smoothstep(0, 0.08, edge).mul(smoothstep(0.001, 0.05, clip.w)).mul(ready);
      const sample = texture(target.texture, uv.clamp(0, 1)).rgb;
      return mix(sky, sample, weight);
    },
    dispose() {
      if (disposed) return;
      if (drawing) throw new Error('Cannot dispose an active ocean reflection');
      disposed = true;
      ready.value = 0;
      target.dispose();
    },
  };
}

export type OceanReflection = NonNullable<ReturnType<typeof createOceanReflection>>;
