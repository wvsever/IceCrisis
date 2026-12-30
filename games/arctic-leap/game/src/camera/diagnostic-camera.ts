import { PerspectiveCamera, Vector3, type Object3D } from 'three';
import { screenPoint } from './evidence';
import { BEAR_CAPSULE } from '../simulation/shapes';

/** Fixed comparison camera IDs. Local +Z points forward, +X is anatomical left.
 * Distances are fixed metres, not fitted to each revision's bounds. */
export const DIAGNOSTIC_VIEWS = ['front', 'rear', 'left', 'right', 'three-quarter', 'elevated',
  'face', 'front-left-paw', 'front-right-paw', 'rear-left-paw', 'rear-right-paw'] as const;
export type DiagnosticView = typeof DIAGNOSTIC_VIEWS[number];
export const isDiagnosticView = (value: unknown): value is DiagnosticView =>
  typeof value === 'string' && DIAGNOSTIC_VIEWS.some(view => view === value);

export function diagnosticCameraRequest(value: string | null, enabled: boolean, debug: boolean, hostname: string): DiagnosticView | undefined {
  if (value === null) return undefined;
  if (!enabled || !debug || !['localhost', '127.0.0.1', '[::1]'].includes(hostname))
    throw Error('Diagnostic camera requires explicit non-release loopback debug build');
  if (!isDiagnosticView(value)) throw Error('Unknown diagnostic camera view');
  return value;
}

function joint(model: Object3D, name: string) {
  const found = model.getObjectByName(name) ?? model.getObjectByName(name.replace('.', ''));
  if (!found) throw Error('Diagnostic camera landmark unavailable: ' + name);
  return found;
}

export interface DiagnosticCameraFrame {
  view: DiagnosticView;
  landmark: string;
  target: [number, number, number];
  targetProjection: ReturnType<typeof screenPoint>;
  near: number;
  far: number;
}

/** Read the posed render model; never move it, alter its bones, or fit the
 * camera to revision-specific bounds. Obstruction correction is deliberately
 * not used for these diagnostic views. Occlusion remains visible evidence. */
export function diagnosticCamera(view: DiagnosticView, model: Object3D, yaw: number, aspect: number) {
  if (!isDiagnosticView(view) || !Number.isFinite(yaw) || !Number.isFinite(aspect) || aspect <= 0)
    throw Error('Invalid diagnostic camera configuration');
  const target = model.getWorldPosition(new Vector3()).add(new Vector3(0, BEAR_CAPSULE.center[1], 0));
  let azimuth = 0, elevation = 0.12, distance = 2.8, landmark = 'root-centre-proxy';
  switch (view) {
    case 'front': break;
    case 'rear': azimuth = Math.PI; break;
    case 'left': azimuth = Math.PI / 2; break;
    case 'right': azimuth = -Math.PI / 2; break;
    case 'three-quarter': azimuth = Math.PI / 4; elevation = 0.25; break;
    case 'elevated': azimuth = Math.PI / 4; elevation = Math.PI / 3; break;
    case 'face':
      landmark = 'head';
      joint(model, landmark).localToWorld(target.set(0, 0.11, 0));
      azimuth = Math.PI / 8; elevation = 0.14; distance = 0.85;
      break;
    default: {
      const side = view.includes('left') ? 'L' : 'R', front = view.startsWith('front');
      const foot = (front ? 'paw.' : 'foot.') + side, toe = (front ? 'fingers.' : 'toes.') + side;
      joint(model, foot).getWorldPosition(target);
      target.lerp(joint(model, toe).getWorldPosition(new Vector3()), 0.5);
      landmark = foot + '+' + toe;
      azimuth = (front ? Math.PI / 4 : 3 * Math.PI / 4) * (side === 'L' ? 1 : -1);
      elevation = 0.32; distance = 0.6;
    }
  }
  if (!target.toArray().every(Number.isFinite)) throw Error('Invalid diagnostic landmark position');
  // Keep the lens constant and widen only the distance for narrow viewports.
  distance /= Math.min(1, aspect);
  const camera = new PerspectiveCamera(40, aspect, 0.04, 1300);
  const orbit = yaw + azimuth;
  camera.position.copy(target).add(new Vector3(Math.sin(orbit) * Math.cos(elevation),
    Math.sin(elevation), Math.cos(orbit) * Math.cos(elevation)).multiplyScalar(distance));
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
  const evidence: DiagnosticCameraFrame = { view, landmark, target: target.toArray(), targetProjection: screenPoint(camera, target),
    near: camera.near, far: camera.far };
  return { camera, evidence };
}
