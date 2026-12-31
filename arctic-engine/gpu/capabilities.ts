/** Actual initialized backend, not a requested browser flag or navigator.gpu presence. */
export type ShaderBackend = 'webgpu' | 'webgl2' | 'unknown';
export interface ShaderCapabilities {
  backend: ShaderBackend;
  compute: boolean;
  features: ReadonlySet<string>;
}

export function observedBackend(backend: unknown): ShaderBackend {
  if (typeof backend !== 'object' || backend === null) return 'unknown';
  const b = backend as { isWebGPUBackend?: boolean; isWebGLBackend?: boolean };
  if (b.isWebGPUBackend === true && b.isWebGLBackend !== true) return 'webgpu';
  if (b.isWebGLBackend === true && b.isWebGPUBackend !== true) return 'webgl2';
  return 'unknown';
}

/** The device that a renderer draws with, or null on WebGL 2. Here and not in `three-internals.ts`, because that one loads the code of the renderer. */
export const deviceOf = (renderer: { readonly backend: unknown }): GPUDevice | null => (renderer.backend as { device?: GPUDevice | null }).device ?? null;

/** Feature availability must come from the initialized device, not the adapter or quality preset. */
export function shaderCapabilities(backend: unknown, deviceFeatures: Iterable<string> = []): ShaderCapabilities {
  const actual = observedBackend(backend);
  return { backend: actual, compute: actual === 'webgpu', features: new Set(actual === 'webgpu' ? deviceFeatures : []) };
}

export interface ShaderRequirement {
  compute?: boolean;
  features?: readonly string[];
}

/** False means use an explicit cosmetic fallback or omit the optional pass. */
export function supportsShader(caps: ShaderCapabilities, requirement: ShaderRequirement): boolean {
  return caps.backend !== 'unknown'
    && (!requirement.compute || (caps.backend === 'webgpu' && caps.compute))
    && (requirement.features ?? []).every(feature => caps.backend === 'webgpu' && caps.features.has(feature));
}
