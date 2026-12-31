export const AR01_TEST = 'AR-01 native TSL and indirect compute execute on the admitted device';
export const AR01_WITNESS = 'ar01-native-compute';
const empty = x => Array.isArray(x) && x.length === 0;
const eq = (a,b) => Array.isArray(a) && a.length === b.length && a.every((v,i)=>v===b[i]);
const clean = a => Array.isArray(a) && a.every(m=>m && ['info','warning'].includes(m.type) && typeof m.message==='string');
const software = a => a?.isFallbackAdapter === true ||
  /swiftshader|llvmpipe|software|cpu/i.test([a?.vendor,a?.architecture,a?.description].join(' '));
const account = (s,phase,bytes,count,submissions,tsl,peak) => s?.phase === phase &&
  s.limit === 4096 && s.reservedBytes === bytes && s.resourceCount === count &&
  s.submissions === submissions && s.tslDispatches === tsl && s.peakReservedBytes === peak &&
  s.uncapturedErrors === 0 && s.lastError === null &&
  (submissions+tsl===0?s.lastCpuSubmitMs===null:Number.isFinite(s.lastCpuSubmitMs)&&s.lastCpuSubmitMs>=0);

function validSchedule(r) {
  const s=r.schedule, t=s?.timing;
  if (!s || !Array.isArray(r.replacementFeatures) || r.scheduleValidation!==null ||
    !eq(s.order,['add','multiply']) || s.plan?.runs!==3 || s.plan.lastTick!==3 || s.value!==159 ||
    s.enabled!==r.replacementFeatures.includes('timestamp-query')) return false;
  const bytes=s.enabled?40:8, count=s.enabled?4:2;
  if (!account(s.baseline,'ready',bytes,count,0,0,bytes) ||
      !account(s.afterRuns,'ready',bytes,count,6,0,bytes) ||
      !account(s.afterRelease,'ready',bytes-8,count-2,7,0,bytes) ||
      !account(r.scheduleDisposed,'disposed',0,0,7,0,bytes) ||
      t?.pending!==0 || t.discarded!==0) return false;
  return s.enabled ? t.status==='available' && t.samples===1 && t.skipped===1 &&
    t.last?.label==='add' && Number.isFinite(t.last.milliseconds) && t.last.milliseconds>=0 :
    t.status==='unsupported' && t.samples===0 && t.skipped===0 && t.last===null;
}

/** Functional software evidence only. Exact-head and observed backend are mandatory. */
export function validAr01Receipt(value,head,backend) {
  const r=value?.result, c=r?.capabilities, draw=r?.draw;
  return backend==='webgpu' && /^[a-f0-9]{40}$/.test(head ?? '') &&
    value?.head===head && value.requested===backend && typeof value.browser==='string' && value.browser.length>0 &&
    empty(value.errors) && r?.actual===backend && r.status==='executed' &&
    software(r.identity?.adapter) && typeof r.identity?.threeRevision==='string' &&
    c?.backend===backend && Array.isArray(c.features) && c.indirectDispatch===true && c.indirectDraw===true &&
    Number.isSafeInteger(c.maxBufferSize) && c.maxBufferSize>=36 &&
    Number.isSafeInteger(c.maxStorageBufferBindingSize) && c.maxStorageBufferBindingSize>=36 &&
    Number.isSafeInteger(c.maxComputeWorkgroupsPerDimension) && c.maxComputeWorkgroupsPerDimension>=4 &&
    empty(r.errors) && r.validation===null && clean(r.compilation) &&
    eq(r.native,[17,20,23,26]) && eq(r.tsl,[7,11,15,19]) &&
    eq(draw?.direct,[255,0,0,255]) && eq(draw?.indexed,[255,0,0,255]) &&
    eq(draw?.zeroInstances,[0,0,0,255]) && clean(draw.compilation) &&
    account(r.beforeRelease,'ready',76,5,1,2,76) &&
    account(r.afterRelease,'ready',16,1,1,2,76) &&
    account(r.afterDraw,'ready',16,1,2,2,76) &&
    account(r.afterLoss,'lost',0,0,2,2,76) &&
    account(r.replacement,'ready',0,0,0,0,0) &&
    r.fallbackCompute===false && r.staleRejected===true && r.replacementDevice===true && validSchedule(r);
}
