import type { GraphicsBackend } from './graphics';
import type { WebGPUOpenFailure } from './webgpu-graphics';

export type BackendRequest = 'auto' | GraphicsBackend;
export type SelectionReason = 'qualification-gate-closed' | 'explicit-webgl2' | 'profile-unsupported' |
  'native-webgpu' | 'device-requirements' | WebGPUOpenFailure |
  'scene-construction-failed' | 'scene-validation-failed' | 'scene-initialization-timed-out' | 'scene-device-lost' |
  'first-frame-failed' | 'first-frame-timed-out' | 'first-frame-device-lost';
export interface StartupSelection {
  requested: BackendRequest;
  selected: GraphicsBackend;
  reason: SelectionReason;
}

/** Release-controlled gate. Never derive qualification from URL flags, a probe, or CI alone.
 * GPU-10/WG-10 acceptance and complete-scene rollback must precede changing this value. */
export const AUTOMATIC_WEBGPU_QUALIFIED: boolean = false;

export function backendRequest(debug: boolean, value: string | null): BackendRequest {
  return debug && (value === 'webgpu' || value === 'webgl2') ? value : 'auto';
}

export class BackendStartupError extends Error {
  constructor(readonly reason: SelectionReason) {
    super('Explicit WebGPU startup failed: ' + reason);
    this.name = 'BackendStartupError';
  }
}

export interface AdmissionDevice {
  features: { has(feature: GPUFeatureName): boolean };
  limits: { maxTextureDimension2D: number; maxBindGroups: number };
}

/** The current baseline requires a shadow map that fits and standard bind-group capacity.
 * Timestamp queries are optional. Domain passes must supply additional verified requirements
 * before automatic activation; this is not a complete scene qualification. */
export function meetsDeviceRequirements(device: AdmissionDevice, shadowSize: number,
  requiredFeatures: readonly GPUFeatureName[] = []): boolean {
  return device.limits.maxTextureDimension2D >= shadowSize && device.limits.maxBindGroups >= 4 &&
    requiredFeatures.every(feature => device.features.has(feature));
}

type Session = { device: AdmissionDevice; dispose(): void };
type Open<T> = { status: 'ready'; session: T } | { status: WebGPUOpenFailure };
export type Admission<T> = { selection: StartupSelection; session?: T };

/** No gameplay state is created during admission. Forced WebGPU never silently falls back. */
export async function admitBackend<T extends Session>(requested: BackendRequest, qualified: boolean,
  profileSupported: boolean, shadowSize: number, open: () => Promise<Open<T>>): Promise<Admission<T>> {
  const fallback = (reason: SelectionReason): Admission<T> => {
    if (requested === 'webgpu') throw new BackendStartupError(reason);
    return { selection: { requested, selected: 'webgl2', reason } };
  };
  if (requested === 'webgl2') return fallback('explicit-webgl2');
  if (requested === 'auto' && !qualified) return fallback('qualification-gate-closed');
  if (!profileSupported) return fallback('profile-unsupported');
  const opened = await open().catch(() => ({ status: 'initialization-failed' as const }));
  if (opened.status !== 'ready') return fallback(opened.status);
  if (!meetsDeviceRequirements(opened.session.device, shadowSize)) {
    opened.session.dispose();
    return fallback('device-requirements');
  }
  return { selection: { requested, selected: 'webgpu', reason: 'native-webgpu' }, session: opened.session };
}
