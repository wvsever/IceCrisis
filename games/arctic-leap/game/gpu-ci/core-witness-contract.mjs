const empty = v => Array.isArray(v) && v.length === 0;
const text = v => typeof v === 'string' && v.trim().length > 0;
const pixel = (v, expected) => Array.isArray(v) && v.length === 4 && expected.every((n,i)=>v[i]===n);
const software = v => /swiftshader|llvmpipe|software/i.test(typeof v === 'string' ? v : '');
const messages = v => Array.isArray(v) && v.every(m => m && ['error','warning','info'].includes(m.type) && typeof m.message === 'string');
const browserEvidence = v => v.schema === 1 && text(v.browser) &&
  v.environment === 'CPU-runner software graphics; no hardware performance claim';
function origin(v) {
  try { return typeof v === 'string' ? new URL(v).origin : null; } catch { return null; }
}

const faultObserved = f => f?.installed === true && Array.isArray(f.calls) && f.calls.length > 0 &&
  f.calls.every(c=>c?.adapter===true && c.method==='requestDevice');
const positive = n => Number.isSafeInteger(n) && n > 0;
function validInjectedFailure(v) {
  const a=v?.automatic, f=v?.forced;
  return v?.kind==='request-device-rejection' && v.fixture==='diagnostic-shapes' &&
    faultObserved(a?.fault) && a.actual==='webgl2' && a.graphics?.backend==='webgl2' &&
    a.graphics.phase==='ready' && a.graphics.startup?.requested==='auto' &&
    a.graphics.startup.selected==='webgl2' && a.graphics.startup.reason==='initialization-failed' &&
    a.seed===123 && positive(a.tick) && positive(a.passes?.main?.calls) && positive(a.passes?.main?.triangles) &&
    a.canvasCount===1 && a.titleHidden===true && a.problemHidden===true &&
    v.disposed?.phase==='disposed' && v.disposed.detached===true &&
    faultObserved(f?.fault) && typeof f.problem==='string' && /Experimental WebGPU startup failed: initialization-failed|WebGPU initialization failed\./.test(f.problem) &&
    f.canvasCount===0 && f.titleHidden===false && f.gameHidden===true && f.hasDebugView===false && f.startEnabled===true;
}

// Revalidate the actual observations, not merely the test outcome and
// requested API label. No browser, npm dependency or network access required.
export function validCoreWitness(name, v, backend) {
  switch (name) {
    case 'capability': {
      const c = v.checks;
      if (!browserEvidence(v) || v.actual !== backend || v.status !== 'verified' ||
          v.secureContext !== true || v.error !== null || !pixel(c?.pixel,[255,0,0,255])) return false;
      if (backend === 'webgl2') return software(v.renderer);
      if (backend !== 'webgpu') return false;
      const a = v.adapter;
      return !!a && (a.isFallbackAdapter === true ||
        /swiftshader|llvmpipe|software|cpu/i.test([a.vendor,a.architecture,a.description].join(' '))) &&
        messages(c.compilation) && !c.compilation.some(m=>m.type==='error') &&
        c.compute === 42 && c.validation === null && empty(c.uncaptured) &&
        c.deviceLoss === 'destroyed' && c.reinitialize === true;
    }
    case 'game-startup':
      // Development-default startup must actually exercise its requested lane.
      // Injected fallback is a distinct negative witness, never native qualification.
      return browserEvidence(v) && v.secureContext === true && empty(v.external) && empty(v.errors) &&
        v.actual===backend && v.status==='backend-observed-startup-only' &&
        Array.isArray(v.startupSelections) && v.startupSelections.length===2 &&
        v.startupSelections.every(s=>s?.requested==='auto' && (backend==='webgpu'?
          s.reason==='native-webgpu':typeof s.reason==='string' && s.reason!=='native-webgpu' && s.reason.length>0)) &&
        (backend==='webgpu'?validInjectedFailure(v.injectedFailure):v.injectedFailure===undefined);
    case 'negative-shader-paths':
      if (v.actual !== backend || v.invalidShaderRejected !== true || v.recovered !== true) return false;
      if (backend === 'webgpu') return v.rejected === true && messages(v.messages) &&
        v.messages.some(m=>m.type==='error') && text(v.validation) && v.subsequentError === null;
      return backend === 'webgl2' && text(v.log) && v.error === 0 && pixel(v.pixel,[0,255,0,255]);
    case 'csp-negative-paths': {
      const violations = v.violations;
      const blocked = directives => violations.some(entry => entry && directives.includes(entry.directive) &&
        entry.disposition === 'enforce' && origin(entry.blocked) === 'https://gpu-ci.invalid');
      return v.localOK === true && v.fetchBlocked === true && v.scriptBlocked === true &&
        v.externalExecuted === false && empty(v.attempts) && Array.isArray(violations) &&
        blocked(['connect-src']) && blocked(['script-src','script-src-elem']);
    }
    case 'insecure-context':
      return v.protocol === 'http:' && v.secure === false && v.gpuExposed === false;
    default: return false;
  }
}
