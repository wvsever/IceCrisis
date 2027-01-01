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
      !account(s.afterRuns,'ready',bytes,count,3,0,bytes) ||
      !account(s.afterRelease,'ready',bytes-8,count-2,4,0,bytes) ||
      !validResident(r,bytes-8,count-2) ||
      t?.pending!==0 || t.discarded!==0) return false;
  return s.enabled ? t.status==='available' && t.samples===1 && t.skipped===1 &&
    t.last?.label==='add' && Number.isFinite(t.last.milliseconds) && t.last.milliseconds>=0 :
    t.status==='unsupported' && t.samples===0 && t.skipped===0 && t.last===null;
}

function validResident(r,baseBytes,baseCount) {
  const q=r.resident, peak=baseBytes+48;
  if (!q || r.residentValidation!==null ||
    !account(q.baseline,'ready',peak,baseCount+3,4,0,peak)) return false;
  const run=(x,submissions,values)=>x?.cursor?.tick===5 && x.cursor.activeIndex===1 &&
    x.cursor.initialized===true && x.cursor.disposed===false &&
    account(x.beforeRead,'ready',peak,baseCount+3,submissions,0,peak) && eq(x.values,values);
  return run(q.first,9,[2581,3245,3189,2589]) && run(q.replay,15,[2581,3245,3189,2589]) &&
    run(q.alternate,21,[3221,2557,2613,3213]) &&
    account(r.residentReleased,'ready',baseBytes,baseCount,22,0,peak) &&
    account(r.scheduleDisposed,'disposed',0,0,22,0,peak);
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
    r.storageTextureValidation===null && eq(r.storageTexture?.values,[30,33,36,39]) &&
    eq(r.storageTexture?.order,['store','sample']) && r.storageTexture.textureBytes===16 &&
    r.storageTexture.textures===1 && r.storageTexture.allocatedDelta===48 &&
    r.storageTexture.submissions===2 && r.storageTexture.releasedDelta===0 && r.storageTexture.remainingTextures===0 &&
    r.storageTexture.pool?.reused===true && eq(r.storageTexture.pool.values,[30,33,36,39]) &&
    r.storageTexture.pool.submissions===2 && r.storageTexture.pool.reservedDelta===16 &&
    r.storageTexture.pool.trimmedDelta===0 && r.storageTexture.pool.report?.idleTextures===1 &&
    r.storageTexture.pool.report.idleBytes===16 && r.storageTexture.pool.report.activeTextures===0 &&
    r.storageTexture.pool.report.hits===1 && r.storageTexture.pool.report.misses===1 &&
    r.storageTexture.pool.report.evictions===0 &&
    eq(r.native,[17,20,23,26]) && eq(r.tsl,[7,11,15,19]) &&
    eq(draw?.order,['initialize','draw','zero','draw-empty']) &&
    eq(draw?.direct,[255,0,0,255]) && eq(draw?.indexed,[255,0,0,255]) &&
    eq(draw?.zeroInstances,[0,0,0,255]) && clean(draw.compilation) &&
    account(r.beforeRelease,'ready',76,5,1,2,76) &&
    account(r.afterRelease,'ready',16,1,1,2,76) &&
    account(r.afterDraw,'ready',16,1,5,2,76) &&
    account(r.afterLoss,'lost',0,0,5,2,76) &&
    account(r.replacement,'ready',0,0,0,0,0) &&
    r.fallbackCompute===false && r.staleRejected===true && r.replacementDevice===true && validSchedule(r);
}
