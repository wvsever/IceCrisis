import type { DiagnosticView } from './diagnostic-view';

export type DiagnosticSurface = 'coat' | 'geometry' | 'wireframe';
export type DiagnosticLight = 'neutral';
export interface DiagnosticPresentation { light?: DiagnosticLight; surface?: DiagnosticSurface }

export const isDiagnosticSurface = (value: unknown): value is DiagnosticSurface =>
  value === 'coat' || value === 'geometry' || value === 'wireframe';

/** The caller must first authorize the diagnostic camera on a review build. */
export function diagnosticPresentation(view: DiagnosticView | undefined, light: unknown, surface: unknown, backend: unknown): DiagnosticPresentation {
  if (light !== undefined && light !== 'neutral') throw Error('Unsupported diagnostic lighting');
  if (surface !== undefined && !isDiagnosticSurface(surface)) throw Error('Unsupported diagnostic surface');
  if ((light !== undefined || surface !== undefined) && !view) throw Error('Diagnostic presentation requires an authorized view');
  if (surface === 'wireframe' && backend !== 'webgl2') throw Error('Wireframe requires explicit WebGL 2');
  return { ...(light === 'neutral' ? { light } : {}), ...(isDiagnosticSurface(surface) ? { surface } : {}) };
}
