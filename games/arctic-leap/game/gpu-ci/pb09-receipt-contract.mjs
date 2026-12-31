// PB-09 controlled live-coat witness. This verifies recorded observations,
// not physical GPU performance, artistic acceptance or pixel parity.
export const PB09_TEST = 'PB-09 registered live fur optics and animated lighting on actual requested backend';
export const PB09_WITNESS = 'pb09-registered-live-optics';
export const PB09_SCOPE = 'registered DEV baseline; live node coat; controlled software GPU fixture; not production or physical GPU qualification';

const baseline = { distance: 'close', phase: 0.25, angle: 0.8, wet: 0, snow: 0 };
export const pb09Cases = Object.freeze([
  { ...baseline, name: 'close-dry' },
  { ...baseline, name: 'close-grazing', angle: 2.2, compare: 'close-dry' },
  { ...baseline, name: 'close-wet', wet: 1, compare: 'close-dry' },
  { ...baseline, name: 'close-snow', snow: 1, compare: 'close-dry' },
  { ...baseline, name: 'game-dry', distance: 'game' },
  { ...baseline, name: 'game-walk', distance: 'game', phase: 0.5, compare: 'game-dry' },
  { ...baseline, name: 'game-light', distance: 'game', phase: 0.5, angle: 2.2, compare: 'game-walk' },
  { ...baseline, name: 'far-dry', distance: 'far' },
  { ...baseline, name: 'far-grazing', distance: 'far', angle: 2.2, compare: 'far-dry' },
  { ...baseline, name: 'close-repeat', compare: 'close-dry' },
].map(Object.freeze));

const hash = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const positive = v => Number.isSafeInteger(v) && v > 0;
const finite = v => Number.isFinite(v);
const empty = v => Array.isArray(v) && v.length === 0;
const vector = v => Array.isArray(v) && v.length === 3 && v.every(finite);
const same = (a,b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v,i)=>v === b[i]);

// The arrays record every live named material slot, not just an authored scalar.
const dielectricSlot = m => m?.metalness === 0 && m.mapsPreserved === true;
const dielectric = d => !!d && [d.coat, d.mouth].every(slots =>
  Array.isArray(slots) && slots.length > 0 && slots.every(dielectricSlot)) && dielectricSlot(d.shell);
const sameDielectric = (d, a) => dielectric(d) && d.coat.length === a.coat.length &&
  d.mouth.length === a.mouth.length;

export function validPb09Receipt(v, head, backend) {
  if (!v || !['webgpu','webgl2'].includes(backend) || !/^[a-f0-9]{40}$/.test(head ?? '') ||
      v.head !== head || v.requested !== backend || v.actual !== backend || v.status !== 'rendered' ||
      typeof v.browser !== 'string' || !v.browser.trim() || v.scope !== PB09_SCOPE ||
      ![v.errors,v.external,v.failedResources].every(empty)) return false;
  const a = v.asset, identity = v.identity;
  if (a?.status !== 'ready' || a.actual !== backend || !hash(a.glbSha256) || !hash(a.levelsSha256) ||
      !identity || identity.approvedGlbSha256 !== a.glbSha256 ||
      identity.localGlbSha256 !== a.glbSha256 || identity.localLevelsSha256 !== a.levelsSha256 ||
      !dielectric(a.dielectric) || !finite(a.scale) || a.scale <= 0 || !positive(a.locks) || !Array.isArray(a.clips) || !a.clips.includes('walk') ||
      !Array.isArray(v.frames) || v.frames.length !== pb09Cases.length) return false;
  const byName = new Map();
  for (const [i, expected] of pb09Cases.entries()) {
    const f = v.frames[i];
    if (!f || f.actual !== backend || ['name','distance','phase','angle','wet','snow'].some(k=>f[k] !== expected[k]) ||
        !finite(f.meters) || f.meters <= 0 || !finite(f.duration) || f.duration <= 0 ||
        !finite(f.poseTime) || Math.abs(f.poseTime - f.duration * f.phase) > 0.005 ||
        !vector(f.camera) || !vector(f.sun) || f.width !== 320 || f.height !== 240 ||
        !sameDielectric(f.dielectric, a.dielectric) || f.locks !== a.locks || !positive(f.shellLayers) || !positive(f.shellBudget) || f.shellLayers > f.shellBudget ||
        !positive(f.draws) || !positive(f.triangles) || !finite(f.submissionMs) || f.submissionMs < 0 ||
        !finite(f.completedMs) || f.completedMs < f.submissionMs ||
        f.readback?.bytes !== f.width*f.height*4 || !positive(f.readback.distinctColors) ||
        f.readback.distinctColors <= 2 || f.readback.distinctColors > f.width*f.height ||
        !hash(f.readback.sha256) || f.file !== expected.name+'.png' || !hash(f.pngSha256)) return false;
    const first = v.frames[0];
    if (f.duration !== first.duration || f.shellBudget !== first.shellBudget) return false;
    const ref = expected.compare ? byName.get(expected.compare) : null, cmp = f.comparison;
    if (!ref) {
      if (expected.compare || cmp !== null) return false;
    } else {
      if (cmp?.reference !== expected.compare || !finite(cmp.meanAbsoluteRgb) ||
          cmp.meanAbsoluteRgb < 0 || cmp.meanAbsoluteRgb > 255 ||
          !Number.isSafeInteger(cmp.changedPixels) || cmp.changedPixels < 0 || cmp.changedPixels > f.width*f.height ||
          !same(f.camera,ref.camera) || f.meters !== ref.meters ||
          (f.angle === ref.angle ? !same(f.sun,ref.sun) : same(f.sun,ref.sun)) ||
          (cmp.changedPixels === 0) !== (cmp.meanAbsoluteRgb === 0) ||
          (cmp.changedPixels === 0) !== (f.readback.sha256 === ref.readback.sha256)) return false;
      if (expected.name === 'close-repeat') {
        if (cmp.meanAbsoluteRgb > 1 || f.draws !== ref.draws || f.triangles !== ref.triangles || f.shellLayers !== ref.shellLayers) return false;
      } else if (cmp.changedPixels === 0) return false;
    }
    byName.set(f.name,f);
  }
  const close=byName.get('close-dry'), game=byName.get('game-dry'), far=byName.get('far-dry');
  return close.meters <= game.meters && far.meters > close.meters &&
    far.shellLayers <= close.shellLayers && far.triangles <= close.triangles;
}
