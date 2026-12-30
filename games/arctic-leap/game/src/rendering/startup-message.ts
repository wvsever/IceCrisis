import { AssetLoadError } from '../assets/load-error';
import { BackendStartupError, type SelectionReason } from './backend-selection';

const advice: Partial<Record<SelectionReason, string>> = {
  'insecure-context': 'WebGPU requires a trusted HTTPS connection.',
  'api-unavailable': 'This browser does not expose WebGPU. Update your desktop browser and enable hardware acceleration.',
  'adapter-unavailable': 'No usable WebGPU adapter was found. Check hardware acceleration and graphics drivers.',
  'device-requirements': 'The GPU does not meet the requested graphics limits. Choose a lower graphics quality or a smaller window.',
  'profile-unsupported': 'This lighting profile is not yet supported by the native WebGPU path. Choose daylight or golden hour.',
  'timed-out': 'WebGPU device initialization timed out. Try again or update your graphics driver.',
  'scene-initialization-timed-out': 'WebGPU scene initialization timed out. Try a lower graphics quality.',
  'first-frame-timed-out': 'WebGPU did not finish its first frame. Try a lower graphics quality or restart the browser.',
  'device-lost': 'The WebGPU device was lost during initialization. Restart the browser and check graphics drivers.',
  'scene-device-lost': 'The WebGPU device was lost while initializing the scene. Restart the browser and check graphics drivers.',
  'first-frame-device-lost': 'The WebGPU device was lost while drawing the first frame. Restart the browser and check graphics drivers.',
  'fallback': 'The renderer did not initialize native WebGPU.',
  'first-frame-failed': 'The first WebGPU frame did not pass validation. Try a lower graphics quality.',
  'scene-validation-failed': 'WebGPU scene initialization did not pass validation.',
  'scene-construction-failed': 'The WebGPU scene could not be constructed.',
  'initialization-failed': 'WebGPU initialization failed. Check hardware acceleration and graphics drivers.',
};

export function startupMessage(error: unknown, forcedWebGPU: boolean): string {
  const diagnostic = 'To try WebGL 2 explicitly, use ?debug&backend=webgl2.';
  if (error instanceof BackendStartupError) {
    return (advice[error.reason] ?? 'Graphics initialization failed.') + ' ' + diagnostic;
  }
  if (error instanceof AssetLoadError) return 'The models of the game could not be loaded. Check your connection and press Start again.';
  if (forcedWebGPU) return 'WebGPU startup failed. ' + diagnostic;
  return 'The game could not start. Use a current desktop browser with hardware acceleration enabled and WebGPU or WebGL 2 support.';
}
