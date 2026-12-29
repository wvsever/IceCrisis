import { BackendStartupError } from './backend-selection';

export const FIRST_FRAME_TIMEOUT_MS = 30000;
type FirstFrameDevice = Pick<GPUDevice, 'pushErrorScope' | 'popErrorScope' | 'lost' | 'addEventListener' | 'removeEventListener'>;

/** Qualify an actual scene presentation before activating the game. The timeout
 * bounds the wait, not native compilation. A timed-out/lost attempt may still
 * own pending work and is therefore not eligible for same-start fallback. */
export async function qualifyFirstFrame(device: FirstFrameDevice, render: () => void | Promise<void>,
  isReady: () => boolean, presented: () => boolean, milliseconds = FIRST_FRAME_TIMEOUT_MS): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let uncaptured = false, opened = false, scope: Promise<GPUError | null> | undefined;
  const onError = () => { uncaptured = true; };
  const closeScope = () => scope ??= Promise.resolve().then(() => device.popErrorScope());
  if (!isReady()) throw new BackendStartupError('first-frame-device-lost');
  device.addEventListener('uncapturederror', onError);
  try {
    device.pushErrorScope('validation');
    opened = true;
    const work = (async () => {
      let failed = false;
      try { await render(); } catch { failed = true; }
      try {
        const validation = await closeScope();
        if (!isReady()) throw new BackendStartupError('first-frame-device-lost');
        if (failed || validation || uncaptured || !presented()) throw new BackendStartupError('first-frame-failed');
      } catch (error) {
        if (error instanceof BackendStartupError) throw error;
        throw new BackendStartupError(isReady() ? 'first-frame-failed' : 'first-frame-device-lost');
      }
    })();
    const loss = device.lost.then(() => { throw new BackendStartupError('first-frame-device-lost'); });
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new BackendStartupError('first-frame-timed-out')), milliseconds);
    });
    await Promise.race([work, loss, deadline]);
  } finally {
    clearTimeout(timer);
    device.removeEventListener('uncapturederror', onError);
    // If native compilation is still pending, observe late scope rejection.
    // The caller retires the device; no second backend can start on this path.
    if (opened && !scope) void closeScope().catch(() => {});
  }
}
