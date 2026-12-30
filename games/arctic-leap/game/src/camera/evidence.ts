import { Quaternion, Vector3, type PerspectiveCamera } from 'three';
import type { Vec3 } from '../simulation/math';
import type { BearMode } from '../simulation/simulation';
import type { DiagnosticCameraFrame } from './diagnostic-camera';

export interface ScreenPoint {
  ndc: [number, number, number] | null;
  inFrustum: boolean;
  depth: number;
}

/** Geometric projection only: neither mesh visibility nor HUD occlusion is implied. */
export function screenPoint(camera: PerspectiveCamera, point: Vec3): ScreenPoint {
  camera.updateMatrixWorld(true);
  const local = new Vector3(point.x, point.y, point.z).applyMatrix4(camera.matrixWorldInverse);
  const depth = -local.z;
  if (!Number.isFinite(depth) || depth <= 0) return { ndc: null, inFrustum: false, depth };
  const projected = new Vector3(point.x, point.y, point.z).project(camera);
  const ndc = projected.toArray();
  if (!ndc.every(Number.isFinite)) return { ndc: null, inFrustum: false, depth };
  return { ndc, inFrustum: ndc.every(v => Math.abs(v) <= 1), depth };
}

interface Pose {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  fov: number;
  aspect: number;
}

const pose = (camera: PerspectiveCamera): Pose => ({
  position: camera.position.toArray(), quaternion: camera.quaternion.toArray(), fov: camera.fov, aspect: camera.aspect,
});

export interface CameraFrame {
  tick: number;
  mode: BearMode;
  desired: Pose;
  resolved: Pose;
  correctionMetres: number;
  correctionRadians: number;
  bear: ScreenPoint;
  landing: ScreenPoint | null;
  diagnostic?: DiagnosticCameraFrame;
}

export function measureCamera(tick: number, mode: BearMode, desired: PerspectiveCamera, resolved: PerspectiveCamera,
  bear: Vec3, landing: Vec3 | null): CameraFrame {
  return {
    tick, mode, desired: pose(desired), resolved: pose(resolved),
    correctionMetres: desired.position.distanceTo(resolved.position),
    correctionRadians: desired.quaternion.angleTo(resolved.quaternion),
    bear: screenPoint(resolved, bear), landing: landing ? screenPoint(resolved, landing) : null,
  };
}

interface ModeSummary {
  frames: number;
  bearInFrustum: number;
  landingSamples: number;
  landingInFrustum: number;
  correctedFrames: number;
  maxCorrectionMetres: number;
  maxStepMetres: number;
  maxStepRadians: number;
}

const empty = (): ModeSummary => ({
  frames: 0, bearInFrustum: 0, landingSamples: 0, landingInFrustum: 0,
  correctedFrames: 0, maxCorrectionMetres: 0, maxStepMetres: 0, maxStepRadians: 0,
});

/** Constant-memory, debug-only aggregation; step sizes are per submitted/presented frame,
 * not velocities, and include player-controlled turns. Reset separates game sessions.
 */
export class CameraEvidence {
  private latest: CameraFrame | null = null;
  private byMode: Record<BearMode, ModeSummary> = { ice: empty(), air: empty(), swim: empty(), climb: empty() };

  reset() {
    this.latest = null;
    this.byMode = { ice: empty(), air: empty(), swim: empty(), climb: empty() };
  }

  record(frame: CameraFrame) {
    const stats = this.byMode[frame.mode], prior = this.latest;
    stats.frames++;
    if (frame.bear.inFrustum) stats.bearInFrustum++;
    if (frame.landing) {
      stats.landingSamples++;
      if (frame.landing.inFrustum) stats.landingInFrustum++;
    }
    if (frame.correctionMetres > 1e-6 || frame.correctionRadians > 1e-6) stats.correctedFrames++;
    stats.maxCorrectionMetres = Math.max(stats.maxCorrectionMetres, frame.correctionMetres);
    if (prior) {
      stats.maxStepMetres = Math.max(stats.maxStepMetres,
        new Vector3(...prior.resolved.position).distanceTo(new Vector3(...frame.resolved.position)));
      stats.maxStepRadians = Math.max(stats.maxStepRadians,
        new Quaternion(...prior.resolved.quaternion).angleTo(new Quaternion(...frame.resolved.quaternion)));
    }
    this.latest = frame;
  }

  snapshot() { return { latest: structuredClone(this.latest), byMode: structuredClone(this.byMode) }; }
}
export type CameraEvidenceSnapshot = ReturnType<CameraEvidence['snapshot']>;
