import { Frustum, Matrix4, Sphere, Vector3 } from 'three';
import type { BufferGeometry, Mesh, Object3D, PerspectiveCamera, WebGLRenderer } from 'three';

/** One version of a surface, and how far it strays from the original in metres. */
export interface Level { geometry: BufferGeometry; error: number }

export interface Subject {
  model: Object3D;
  /** Rough distance from the model's origin to its surface, in metres. */
  radius: number;
  /** Largest error on screen, in pixels, when this is drawn directly. */
  tolerance: number;
  /** Whether it is at times under water, where the waves blur it. */
  dives?: boolean;
}

type View = 'main' | 'mirror';
interface Part {
  mesh: Mesh; levels: readonly Level[]; errors: readonly number[]; owner: number;
  at: Record<View, number>; shadow: number;
  savedGeometry: BufferGeometry; savedCastShadow: boolean;
}

/** Errors are judged as on a window this high, so that the amount of detail does not depend on the window or the graphics level. */
const REFERENCE_HEIGHT = 1080;
/** Waves blur what the water reflects or covers. */
const BLURRED_TOLERANCE = 4;
/** A level is dropped only when the simpler one is clearly good enough, so that it does not flicker between two. */
const MARGIN = 0.75;
/** Metres that a shadow may be off. */
const SHADOW_ERROR = 0.05;
/** Height below which a fish is entirely under water, where it neither casts a shadow nor shows in the reflection. */
export const SUBMERGED = -0.3;
/** Metres beyond which the water hides everything below it. */
const MURKY = 30;
/** Whether a fish at this height and distance from the camera cannot be seen, and need not be drawn. */
export const hiddenByWater = (y: number, distance: number) => y < SUBMERGED && distance > MURKY;

const frustum = new Frustum(), seen = new Matrix4(), ball = new Sphere(undefined, 1);
/** Leaves out the fish under water that the camera cannot see. Others may still cast a shadow into the picture. A metre around its origin holds a fish in every pose. */
export function hideFish(fish: readonly Object3D[], camera: PerspectiveCamera) {
  camera.updateMatrixWorld();
  frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  for (const f of fish) {
    if (f.position.y >= SUBMERGED) continue;
    ball.center.copy(f.position);
    if (hiddenByWater(f.position.y, f.position.distanceTo(camera.position)) || !frustum.intersectsSphere(ball)) f.visible = false;
  }
}

/** The simplest level that stays within `tolerance` pixels, given the level in use now. */
export function chooseLevel(errors: readonly number[], pixelsPerMetre: number, tolerance: number, current: number): number {
  let level = Math.min(current, errors.length - 1);
  while (level > 0 && errors[level]! * pixelsPerMetre > tolerance) level--;
  while (level + 1 < errors.length && errors[level + 1]! * pixelsPerMetre <= tolerance * MARGIN) level++;
  return level;
}

/** Draws distant models with fewer triangles. Each picture (the view, the mirror image in the water, the shadows) has its own choice. Models without levels are left alone. */
export class Detail {
  private readonly parts: Part[] = [];
  private readonly owners: number[] = [];
  private readonly projected: Float64Array;
  private readonly mirrorPosition = new Vector3();
  private readonly renderShadows?: WebGLRenderer['shadowMap']['render'];

  constructor(private readonly renderer: WebGLRenderer | null, private readonly subjects: readonly Subject[]) {
    this.projected = new Float64Array(subjects.length);
    // Asset preparation is complete before Detail is constructed. Clones share
    // immutable level tables, so cache each distinct error table just once.
    const tables = new Map<readonly Level[], { errors: readonly number[]; shadow: number }>();
    subjects.forEach(({ model }, owner) => {
      const first = this.parts.length;
      model.traverse((o) => {
        const mesh = o as Mesh, levels = mesh.geometry?.userData.levels as Level[] | undefined;
        if (!levels) return;
        let table = tables.get(levels);
        if (!table) {
          const errors = levels.map(l => l.error);
          table = { errors, shadow: errors.filter(error => error <= SHADOW_ERROR).length - 1 };
          tables.set(levels, table);
        }
        this.parts.push({ mesh, levels, owner, at: { main: 0, mirror: 0 },
          ...table, savedGeometry: mesh.geometry, savedCastShadow: mesh.castShadow });
      });
      if (this.parts.length !== first) this.owners.push(owner);
    });
    // Shadows are drawn inside the first picture of a frame, after its surfaces have been listed, so they can use other levels without affecting it.
    if (!renderer) return; // Node renderer uses main-view LOD for its internal shadow passes.
    const { shadowMap } = renderer;
    this.renderShadows = shadowMap.render;
    if (this.parts.length) shadowMap.render = (...scene) => {
      for (const part of this.parts) {
        part.savedGeometry = part.mesh.geometry;
        part.savedCastShadow = part.mesh.castShadow;
      }
      try {
        for (const { mesh, levels, shadow, owner } of this.parts) {
          mesh.geometry = levels[shadow]!.geometry;
          mesh.castShadow &&= subjects[owner]!.model.position.y > SUBMERGED;
        }
        this.renderShadows!.apply(shadowMap, scene);
      } finally {
        for (const { mesh, savedGeometry, savedCastShadow } of this.parts) {
          mesh.geometry = savedGeometry;
          mesh.castShadow = savedCastShadow;
        }
      }
    };
  }

  /** Call before drawing a picture. `standing` is the index of the subject that carries the bear, which is always drawn in full, or -1. */
  use(view: View, camera: PerspectiveCamera, standing: number) {
    const scale = REFERENCE_HEIGHT / (2 * Math.tan((camera.fov * Math.PI) / 360));
    // NodeOcean reflects the world-space eye across the still-water plane (y=0).
    // Measure mirror error from that eye, not the main view. Keep the existing
    // reference-pixel tolerance, hysteresis and legacy renderer behavior.
    let position = camera.position;
    if (view === 'mirror' && this.renderer === null) {
      camera.getWorldPosition(this.mirrorPosition);
      this.mirrorPosition.y *= -1;
      position = this.mirrorPosition;
    }
    // A model drawn larger shows its errors larger.
    for (const owner of this.owners) {
      const { model, radius } = this.subjects[owner]!;
      // Mirrored and non-uniformly stretched icebergs are normal scenery.
      // The largest absolute axis bounds the projected geometric error.
      const extent = Math.max(Math.abs(model.scale.x), Math.abs(model.scale.y), Math.abs(model.scale.z));
      this.projected[owner] = (scale * extent) / Math.max(0.5, model.position.distanceTo(position) - radius * extent);
    }
    for (const part of this.parts) {
      const { tolerance, dives, model } = this.subjects[part.owner]!, full = view === 'main' && part.owner === standing;
      const blurred = view === 'mirror' || (dives && model.position.y < SUBMERGED);
      part.at[view] = full ? 0 : chooseLevel(part.errors, this.projected[part.owner]!, blurred ? BLURRED_TOLERANCE : tolerance, part.at[view]);
      part.mesh.geometry = part.levels[part.at[view]]!.geometry;
    }
  }

  /** Releases every level: the scene itself only knows the ones in use. */
  dispose(release: (geometry: BufferGeometry) => void = geometry => geometry.dispose()) {
    if (this.renderer && this.renderShadows) this.renderer.shadowMap.render = this.renderShadows;
    const released = new Set<BufferGeometry>();
    for (const { levels } of this.parts) for (const { geometry } of levels) {
      if (released.has(geometry)) continue;
      released.add(geometry);
      release(geometry);
    }
  }
}
