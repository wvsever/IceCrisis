import { Vector3, type DirectionalLight } from 'three';

/**
 * Stable directional shadow-map tracking in the light's view plane, not world X/Z.
 * A whole-texel translation preserves the projected sampling grid for static
 * surfaces while the bear and moving ice continue to cast current-frame shadows.
 * This only positions a cosmetic light; callers retain simulation and render-pass ownership.
 */
export interface ShadowTrackingDiagnostics {
  texel: [number, number];
  /** Residual fractional texels of the actual light target; zero is lattice alignment. */
  residual: [number, number];
  /** World-space displacement from the requested shadow focus, in metres. */
  focusError: number;
}

/** Artistic PCF footprint in the light view plane, not a physical penumbra
 * or a change to shadow-map resolution. Keep the existing filter topology. */
export const SUN_FILTER_METRES = 0.046875;

/** Bounded profile multiplier for the existing PCF filter. No change in
 * shadow map dimensions, filter topology, bias or depth convention. */
export const SUN_FILTER_MAX_SCALE = 1.5;

function validateFilterScale(scale: number): void {
  if (!Number.isFinite(scale) || scale < 1 || scale > SUN_FILTER_MAX_SCALE)
    throw new Error('Invalid shadow filter scale');
}

export function sunFilterRadius(dx: number, dy: number, scale = 1): number {
  if (![dx, dy].every(v => Number.isFinite(v) && v > 0)) throw new Error('Invalid shadow texel size');
  validateFilterScale(scale);
  return Math.min(6 * scale, Math.max(1, SUN_FILTER_METRES * scale / Math.max(dx, dy)));
}

export class StableSunShadow {
  private readonly sun: DirectionalLight;
  private readonly filterScale: number | null;
  private readonly preferredUp: Vector3;
  private readonly axis = new Vector3();
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly target = new Vector3();
  private dx = 0;
  private dy = 0;
  private focusError = 0;

  /** `filterScale`: null leaves how soft the edges are to whoever sets `shadow.radius`, such as the weather. */
  constructor(sun: DirectionalLight, filterScale: number | null = 1) {
    if (filterScale !== null) validateFilterScale(filterScale);
    this.sun = sun;
    this.filterScale = filterScale;
    this.preferredUp = sun.shadow.camera.up.clone();
  }

  follow(anchor: Readonly<{ x: number; y: number; z: number }>, direction: Vector3, distance = 35): void {
    const { camera, mapSize } = this.sun.shadow;
    const width = (camera.right - camera.left) / camera.zoom;
    const height = (camera.top - camera.bottom) / camera.zoom;
    const dx = width / mapSize.x, dy = height / mapSize.y;
    const length = Math.hypot(direction.x, direction.y, direction.z);
    if (![anchor.x, anchor.y, anchor.z, length, distance, dx, dy, camera.zoom, mapSize.x, mapSize.y].every(Number.isFinite)
      || length === 0 || distance <= 0 || camera.zoom <= 0 || mapSize.x <= 0 || mapSize.y <= 0 || dx <= 0 || dy <= 0) {
      throw new Error('Invalid directional shadow tracking parameters');
    }

    // Camera local +Z faces the sun. Match its view-plane basis even near the poles.
    this.axis.copy(direction).divideScalar(length);
    // Always derive the basis from the initial camera up. A prior near-pole
    // fallback must not change the shadow grid of a later ordinary profile.
    camera.up.copy(this.preferredUp);
    this.right.crossVectors(camera.up, this.axis);
    if (this.right.lengthSq() < 1e-12) {
      camera.up.set(0, 0, 1);
      if (Math.abs(this.axis.z) > 0.99) camera.up.set(1, 0, 0);
      this.right.crossVectors(camera.up, this.axis);
    }
    this.right.normalize();
    this.up.crossVectors(this.axis, this.right).normalize();

    this.target.set(anchor.x, anchor.y, anchor.z);
    const x = this.target.dot(this.right), y = this.target.dot(this.up);
    this.target.addScaledVector(this.right, Math.round(x / dx) * dx - x);
    this.target.addScaledVector(this.up, Math.round(y / dy) * dy - y);
    this.dx = dx;
    this.dy = dy;
    // Both scene backends use this tracker. Calibrate only the existing PCF radius.
    if (this.filterScale !== null) this.sun.shadow.radius = sunFilterRadius(dx, dy, this.filterScale);
    this.focusError = Math.hypot(this.target.x - anchor.x, this.target.y - anchor.y, this.target.z - anchor.z);
    // Keep the depth component continuous; only projected X/Y need texel alignment.
    this.sun.target.position.copy(this.target);
    this.sun.position.copy(this.target).addScaledVector(this.axis, distance);
    this.sun.target.updateMatrixWorld(true);
    this.sun.updateMatrixWorld(true);
  }

  /** Debug-only snapshot after follow(); no renderer or simulation state is changed. */
  diagnostics(): ShadowTrackingDiagnostics {
    if (this.dx <= 0 || this.dy <= 0) throw new Error('Shadow tracking has not been initialized');
    const x = this.sun.target.position.dot(this.right) / this.dx;
    const y = this.sun.target.position.dot(this.up) / this.dy;
    return { texel: [this.dx, this.dy], residual: [x - Math.round(x), y - Math.round(y)], focusError: this.focusError };
  }
}
