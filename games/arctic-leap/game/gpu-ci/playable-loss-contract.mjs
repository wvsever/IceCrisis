import { isDeepStrictEqual } from 'node:util';

const empty = v => Array.isArray(v) && v.length === 0;
const positive = v => Number.isSafeInteger(v) && v > 0;
const phase = (s,p) => s?.actual === 'webgpu' && s.graphics?.backend === 'webgpu' &&
  s.graphics.phase === p && s.graphics.startup?.requested === 'webgpu' &&
  s.graphics.startup.selected === 'webgpu' && s.graphics.startup.reason === 'native-webgpu' &&
  s.seed === 123 && Number.isSafeInteger(s.state?.tick) && s.state.tick >= 0;
const ready = s => phase(s,'ready') && s.paused === false && s.graphics.gpuFailure === null &&
  positive(s.graphics.gpuFramesCompleted) && s.graphics.nodePresentedFrames >= s.graphics.gpuFramesCompleted &&
  positive(s.drawn?.passes?.main?.calls) && positive(s.drawn?.passes?.main?.triangles);
const lost = s => phase(s,'lost') && s.paused === true && typeof s.graphics.gpuFailure === 'string' && !!s.graphics.gpuFailure;

// Terminal loss and explicit fresh session only. Never count this as an
// automatic state-preserving reconstruction or a canonical asset witness.
export function validPlayableLoss(v,head) {
  if (!/^[0-9a-f]{40}$/.test(head ?? '') || v?.head !== head || v.requested !== 'webgpu' ||
      v.status !== 'replacement-rejected-fresh-session' || v.fixture !== 'diagnostic-shapes' ||
      v.lossReason !== 'destroyed' || !ready(v.before) || !lost(v.frozen) ||
      v.frozen.state.tick < v.before.state.tick) return false;
  if (!positive(v.replacementRejections) || v.controls?.resume !== 0 || v.controls?.restart !== 0 || v.controls?.exit !== 1 ||
      v.frozen.graphics.recovery?.phase !== 'failed' || !lost(v.afterInput) ||
      v.afterInput.graphics.recovery?.phase !== 'failed' ||
      !isDeepStrictEqual(v.afterInput.state,v.frozen.state)) return false;
  if (v.disposed?.phase !== 'disposed' || v.disposed.canvasDetached !== true ||
      !isDeepStrictEqual(v.disposed.state,v.frozen.state) || v.oldAfterFresh?.phase !== 'disposed' ||
      !isDeepStrictEqual(v.oldAfterFresh.state,v.frozen.state)) return false;
  return v.distinctDevice === true && v.distinctCanvas === true && v.distinctView === true &&
    ready(v.fresh) && ready(v.freshFinal) && v.fresh.state.bear?.floe === 0 && v.fresh.state.score?.fish === 0 &&
    v.freshFinal.state.tick > v.fresh.state.tick &&
    v.freshFinal.graphics.gpuFramesCompleted > v.fresh.graphics.gpuFramesCompleted &&
    v.freshDisposed?.phase === 'disposed' && v.freshDisposed.canvasDetached === true &&
    v.freshLossReason === 'destroyed' && empty(v.errors) && empty(v.external);
}
