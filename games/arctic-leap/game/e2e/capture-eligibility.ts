/** Stable preflight reason codes for explicitly unsupported combinations.
 * Invalid data, a wrong checkout, missing assets and runtime errors remain
 * failures, never classified as unsupported or skipped. */
export type UnsupportedReason = 'backend-not-supported' | 'stage-not-supported' |
  'wireframe-requires-webgl2' | 'skeleton-requires-webgl2';
export class UnsupportedCaptureError extends Error {
  constructor(readonly code: UnsupportedReason, message: string) {
    super(message); this.name = 'UnsupportedCaptureError';
  }
}
export function requireSupportedCapture(settings: { backend: unknown; model?: { stage?: unknown };
    diagnosticSurface?: unknown; diagnosticPose?: unknown }) {
  if (typeof settings.backend === 'string' && !['webgpu', 'webgl2'].includes(settings.backend))
    throw new UnsupportedCaptureError('backend-not-supported', 'Unsupported rendering backend');
  if (typeof settings.model?.stage === 'string' && !['legacy-approved', 'DEV', 'TST'].includes(settings.model.stage))
    throw new UnsupportedCaptureError('stage-not-supported', 'Unsupported model stage: ' + settings.model.stage);
  if (settings.backend === 'webgpu' && settings.diagnosticSurface === 'wireframe')
    throw new UnsupportedCaptureError('wireframe-requires-webgl2', 'Wireframe requires explicit WebGL 2');
  if (settings.backend === 'webgpu' && settings.diagnosticPose === 'skeleton')
    throw new UnsupportedCaptureError('skeleton-requires-webgl2', 'Skeleton overlay requires explicit WebGL 2');
}
