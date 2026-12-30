/** Fixed comparison camera IDs. Local +Z points forward, +X is anatomical left.
 * Distances are fixed metres, not fitted to each revision's bounds. */
export const EXTENDED_DIAGNOSTIC_VIEWS = [
  'front-right-quarter',
  'rear-left-quarter',
  'rear-right-quarter',
  'elevated-rear',
  'head-front',
  'head-left',
  'head-right',
  'neck-shoulder-left',
  'neck-shoulder-right',
  'torso-left',
  'torso-right',
  'hindquarters',
  'forelimb-left',
  'forelimb-right',
  'hindlimb-left',
  'hindlimb-right',
] as const;
export const FEATURE_DIAGNOSTIC_VIEWS = [
  'eye-left', 'eye-right', 'eyelids-left', 'eyelids-right', 'ear-left', 'ear-right', 'fore-toes-claws-left', 'fore-toes-claws-right', 'hind-toes-claws-left', 'hind-toes-claws-right'
] as const;
export const DIAGNOSTIC_VIEWS = ['front', 'rear', 'left', 'right', 'three-quarter', 'elevated',
  'face', 'front-left-paw', 'front-right-paw', 'rear-left-paw', 'rear-right-paw', ...EXTENDED_DIAGNOSTIC_VIEWS, ...FEATURE_DIAGNOSTIC_VIEWS] as const;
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
