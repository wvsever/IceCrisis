/** VPT-01E strict environmental comparison. Local files only; artifact origin
 * and full image decoding are VPT-01G responsibilities. No artistic judgement. */
import { readFileSync } from 'node:fs';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';
import { sha256 } from './runtime-evidence.mjs';
import { verifyCaptureProvenance } from './visual-provenance.mjs';

const require = (ok, message) => { if (!ok) throw Error('Environmental comparison: ' + message); };
const hex = (s,n) => typeof s === 'string' && s.length === n && /^[0-9a-f]+$/.test(s);
const validId = id => typeof id === 'string' && /^env-[a-z0-9-]{1,76}$/.test(id);
const byId = rows => {
  require(Array.isArray(rows) && rows.length > 0 && rows.length <= 3, 'invalid case count');
  const map = new Map(rows.map(row => [row.id,row]));
  require(map.size === rows.length && rows.every(row => validId(row.id)), 'duplicate or invalid case ID');
  return map;
};

const registry = JSON.parse(readFileSync(new URL('./visual-capture-environment-registry.json', import.meta.url), 'utf8'));
function requireRegisteredPlan(plan) {
  require(registry.schemaVersion === 1 && registry.catalogueVersion === plan.version, 'unsupported catalogue registry');
  const entry = registry.slices.find(s => s.id === plan.slice?.id);
  require(entry, 'unknown environmental slice');
  const {caseIds,...slice} = entry;
  require(same(slice,plan.slice), 'unregistered slice configuration');
  const cases = byId(plan.cases);
  require(cases.size === caseIds.length && caseIds.every(id=>cases.has(id)), 'incomplete registered case inventory');
  return cases;
}

export function validateEnvironmentReceipts(plan,index,run) {
  require(plan.version === 1 && index.version === 1 && run.captureProtocol === 1 &&
    index.planSha256 === sha256(JSON.stringify(plan)), 'plan digest or protocol mismatch');
  require(hex(run.checkout,40) && run.commit === run.checkout && index.checkout === run.checkout &&
    run.status === 'captured' && same(plan.slice,index.slice) && same(plan.settings,index.settings) &&
    same(run.settings,index.settings) && index.engineReceipt === 'originals/capture-run.json' &&
    same(plan.unsupported,index.unsupported), 'plan/index/receipt identity mismatch');
  const s = run.settings, slice = plan.slice;
  require(typeof slice.id === 'string' && slice.seed === s.seed && slice.light === s.light &&
    slice.quality === s.quality && slice.camera === s.camera && !s.diagnosticView &&
    s.dpr === 1 && ((s.viewport.width === 1920 && s.viewport.height === 1080) ||
      (s.viewport.width === 640 && s.viewport.height === 360)), 'slice or review dimensions mismatch');
  require(hex(run.courseSha256,64) && hex(run.tapeSha256,64) &&
    index.courseSha256 === run.courseSha256 && index.tapeSha256 === run.tapeSha256 &&
    hex(index.assetsDigest,64) && index.assetsDigest === run.assets.digest, 'replay or asset identity mismatch');
  const planned = requireRegisteredPlan(plan), indexed = byId(index.cases), observed = byId(run.captures);
  require(planned.size === indexed.size && planned.size === observed.size, 'case inventory mismatch');
  for (const [id,p] of planned) {
    const i = indexed.get(id), c = observed.get(id);
    require(i && c && Number.isInteger(p.tick) && p.tick >= 0 && p.tick <= 1400 &&
      typeof p.hud === 'boolean' && i.tick === p.tick && c.tick === p.tick &&
      i.hud === p.hud && c.hud === p.hud && c.file === id + '.png' &&
      i.file === 'originals/' + c.file && hex(c.sha256,64) && i.sha256 === c.sha256 &&
      Number.isSafeInteger(c.bytes) && c.bytes > 0 && i.bytes === c.bytes &&
      c.width === s.viewport.width && c.height === s.viewport.height &&
      i.width === c.width && i.height === c.height &&
      i.stateSha256 === c.stateSha256 && c.stateSha256 === sha256(JSON.stringify(c.frame.state)) &&
      c.frame.state.tick === p.tick && c.frame.camera?.tick === p.tick &&
      same(i.camera,c.frame.camera) && i.actualBackend === s.backend &&
      c.frame.graphics.backend === s.backend && c.frame.context === s.backend &&
      c.frame.drawn.quality === s.quality && same(i.intendedTargets,p.targets) &&
      same(i.witness,p.witness ?? null) && i.visualDisposition === 'unreviewed', 'case receipt mismatch ' + id);
  }
  const provenance = verifyCaptureProvenance(run,run.build,run.runtimeAssets,{
    expectedHead:run.checkout,expectedBackend:s.backend,requireSoftware:false,expectedPaths:plan.expectedPaths,
  });
  require(same(provenance,run.provenance), 'provenance mismatch');
  return {plan,index,run};
}

export async function readEnvironment(directory) {
  const read = async (...parts) => {
    const path = join(directory,...parts), stat = await lstat(path);
    require(stat.isFile() && stat.size > 0 && stat.size <= 64 * 1024 * 1024,
      'invalid or oversized file ' + parts.join('/'));
    return readFile(path);
  };
  require((await lstat(directory)).isDirectory() &&
    (await lstat(join(directory,'originals'))).isDirectory(), 'invalid evidence directory');
  const json = async (...parts) => JSON.parse(await read(...parts));
  const evidence = validateEnvironmentReceipts(await json('environment-plan.json'),
    await json('environment-index.json'),await json('originals','capture-run.json'));
  const expected = new Set(evidence.run.captures.map(c => c.file));
  const files = (await readdir(join(directory,'originals'))).filter(f => /\.png$/i.test(f));
  require(files.length === expected.size && files.every(f => expected.has(f)), 'unexpected PNG inventory');
  for (const c of evidence.run.captures) {
    const bytes = await read('originals',c.file);
    require(bytes.length === c.bytes && sha256(bytes) === c.sha256 && bytes.length >= 33 &&
      bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a' &&
      bytes.readUInt32BE(8) === 13 && bytes.toString('ascii',12,16) === 'IHDR' &&
      bytes.readUInt32BE(16) === c.width && bytes.readUInt32BE(20) === c.height,
      'original PNG mismatch ' + c.id);
  }
  return evidence;
}

/** Strict comparisons permit intended shader/build changes, not silent changes
 * in camera, simulation, model, environment or loaded asset dependencies. */
export function compareEnvironment(before,after,allowedAssetChanges = []) {
  requireRegisteredPlan(before.plan);
  requireRegisteredPlan(after.plan);
  const a=before.run,b=after.run;
  const {model:modelA,...settingsA}=a.settings, {model:modelB,...settingsB}=b.settings;
  const {selectionCommit:selectionA,...bearA}=modelA, {selectionCommit:selectionB,...bearB}=modelB;
  require(same(bearA,bearB), 'bear stage or revision mismatch');
  require(same(before.plan.slice,after.plan.slice) && same(before.plan.cases,after.plan.cases) &&
    a.courseSha256 === b.courseSha256 && a.tapeSha256 === b.tapeSha256 &&
    same(settingsA,settingsB) && a.browser === b.browser && a.userAgent === b.userAgent &&
    same(a.host,b.host), 'replay or presentation configuration mismatch');
  const inventory = r => new Map(r.runtimeAssets.sessions[0].files.map(f=>[f.path,{bytes:f.bytes,sha256:f.sha256}]));
  const assetsA=inventory(a),assetsB=inventory(b);
  require(assetsA.size===assetsB.size && [...assetsA.keys()].every(p=>assetsB.has(p)), 'asset inventory mismatch');
  const changes = [...assetsA.keys()].filter(p=>!same(assetsA.get(p),assetsB.get(p))).sort();
  require(Array.isArray(allowedAssetChanges) && allowedAssetChanges.every(p =>
    typeof p === 'string' && /^models\/(arctic-fish|ice-floe-[a-e]|iceberg)\.glb$/.test(p)) &&
    new Set(allowedAssetChanges).size === allowedAssetChanges.length &&
    same(changes,[...allowedAssetChanges].sort()), 'undeclared or unsupported asset changes: ' + changes.join(', '));
  const left=byId(a.captures),right=byId(b.captures);
  require(left.size===right.size && left.size===before.plan.cases.length &&
    before.plan.cases.every(c=>left.has(c.id)&&right.has(c.id)), 'case count mismatch');
  const pa=byId(a.provenance.frames),pb=byId(b.provenance.frames);
  const frames=[...left].sort(([x],[y])=>x.localeCompare(y)).map(([id,c])=>{
    const d=right.get(id),p=pa.get(id),q=pb.get(id);
    require(d && p && q && c.tick===d.tick && c.hud===d.hud && c.stateSha256===d.stateSha256 &&
      same(c.frame.camera,d.frame.camera) && same(c.frame.desiredCamera,d.frame.desiredCamera) &&
      same(c.frame.aim,d.frame.aim) && p.actualBackend===q.actualBackend &&
      p.renderer===q.renderer && p.threeRevision===q.threeRevision && p.environment===q.environment &&
      same(p.adapter,q.adapter) && same(p.device,q.device), 'state, camera or renderer mismatch ' + id);
    return {id,tick:c.tick,before:{file:'originals/'+c.file,sha256:c.sha256},
      after:{file:'originals/'+d.file,sha256:d.sha256},identicalPng:c.sha256===d.sha256};
  });
  return {status:'matched-for-review',slice:before.plan.slice.id,
    resolution:a.settings.viewport.width===1920?'full-review':'smoke-only',
    before:{checkout:a.checkout,buildDigest:a.build.digest,model:modelA,selectionCommit:selectionA??null},
    after:{checkout:b.checkout,buildDigest:b.build.digest,model:modelB,selectionCommit:selectionB??null},
    changedAssets:changes.map(path=>({path,before:assetsA.get(path),after:assetsB.get(path)})),frames,
    visualInspection:'NOT_ATTESTED',limitations:['PNG headers and hashes verified, not decoded pixels or artifact origin.',
      'A matched pair is not proof of improved or equivalent visual quality.']};
}

/** Controlled profile comparison is NOT a revision comparison. Both originals
 * must be from the same immutable checkout/model, with a single named axis.
 * Caller must pass independently verified local evidence (readEnvironment).
 * Camera and simulation remain fixed, even for backend comparisons. */
export function compareEnvironmentAxis(before,after,axis) {
  require(['quality','light','backend'].includes(axis), 'unknown comparison axis');
  requireRegisteredPlan(before.plan);
  requireRegisteredPlan(after.plan);
  const a=before.run,b=after.run;
  const { [axis]:valueA, ...settingsA }=a.settings;
  const { [axis]:valueB, ...settingsB }=b.settings;
  const { id:idA, [axis]:sliceValueA, ...sliceA }=before.plan.slice;
  const { id:idB, [axis]:sliceValueB, ...sliceB }=after.plan.slice;
  require(valueA !== valueB && same(settingsA,settingsB) &&
    same(sliceA,sliceB) && (axis==='backend' ? idA===idB : valueA===sliceValueA && valueB===sliceValueB),
    'comparison must vary only the declared axis');
  require(a.checkout===b.checkout && a.build.digest===b.build.digest &&
    a.assets.digest===b.assets.digest && a.courseSha256===b.courseSha256 &&
    a.tapeSha256===b.tapeSha256 && same(before.plan.cases,after.plan.cases) &&
    a.browser===b.browser && a.userAgent===b.userAgent && same(a.host,b.host),
    'controlled comparison requires the same build, asset inventory and replay');
  const left=byId(a.captures),right=byId(b.captures);
  const pa=byId(a.provenance.frames),pb=byId(b.provenance.frames);
  require(left.size===right.size && left.size===before.plan.cases.length &&
    before.plan.cases.every(c=>left.has(c.id)&&right.has(c.id)), 'case count mismatch');
  const frames=[...left].sort(([x],[y])=>x.localeCompare(y)).map(([id,c])=>{
    const d=right.get(id),p=pa.get(id),q=pb.get(id);
    require(d && p && q && c.tick===d.tick && c.hud===d.hud && c.stateSha256===d.stateSha256 &&
      same(c.frame.camera,d.frame.camera) && same(c.frame.desiredCamera,d.frame.desiredCamera) &&
      same(c.frame.aim,d.frame.aim) && p.actualBackend===a.settings.backend && q.actualBackend===b.settings.backend &&
      p.threeRevision===q.threeRevision && p.environment===q.environment &&
      (axis==='backend' || (p.renderer===q.renderer && same(p.adapter,q.adapter) && same(p.device,q.device))),
      'state, camera or uncontrolled renderer mismatch ' + id);
    return {id,tick:c.tick,before:{file:'originals/'+c.file,sha256:c.sha256},
      after:{file:'originals/'+d.file,sha256:d.sha256},identicalPng:c.sha256===d.sha256,
      beforeRenderer:{backend:p.actualBackend,renderer:p.renderer,adapter:p.adapter,device:p.device},
      afterRenderer:{backend:q.actualBackend,renderer:q.renderer,adapter:q.adapter,device:q.device}};
  });
  return {status:'controlled-axis-review',axis,checkout:a.checkout,buildDigest:a.build.digest,
    resolution:a.settings.viewport.width===1920?'full-review':'smoke-only',
    before:{slice:idA,value:valueA},after:{slice:idB,value:valueB},frames,
    visualInspection:'NOT_ATTESTED',limitations:['PNG headers and hashes verified, not decoded pixels or artifact origin.',
      'Different profiles are deliberately not pixel-equivalence or revision-improvement evidence.',
      'Backend comparisons include renderer/adapter/device differences; software captures do not qualify physical hardware.']};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    require(process.argv.length===4 || process.argv.length===5 || (process.argv.length===6 && process.argv[4]==='--axis'),
      'usage: node e2e/visual-capture-environment-compare.mjs BEFORE AFTER [JSON changed asset paths | --axis quality|light|backend]');
    const before=await readEnvironment(process.argv[2]),after=await readEnvironment(process.argv[3]);
    const report=process.argv[4]==='--axis'
      ? compareEnvironmentAxis(before,after,process.argv[5])
      : compareEnvironment(before,after,process.argv[4]===undefined?[]:JSON.parse(process.argv[4]));
    console.log(JSON.stringify(report,null,2));
  } catch(error) { console.error(String(error)); process.exitCode=1; }
}
