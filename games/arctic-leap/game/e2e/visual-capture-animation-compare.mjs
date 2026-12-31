/** VPT-01D: compare two locally retrieved animation scenario directories.
 * The VPT-01F provenance verifier remains the source of backend/model checks.
 * No artistic acceptance, artifact authenticity or pixel-equivalence claim.
 */
import { readFile, readdir, lstat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sha256 } from './runtime-evidence.mjs';
import { verifyCaptureProvenance } from './visual-provenance.mjs';

const require = (condition, message) => { if (!condition) throw Error('Animation comparison: ' + message); };
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const hex = (s,n) => typeof s === 'string' && s.length === n && /^[0-9a-f]+$/.test(s);
const validId = id => typeof id === 'string' && /^animation-(locomotion|catch|recovery)-[0-9]{5}$/.test(id);

/** Model-dependent diagnostic observations must not be used as camera
 * configuration. Keep every other camera field, including actual transform,
 * projection, target, clipping planes, lighting and isolation, exact. */
function cameraConfiguration(camera, settings) {
  require(camera && typeof camera === 'object', 'missing camera frame');
  if (!settings.diagnosticView) {
    require(camera.diagnostic === undefined, 'unexpected diagnostic view');
    return camera;
  }
  const diagnostic = camera.diagnostic;
  require(diagnostic?.view === settings.diagnosticView &&
    diagnostic.presentation?.surface === (settings.diagnosticSurface ?? 'coat') &&
    diagnostic.presentation?.light?.profile === (settings.diagnosticLight === 'neutral' ? 'vpt-neutral-v1' : settings.light) &&
    diagnostic.pose?.mode === settings.diagnosticPose, 'diagnostic camera/presentation mismatch');
  require(diagnostic.presentation.light && Array.isArray(diagnostic.presentation.meshes) &&
    (settings.diagnosticPose !== 'metrics' || (diagnostic.pose.overlaySegments === 0 &&
      Array.isArray(diagnostic.pose.joints) && diagnostic.pose.joints.length > 0 &&
      Array.isArray(diagnostic.pose.limbs) && diagnostic.pose.limbs.length === 4 &&
      Array.isArray(diagnostic.pose.pawContacts) && diagnostic.pose.pawContacts.length === 4)),
    'missing diagnostic observations');
  const { pose, presentation, ...framing } = diagnostic;
  // Only strip enumerated model observations; unknown future fields remain
  // strict comparison inputs until their semantics have been reviewed.
  const { shellLayers, furLocks, hiddenLocks, meshes, coatInputs, ...surface } = presentation;
  if (!pose) return { ...camera, diagnostic: { ...framing, presentation: surface } };
  const { joints, limbs, clips, pawContacts, ...poseConfig } = pose;
  return { ...camera, diagnostic: { ...framing, presentation: surface, pose: poseConfig } };
}

function requireProfile(plan,index,settings) {
  const profile = plan.profile ?? 'full';
  require((index.profile ?? 'full') === profile &&
    ['full','locomotion-qualification','locomotion-side-left','locomotion-side-right'].includes(profile),
    'animation profile mismatch');
  const view = profile === 'locomotion-side-left' ? 'left' : profile === 'locomotion-side-right' ? 'right' : undefined;
  require(plan.diagnosticView === view && index.diagnosticView === view && settings.diagnosticView === view &&
    settings.diagnosticPose === (view ? 'metrics' : undefined), 'animation view mismatch');
  if (profile !== 'full') require(plan.scenario === 'locomotion' &&
    same(plan.cases.map(c=>c.tick),[0,59,60,61,62,63,64]), 'incomplete bounded profile');
  return profile;
}

export async function readAnimation(directory) {
  const read = async (...parts) => {
    const path = join(directory, ...parts);
    const stat = await lstat(path);
    require(stat.isFile() && stat.size <= 64 * 1024 * 1024, 'invalid or oversized file ' + parts.join('/'));
    return readFile(path);
  };
  const json = async (...parts) => JSON.parse(await read(...parts));
  const plan = await json('animation-plan.json'), index = await json('animation-index.json');
  const run = await json('frames', 'capture-run.json');
  require(plan.protocol === 1 && index.protocol === 1 && ['locomotion','catch','recovery'].includes(plan.scenario) &&
    index.scenario === plan.scenario && sha256(JSON.stringify(plan)) === index.planSha256, 'plan identity mismatch');
  require(hex(run.checkout,40) && run.commit === run.checkout && index.checkout === run.checkout &&
    index.backend === run.settings.backend && same(index.model, run.settings.model) &&
    index.courseSha256 === run.courseSha256 && index.tapeSha256 === run.tapeSha256 &&
    plan.seed === run.settings.seed && same(plan.groups,index.groups) && same(plan.checkpoints,index.checkpoints),
    'plan/index/receipt mismatch');
  require(hex(run.courseSha256,64) && hex(run.tapeSha256,64) && Array.isArray(plan.tape) &&
    plan.tape.length > 0 && plan.tape.length <= 1500, 'invalid replay identity');
  require(Array.isArray(plan.cases) && plan.cases.length > 0 && plan.cases.length <= 64 &&
    plan.cases.length === run.captures.length && plan.cases.length === plan.checkpoints.length, 'incomplete case inventory');
  const profile = requireProfile(plan,index,run.settings);
  if (profile.startsWith('locomotion-side-')) require(run.motionAnalysis?.status === 'screened-for-review' &&
    same(run.motionAnalysis,index.motionAnalysis), 'side-on motion receipt mismatch');
  // Historical pre-telemetry evidence can still be inspected, but a declared
  // metrics sidecar must exist and bind the same immutable identities.
  if (index.animationObservationSchema !== undefined || index.metrics !== undefined) {
    require(index.animationObservationSchema === 1 && index.metrics?.file === 'animation-metrics.json' &&
      hex(index.metrics.sha256,64), 'missing motion metrics identity');
    const raw = await read('animation-metrics.json');
    require(sha256(raw) === index.metrics.sha256, 'motion metrics digest mismatch');
    const metrics = JSON.parse(raw);
    require(metrics.schema === 1 && metrics.checkout === run.checkout &&
      metrics.planSha256 === index.planSha256 && metrics.backend === index.backend &&
      same(metrics.model,index.model) && same(metrics.groups.map(g=>g.id),plan.groups.map(g=>g.id)),
      'motion metrics identity mismatch');
  }
  require((await lstat(join(directory,'frames'))).isDirectory(), 'invalid frames directory');
  const expectedFiles = new Set(), ids = new Set();
  for (const [i,c] of plan.cases.entries()) {
    const observed = run.captures[i], checkpoint = plan.checkpoints[i];
    require(validId(c.id) && c.id === 'animation-' + plan.scenario + '-' + String(c.tick).padStart(5,'0') &&
      !ids.has(c.id) && Number.isInteger(c.tick) && c.tick >= 0 && c.tick <= plan.tape.length &&
      (i === 0 || c.tick > plan.cases[i-1].tick) && c.hud === false, 'invalid or duplicate case');
    ids.add(c.id);
    require(observed.id === c.id && observed.tick === c.tick && observed.hud === c.hud &&
      observed.file === c.id + '.png' && checkpoint.id === c.id && checkpoint.tick === c.tick &&
      observed.frame.state.bear.mode === checkpoint.mode &&
      same(observed.frame.state.events.map(e => e.type),checkpoint.events) &&
      observed.frame.state.score.fish === checkpoint.scoreFish &&
      Math.abs(observed.frame.state.bear.catchCooldown - checkpoint.catchCooldown) <= 1e-8 &&
      observed.stateSha256 === sha256(JSON.stringify(observed.frame.state)), 'checkpoint mismatch ' + c.id);
    cameraConfiguration(observed.frame.camera,run.settings);
    expectedFiles.add(observed.file);
    const bytes = await read('frames', observed.file);
    require(bytes.length === observed.bytes && sha256(bytes) === observed.sha256 &&
      bytes.length >= 33 && bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a' &&
      bytes.readUInt32BE(8) === 13 && bytes.toString('ascii',12,16) === 'IHDR' &&
      bytes.readUInt32BE(16) === observed.width && bytes.readUInt32BE(20) === observed.height &&
      observed.width === run.settings.viewport.width * run.settings.dpr &&
      observed.height === run.settings.viewport.height * run.settings.dpr, 'original PNG mismatch ' + c.id);
  }
  require(plan.cases.at(-1).tick === plan.tape.length, 'truncated replay');
  require(Array.isArray(plan.groups) && plan.groups.length > 0 &&
    new Set(plan.groups.map(g => g.id)).size === plan.groups.length &&
    plan.groups.every(g => g.frames.length && new Set(g.frames).size === g.frames.length && g.frames.every(id => ids.has(id))) &&
    new Set(plan.groups.flatMap(g=>g.frames)).size === ids.size, 'invalid sequence groups');
  const pngs = (await readdir(join(directory,'frames'))).filter(f => /\.png$/i.test(f));
  require(pngs.length === expectedFiles.size && pngs.every(f=>expectedFiles.has(f)), 'unexpected PNG inventory');
  const provenance = verifyCaptureProvenance(run,run.build,run.runtimeAssets,{
    expectedHead:run.checkout, expectedBackend:index.backend, requireSoftware:false,
  });
  require(same(provenance,run.provenance), 'provenance receipt mismatch');
  return { plan,index,run };
}

/** Only exact matched configuration is eligible for a before/after review.
 * Model/checkout may differ deliberately; state, camera and environment may not. */
export function compareAnimation(before,after) {
  const a=before.run,b=after.run;
  const {model: modelA,...settingsA}=a.settings, {model: modelB,...settingsB}=b.settings;
  require(before.index.planSha256 === after.index.planSha256 &&
    a.courseSha256 === b.courseSha256 && a.tapeSha256 === b.tapeSha256 &&
    same(settingsA,settingsB) && a.browser === b.browser && a.userAgent === b.userAgent &&
    same(a.host,b.host), 'replay or presentation configuration mismatch');
  require(a.captures.length === b.captures.length && a.captures.length > 0, 'case count mismatch');
  const frames=a.captures.map((left,i)=>{
    const right=b.captures[i], pa=a.provenance.frames[i],pb=b.provenance.frames[i];
    require(left.id===right.id && left.tick===right.tick && left.hud===right.hud &&
      left.stateSha256===right.stateSha256 &&
      same(cameraConfiguration(left.frame.camera,a.settings),cameraConfiguration(right.frame.camera,b.settings)) &&
      same(left.frame.desiredCamera,right.frame.desiredCamera) &&
      pa.actualBackend===pb.actualBackend && pa.renderer===pb.renderer && pa.threeRevision===pb.threeRevision &&
      pa.environment===pb.environment && same(pa.adapter,pb.adapter) && same(pa.device,pb.device),
      'state, camera or renderer mismatch ' + left.id);
    return {id:left.id,tick:left.tick,before:{file:left.file,sha256:left.sha256},
      after:{file:right.file,sha256:right.sha256},identicalPng:left.sha256===right.sha256};
  });
  return {status:'matched-for-review',scenario:before.index.scenario,planSha256:before.index.planSha256,
    profile:before.index.profile ?? 'full',
    comparisonScope:a.checkout!==b.checkout ? 'cross-game-revision-context-only' :
      modelA.stage!==modelB.stage ? 'cross-stage-context-only' : 'same-game-and-stage',
    cameraComparison:'exact-framing-and-lighting; model observations excluded',
    before:{checkout:a.checkout,model:modelA},after:{checkout:b.checkout,model:modelB},frames,
    visualInspection:'NOT_ATTESTED',limitations:['PNG headers and hashes verified, not decoded pixels or artifact origin.',
      'Diagnostic pose, mesh and coat observations may differ deliberately; actual camera transform and lighting must match.',
      'Cross-game or cross-stage pairs are contextual, not a controlled adult revision comparison.',
      'A matched pair is not proof of improved or equivalent visual quality.']};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    require(process.argv.length===4,'usage: node e2e/visual-capture-animation-compare.mjs BEFORE AFTER');
    console.log(JSON.stringify(compareAnimation(await readAnimation(process.argv[2]),await readAnimation(process.argv[3])),null,2));
  } catch(error) { console.error(String(error)); process.exitCode=1; }
}
