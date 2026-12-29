import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const positive = value => Number.isSafeInteger(value) && value > 0;
const empty = value => Array.isArray(value) && value.length === 0;
const draws = passes => positive(passes?.main?.calls) && positive(passes?.main?.triangles);
const ready = (graphics, backend) => graphics?.backend === backend && graphics.phase === 'ready';
const native = (graphics, tick) => ready(graphics, 'webgpu') && graphics.gpuFailure === null &&
  graphics.gpuFramesCompleted === tick + 1 && Number.isSafeInteger(graphics.nodePresentedFrames) &&
  graphics.nodePresentedFrames >= tick + 1;

function validBuild(build, head) {
  if (build?.status !== 'hashed-static-build' || build.commit !== head ||
      !hash(build.lockfileSha256) || !hash(build.digest) || !Array.isArray(build.files)) return false;
  const paths = new Set();
  for (const f of build.files) {
    if (typeof f?.path !== 'string' || f.path.includes('\\') ||
        f.path.split('/').some(part => !part || part === '.' || part === '..') ||
        paths.has(f.path) || !Number.isSafeInteger(f.bytes) || f.bytes < 0 || !hash(f.sha256)) return false;
    paths.add(f.path);
  }
  const sorted = [...build.files].sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  return paths.has('index.html') && createHash('sha256').update(JSON.stringify(sorted)).digest('hex') === build.digest;
}

// This is the existing GPU-10 short daylight replay, not a complete crossing,
// asset-response attestation, physical hardware benchmark or artistic review.
export function validPlayableParity(value, head) {
  if (!/^[0-9a-f]{40}$/.test(head ?? '') || value?.schema !== 1 ||
      value.replayContractVersion !== 1 || value.commit !== head ||
      value.seed !== 20261227 || value.quality !== 'low' || value.environment !== 'software CPU runner' ||
      !validBuild(value.build, head) || !Array.isArray(value.plannedTape) || value.plannedTape.length !== 80) return false;
  const length = value.plannedTape.length;
  for (const [run, backend] of [[value.webgl,'webgl2'],[value.webgpu,'webgpu']]) {
    const identity = run?.identity;
    if (typeof run?.browser !== 'string' || !run.browser || identity?.canvasContext !== backend ||
        !ready(identity.graphics, backend) || identity.light !== 'daylight' || identity.course?.seed !== value.seed ||
        run.initial?.tick !== 0 || !isDeepStrictEqual(run.initial, run.restarted) ||
        !empty(run.errors) || !empty(run.external) ||
        !Array.isArray(run.controls) || run.controls.length !== length ||
        !Array.isArray(run.trace) || run.trace.length !== length ||
        !run.trace.every((state,i)=>state?.tick===i+1) ||
        !ready(run.final?.graphics,backend) || !draws(run.final?.drawn?.passes) ||
        !Array.isArray(run.shots) || run.shots.length !== 4) return false;
    if (backend === 'webgpu' && (!native(identity.graphics,0) || !native(run.final.graphics,length))) return false;
    for (const [i,tick] of [0,18,19,length].entries()) {
      const shot=run.shots[i];
      if (shot?.tick !== tick || shot.file !== backend+'-tick-'+tick+'.png' ||
          !positive(shot.bytes) || !hash(shot.sha256) || !ready(shot.graphics,backend) ||
          !draws(shot.passes) || (backend === 'webgpu' && !native(shot.graphics,tick))) return false;
    }
  }
  const a=value.webgl,b=value.webgpu;
  return a.browser===b.browser &&
    ['course','aim','viewport','userAgent','light'].every(field=>isDeepStrictEqual(a.identity[field],b.identity[field])) &&
    ['initial','controls','trace','restarted'].every(field=>isDeepStrictEqual(a[field],b[field]));
}
