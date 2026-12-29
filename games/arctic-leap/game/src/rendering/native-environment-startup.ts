import { BackendStartupError, type SelectionReason, type StartupSelection } from './backend-selection';

export type EnvironmentFailure = 'scene-construction-failed' | 'scene-validation-failed' |
  'scene-initialization-timed-out' | 'scene-device-lost';

export const ENVIRONMENT_TIMEOUT_MS = 30000;

type EnvironmentDevice = Pick<GPUDevice, 'pushErrorScope' | 'popErrorScope' | 'lost' | 'queue'>;

/** The constructor is synchronous; only the submitted work and scope receipt are
 * asynchronous. A deadline does not cancel native GPU work. The caller must
 * dispose its attempt before starting another backend. */
export async function initializeNativeEnvironment(device: EnvironmentDevice, construct: () => void,
  isReady: () => boolean, milliseconds = ENVIRONMENT_TIMEOUT_MS): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    let submission: Promise<void> | undefined;
    let validation: Promise<GPUError | null> | undefined;
    device.pushErrorScope('validation');
    try {
      try { construct(); }
      catch { throw new BackendStartupError('scene-construction-failed'); }
      submission = device.queue.onSubmittedWorkDone();
      void submission.catch(() => {});
    } finally {
      validation = device.popErrorScope();
      void validation.catch(() => {});
    }
    const work = Promise.all([submission, validation]).then(([, error]) => {
      if (!isReady()) throw new BackendStartupError('scene-device-lost');
      if (error) throw new BackendStartupError('scene-validation-failed');
    });
    const lost = device.lost.then(() => { throw new BackendStartupError('scene-device-lost'); });
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new BackendStartupError('scene-initialization-timed-out')), milliseconds);
    });
    await Promise.race([work, lost, deadline]);
  } catch (error) {
    if (error instanceof BackendStartupError) throw error;
    throw new BackendStartupError(isReady() ? 'scene-validation-failed' : 'scene-device-lost');
  } finally { clearTimeout(timer); }
}

/** Rollback is a prerequisite, not a best-effort side effect. A partial scene
 * without an owner, failed cleanup, or a forced request must fail closed. */
export function environmentFallback(startup: StartupSelection, error: unknown,
  rollback: (() => void) | undefined): StartupSelection {
  if (!rollback) throw error;
  rollback();
  if (startup.requested !== 'auto' || !(error instanceof BackendStartupError)) throw error;
  const reason: SelectionReason = error.reason;
  if (reason !== 'scene-validation-failed' && reason !== 'scene-initialization-timed-out' && reason !== 'scene-device-lost' && reason !== 'first-frame-failed') throw error;
  return { requested: 'auto', selected: 'webgl2', reason };
}
