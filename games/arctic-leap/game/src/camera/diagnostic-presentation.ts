import type { DiagnosticView } from './diagnostic-view';

export type DiagnosticSurface = 'coat' | 'geometry' | 'wireframe';
export type DiagnosticLight = 'neutral';
export type DiagnosticPose = 'metrics' | 'skeleton';
export interface DiagnosticPresentation { light?: DiagnosticLight; surface?: DiagnosticSurface; pose?: DiagnosticPose }

export const isDiagnosticSurface = (value: unknown): value is DiagnosticSurface =>
  value === 'coat' || value === 'geometry' || value === 'wireframe';

/** The caller must first authorize the diagnostic camera on a review build. */
export function diagnosticPresentation(view: DiagnosticView | undefined, light: unknown, surface: unknown, backend: unknown, pose?: unknown): DiagnosticPresentation {
  if (light !== undefined && light !== 'neutral') throw Error('Unsupported diagnostic lighting');
  if (surface !== undefined && !isDiagnosticSurface(surface)) throw Error('Unsupported diagnostic surface');
  if (pose !== undefined && pose !== 'metrics' && pose !== 'skeleton') throw Error('Unsupported diagnostic pose');
  if ((light !== undefined || surface !== undefined || pose !== undefined) && !view) throw Error('Diagnostic presentation requires an authorized view');
  if (surface === 'wireframe' && backend !== 'webgl2') throw Error('Wireframe requires explicit WebGL 2');
  if (pose === 'skeleton' && backend !== 'webgl2') throw Error('Skeleton overlay requires explicit WebGL 2');
  return { ...(pose === 'metrics' || pose === 'skeleton' ? { pose } : {}), ...(light === 'neutral' ? { light } : {}), ...(isDiagnosticSurface(surface) ? { surface } : {}) };
}
