import { isDeepStrictEqual as equal } from 'node:util';
const positive = n => Number.isSafeInteger(n) && n > 0;
const empty = v => Array.isArray(v) && v.length === 0;
const nonnegative = n => Number.isSafeInteger(n) && n >= 0;
function ready(s, backend) {
  const i=s?.identity,g=s?.graphics;
  return i?.actual===backend && positive(i.canvas) && positive(i.view) &&
    g?.backend===backend && g.phase==='ready' && g.startup?.requested===backend &&
    g.startup.selected===backend && s.seed===123 && s.canvasCount===1 &&
    positive(s.state?.tick) && s.state.tick>5 && s.aim && s.camera &&
    positive(s.drawn?.passes?.main?.calls) && positive(s.drawn?.passes?.main?.triangles) &&
    (backend==='webgpu' ? positive(i.device) && i.requestedDevice===true &&
      positive(i.requestedDeviceCount) && g.gpuFailure===null &&
      nonnegative(g.gpuFramesCompleted) && positive(g.nodePresentedFrames) :
      i.device===null && i.requestedDevice===false && i.requestedDeviceCount===0 && g.recovery?.phase==='idle' && g.recovery.generation===0);
}
export function validLiveRecovery(v,head,backend) {
  if (!['webgpu','webgl2'].includes(backend) || !/^[0-9a-f]{40}$/.test(head??'') ||
      v?.head!==head || v.requested!==backend || !empty(v.errors) || !empty(v.external) ||
      !ready(v.before,backend) || v.before.paused!==true ||
      v.disposed?.phase!=='disposed' || v.disposed.detached!==true || v.disposed.canvasCount!==0) return false;
  if (backend==='webgl2') return v.status==='webgl2-control-no-native-recovery' &&
    v.disposed.deviceLoss===null && v.after===undefined && v.loss===undefined;
  const a=v.before,b=v.after,r=v.resumed;
  if (v.status!=='native-game-device-destroyed-and-replaced' || v.loss!=='destroyed' ||
      v.oldDetached!==true || v.disposed.deviceLoss!=='destroyed' ||
      !ready(b,backend) || !ready(r,backend) || b.paused!==true || r.paused!==false) return false;
  return a.graphics.recovery?.phase==='idle' && a.graphics.recovery.generation===0 &&
    b.graphics.recovery?.phase==='recovered' && b.graphics.recovery.generation===1 &&
    positive(b.graphics.recovery.attempts) && b.graphics.recovery.failure===null &&
    b.graphics.lastDeviceLoss?.reason==='destroyed' && b.graphics.recoveryCleanupFailure===null &&
    b.identity.device!==a.identity.device && b.identity.canvas!==a.identity.canvas &&
    b.identity.view===a.identity.view && b.identity.requestedDeviceCount>a.identity.requestedDeviceCount &&
    equal(a.state,b.state) && equal(a.aim,b.aim) && equal(a.camera,b.camera) &&
    equal(r.identity,b.identity) && r.graphics.recovery?.generation===1 &&
    r.graphics.recovery.phase==='recovered' && r.graphics.recoveryCleanupFailure===null &&
    r.state.tick>a.state.tick+5 && r.graphics.gpuFramesCompleted>b.graphics.gpuFramesCompleted;
}
