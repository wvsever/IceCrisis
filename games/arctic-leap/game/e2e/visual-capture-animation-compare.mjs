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
      same(left.frame.camera,right.frame.camera) && same(left.frame.desiredCamera,right.frame.desiredCamera) &&
      pa.actualBackend===pb.actualBackend && pa.renderer===pb.renderer && pa.threeRevision===pb.threeRevision &&
      pa.environment===pb.environment && same(pa.adapter,pb.adapter) && same(pa.device,pb.device),
      'state, camera or renderer mismatch ' + left.id);
    return {id:left.id,tick:left.tick,before:{file:left.file,sha256:left.sha256},
      after:{file:right.file,sha256:right.sha256},identicalPng:left.sha256===right.sha256};
  });
  return {status:'matched-for-review',scenario:before.index.scenario,planSha256:before.index.planSha256,
    before:{checkout:a.checkout,model:modelA},after:{checkout:b.checkout,model:modelB},frames,
    visualInspection:'NOT_ATTESTED',limitations:['PNG headers and hashes verified, not decoded pixels or artifact origin.',
      'A matched pair is not proof of improved or equivalent visual quality.']};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    require(process.argv.length===4,'usage: node e2e/visual-capture-animation-compare.mjs BEFORE AFTER');
    console.log(JSON.stringify(compareAnimation(await readAnimation(process.argv[2]),await readAnimation(process.argv[3])),null,2));
  } catch(error) { console.error(String(error)); process.exitCode=1; }
}
