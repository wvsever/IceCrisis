import { PerspectiveCamera, Vector3, type Object3D } from 'three';
import { screenPoint } from './evidence';
import { BEAR_CAPSULE } from '../simulation/shapes';
import type { DiagnosticIsolationFrame } from '../rendering/diagnostic-isolation';
import type { BearPoseFrame } from '../rendering/diagnostic-bear-pose';
import type { DiagnosticSurfaceFrame } from '../rendering/diagnostic-bear-surface';

import { isDiagnosticView, type DiagnosticView } from './diagnostic-view';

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
  presentation?: DiagnosticSurfaceFrame;
  pose?: BearPoseFrame;
  isolation?: DiagnosticIsolationFrame;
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
    case 'front-right-quarter': azimuth = -Math.PI / 4; elevation = 0.25; break;
    case 'rear-left-quarter': azimuth = 3 * Math.PI / 4; elevation = 0.25; break;
    case 'rear-right-quarter': azimuth = -3 * Math.PI / 4; elevation = 0.25; break;
    case 'elevated-rear': azimuth = 3 * Math.PI / 4; elevation = Math.PI / 3; break;
    case 'head-front': case 'head-left': case 'head-right':
    case 'face':
      landmark = 'head';
      joint(model, landmark).localToWorld(target.set(0, 0.11, 0));
      azimuth = view === 'face' ? Math.PI / 8 : view === 'head-left' ? Math.PI / 2 : view === 'head-right' ? -Math.PI / 2 : 0;
      elevation = 0.14; distance = 0.85;
      break;
    case 'neck-shoulder-left': case 'neck-shoulder-right':
    case 'torso-left': case 'torso-right': case 'hindquarters':
    case 'forelimb-left': case 'forelimb-right': case 'hindlimb-left': case 'hindlimb-right': {
      const left = view.endsWith('-left'), side = left ? 'L' : 'R';
      let from: string, to: string;
      azimuth = (left ? 1 : -1) * Math.PI / 2;
      elevation = 0.12;
      if (view.startsWith('neck-shoulder')) {
        from = 'neck1'; to = 'upperarm.' + side; distance = 1.25;
      } else if (view.startsWith('torso')) {
        from = 'chest'; to = 'pelvis'; distance = 1.8;
      } else if (view === 'hindquarters') {
        from = 'thigh.L'; to = 'thigh.R'; distance = 1.3; azimuth = Math.PI; elevation = 0.22;
      } else if (view.startsWith('forelimb')) {
        from = 'upperarm.' + side; to = 'paw.' + side; distance = 1.2;
      } else {
        from = 'thigh.' + side; to = 'foot.' + side; distance = 1.2;
      }
      joint(model, from).getWorldPosition(target);
      target.lerp(joint(model, to).getWorldPosition(new Vector3()), 0.5);
      landmark = from + '+' + to;
      break;
    }
    case 'eye-left': case 'eye-right': case 'eyelids-left': case 'eyelids-right':
    case 'ear-left': case 'ear-right': {
      const left = view.endsWith('-left'), side = left ? 'L' : 'R', sign = left ? 1 : -1;
      if (view.startsWith('ear')) {
        landmark = 'ear.' + side;
        joint(model, landmark).getWorldPosition(target);
        // Ear base proxy; fixed framing retains the pinna and surrounding fur.
        azimuth = sign * Math.PI / 2; elevation = 0.30; distance = 0.48;
      } else {
        const lid = 'lid.' + side, lower = 'lidlow.' + side;
        landmark = view.startsWith('eyelids') ? lid + '+' + lower : lid;
        joint(model, lid).getWorldPosition(target);
        if (view.startsWith('eyelids')) target.lerp(joint(model, lower).getWorldPosition(new Vector3()), 0.5);
        // The rig interface places both lid pivots at the eye centre.
        azimuth = sign * (view.startsWith('eyelids') ? Math.PI / 3 : Math.PI / 6);
        elevation = 0.08; distance = 0.36;
      }
      break;
    }
    case 'fore-toes-claws-left': case 'fore-toes-claws-right':
    case 'hind-toes-claws-left': case 'hind-toes-claws-right': {
      const left = view.endsWith('-left'), side = left ? 'L' : 'R', sign = left ? 1 : -1;
      landmark = (view.startsWith('fore') ? 'fingers.' : 'toes.') + side;
      joint(model, landmark).getWorldPosition(target);
      // Aggregate digit-ball proxy, not a landmark on an individual claw.
      azimuth = sign * Math.PI / 4; elevation = 0.52; distance = 0.42;
      break;
    }
    case 'front-left-paw': case 'front-right-paw': case 'rear-left-paw': case 'rear-right-paw': {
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
