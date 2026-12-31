import type { DiagnosticView } from './diagnostic-view';

export type DiagnosticSurface = 'coat' | 'geometry' | 'wireframe';
export type DiagnosticLight = 'neutral';
export type DiagnosticPose = 'metrics' | 'skeleton';
export type DiagnosticEnvironment = 'isolated';
export interface DiagnosticPresentation { light?: DiagnosticLight; surface?: DiagnosticSurface; pose?: DiagnosticPose; environment?: DiagnosticEnvironment; cameraBatch?: true; cameraSequence?: true }

export const isDiagnosticSurface = (value: unknown): value is DiagnosticSurface =>
  value === 'coat' || value === 'geometry' || value === 'wireframe';

/** The caller must first authorize the diagnostic camera on a review build. */
export function diagnosticPresentation(view: DiagnosticView | undefined, light: unknown, surface: unknown, backend: unknown, pose?: unknown, environment?: unknown, cameraBatch?: unknown, cameraSequence?: unknown): DiagnosticPresentation {
  if (light !== undefined && light !== 'neutral') throw Error('Unsupported diagnostic lighting');
  if (surface !== undefined && !isDiagnosticSurface(surface)) throw Error('Unsupported diagnostic surface');
  if (pose !== undefined && pose !== 'metrics' && pose !== 'skeleton') throw Error('Unsupported diagnostic pose');
  if (cameraBatch !== undefined && cameraBatch !== true) throw Error('Unsupported diagnostic camera batch flag');
  if (cameraSequence !== undefined && (cameraSequence !== true || cameraBatch !== true))
    throw Error('Camera sequence requires explicit camera batch');
  if (cameraBatch && (!view || light !== 'neutral' || (surface !== 'geometry' && surface !== 'coat') || environment !== 'isolated' || pose !== undefined))
    throw Error('Camera batch requires isolated neutral geometry or coat without pose diagnostics');
  if (environment !== undefined && environment !== 'isolated') throw Error('Unsupported diagnostic environment');
  if ((light !== undefined || surface !== undefined || pose !== undefined || environment !== undefined) && !view) throw Error('Diagnostic presentation requires an authorized view');
  if (environment === 'isolated' && light !== 'neutral') throw Error('Isolated presentation requires neutral reference lighting');
  if (surface === 'wireframe' && backend !== 'webgl2') throw Error('Wireframe requires explicit WebGL 2');
  if (pose === 'skeleton' && backend !== 'webgl2') throw Error('Skeleton overlay requires explicit WebGL 2');
  return { ...(cameraSequence === true ? { cameraSequence: true as const } : {}), ...(cameraBatch === true ? { cameraBatch: true as const } : {}), ...(environment === 'isolated' ? { environment } : {}), ...(pose === 'metrics' || pose === 'skeleton' ? { pose } : {}), ...(light === 'neutral' ? { light } : {}), ...(isDiagnosticSurface(surface) ? { surface } : {}) };
}
