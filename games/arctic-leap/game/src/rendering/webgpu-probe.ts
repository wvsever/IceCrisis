/** Experimental isolated backend qualification, never selection of the playable scene. */
export type ProbeResult =
  | { status: 'not-requested' | 'insecure-context' | 'api-unavailable' | 'fallback' | 'initialization-failed' }
  | { status: 'webgpu-initialized' };

/** Three may initialize its WebGL backend successfully after a WebGPU failure. */
export function classifyBackend(backend: unknown): ProbeResult {
  return typeof backend === 'object' && backend !== null &&
    'isWebGPUBackend' in backend && backend.isWebGPUBackend === true
    ? { status: 'webgpu-initialized' } : { status: 'fallback' };
}

/** Use the actual Three renderer and its own adapter/device request; never request a second device. */
export async function probeWebGPU(): Promise<ProbeResult> {
  if (!globalThis.isSecureContext) return { status: 'insecure-context' };
  if (!('gpu' in navigator) || !navigator.gpu) return { status: 'api-unavailable' };
  try {
    const { WebGPURenderer } = await import('three/webgpu');
    const renderer = new WebGPURenderer({ antialias: false, powerPreference: 'high-performance' });
    try {
      await renderer.init();
      return classifyBackend(renderer.backend);
    } finally {
      renderer.dispose();
      renderer.domElement.remove();
    }
  } catch {
    return { status: 'initialization-failed' };
  }
}
