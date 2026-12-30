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
