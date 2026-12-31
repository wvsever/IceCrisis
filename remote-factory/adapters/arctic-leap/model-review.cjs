'use strict';
// REF-06 qualification adapter, deliberately not registered for remote admission.
// Trusted checkout only; input is a full reviewed selection commit and revision.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const factory = path.join(root, 'games/arctic-leap/factory');
const stage = require(path.join(factory, 'polar_bear_stages.cjs'));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const hex = (x,n) => typeof x === 'string' && x.length === n && /^[a-f0-9]+$/.test(x);
const git = (...args) => execFileSync('git', ['-C',root,...args], {encoding:'utf8'}).trim();
function ancestor(commit, ceiling) {
  check(hex(commit,40) && hex(ceiling,40), 'Full commit SHA required');
  execFileSync('git',['-C',root,'merge-base','--is-ancestor',commit,ceiling]);
}
function resolve(selectionCommit, revision, trustedCommit, read=stage.gitReader(root), reachable=ancestor) {
  check(hex(selectionCommit,40) && hex(trustedCommit,40) && hex(revision,64),'Invalid immutable identity');
  reachable(selectionCommit,trustedCommit);
  const selected = stage.resolveStage(read,'DEV',selectionCommit);
  check(selected.status==='VERIFIED_BYTES_ONLY' && selected.record.revision===revision,'Wrong or empty DEV selection');
  const r=selected.record;
  for (const ref of [r.source,r.runtime,...r.dependencies]) reachable(ref.commit,selectionCommit);
  const dir=path.posix.dirname(r.runtime.path);
  check(r.source.path===dir+'/master.blend' && r.runtime.path===dir+'/model.glb','Unsupported integrated asset layout');
  const dep = name => {
    const matches=r.dependencies.filter(x=>x.path===dir+'/'+name && x.commit===r.runtime.commit);
    check(matches.length===1,'Missing or ambiguous same-snapshot '+name);
    return matches[0];
  };
  const candidate=dep('candidate.json'), levels=dep('model.levels'), report=dep('levels.json');
  const descriptor=JSON.parse(read(candidate.commit,candidate.path));
  const lod=JSON.parse(read(report.commit,report.path));
  check(descriptor.id==='polar-bear-cub' && hex(descriptor.revision,64) && path.posix.basename(dir)===descriptor.revision,'Candidate identity mismatch');
  check(descriptor.source.path==='master.blend' && descriptor.runtime.path==='model.glb' &&
    descriptor.source.sha256===r.source.sha256 && descriptor.runtime.sha256===r.runtime.sha256,'Candidate byte identity mismatch');
  check(Array.isArray(descriptor.dependencies) && descriptor.dependencies.length===0,'Unsupported external candidate dependency closure');
  check(lod.identity?.assetId===descriptor.id && lod.identity.sourceRevision===descriptor.revision &&
    lod.identity.sourceMasterSHA256===r.source.sha256 && lod.identity.sourceRuntimeSHA256===r.runtime.sha256 &&
    lod.identity.derivedLevelsSHA256===levels.sha256,'LOD identity mismatch');
  return {selectionCommit,revision,trustedCommit,source:r.source,runtime:r.runtime,
    dependencies:r.dependencies,candidate,levels,report,candidateRevision:descriptor.revision};
}
function writeInputs(resolved, out, read=stage.gitReader(root)) {
  const parent=fs.realpathSync(path.dirname(out));
  check(parent!==root && !parent.startsWith(root+path.sep),'Output must be outside repository');
  fs.mkdirSync(out); // exclusive, never replace
  const candidateDir=path.join(out,resolved.candidateRevision);
  fs.mkdirSync(candidateDir);
  for (const [ref,dest] of [[resolved.source,'master.blend'],[resolved.runtime,'model.glb'],[resolved.candidate,'candidate.json']]) {
    const bytes=read(ref.commit,ref.path);
    check(stage.sha256(bytes)===ref.sha256,'Source changed during materialization');
    fs.writeFileSync(path.join(candidateDir,dest),bytes,{flag:'wx'});
  }
  for(const [ref,dest] of [[resolved.levels,'model.levels'],[resolved.report,'levels.json']]){
    const bytes=read(ref.commit,ref.path);
    check(stage.sha256(bytes)===ref.sha256,'LOD changed during materialization');
    fs.writeFileSync(path.join(out,dest),bytes,{flag:'wx'});
  }
  fs.writeFileSync(path.join(out,'identity.json'),JSON.stringify(resolved,null,2)+'\n',{flag:'wx'});
  return candidateDir;
}
async function validate(resolved,out,candidateDir) {
  const {validateCandidate}=require(path.join(factory,'validate.cjs'));
  const {verifyLevels}=require(path.join(factory,'derive_lods.cjs'));
  const spec=require(path.join(factory,'manifest.json')).assets.find(x=>x.id==='polar-bear-cub');
  const structural=await validateCandidate(candidateDir,spec);
  const descriptor=JSON.parse(fs.readFileSync(path.join(candidateDir,'candidate.json')));
  await verifyLevels(fs.readFileSync(path.join(candidateDir,'model.glb')),fs.readFileSync(path.join(out,'model.levels')),
    spec,descriptor,JSON.parse(fs.readFileSync(path.join(out,'levels.json'))));
  return {classification:'offline-technical-review-only',identity:resolved,structural,exactLevelsReproduced:true,
    dependencyCoverage:'listed stage bytes and standalone candidate closure; producer closure not established',
    artisticAcceptance:false,runtimeAcceptance:false,published:false};
}
async function main(){
  const [op,selection,revision,trusted,outArg]=process.argv.slice(2);
  check(process.argv.length===7 && ['blender.render','model.validate'].includes(op),'Unsupported qualification operation');
  check(git('rev-parse','HEAD')===trusted,'Wrong trusted qualification checkout');
  const out=path.resolve(outArg), resolved=resolve(selection,revision,trusted);
  const candidateDir=writeInputs(resolved,out);
  if(op==='model.validate'){
    const result=await validate(resolved,out,candidateDir);
    fs.writeFileSync(path.join(out,'validation.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  }
}
module.exports={resolve,writeInputs,validate};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
