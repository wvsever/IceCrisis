'use strict';
// Read-only review evidence. No publication, export, or acceptance authority.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const manifest = require('./manifest.json');
const ID = 'polar-bear-cub';
const prefix = 'games/arctic-leap/';
const {ROOT:root, FACTORY_PATH} = require('./factory_paths.cjs');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const check = (v, m) => { if (!v) throw new Error(m); };
const hex = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
function approved(register) {
  const rows = register.split(/\r?\n/).filter(s => /^\|\s*`polar-bear-cub\.glb`\s*\|/.test(s));
  check(rows.length === 1, 'Expected exactly one bear approval row');
  const match = rows[0].match(/^\|\s*`polar-bear-cub\.glb`\s*\|\s*`([a-f0-9]{64})`\s*\|\s*`([a-f0-9]{64})`\s*\|\s*$/);
  check(match, 'Malformed approval row');
  return {runtimeSha256: match[1], revision: match[2]};
}
function verifyRuntime(bytes, record) {
  check(hex(record.runtimeSha256) && sha(bytes) === record.runtimeSha256, 'Approved runtime SHA-256 mismatch');
}
function inventory(j, bin) {
  const nodes = j.nodes || [];
  const views = j.bufferViews || [];
  return {
    meshes: (j.meshes || []).map((m,index) => ({
      index, name:m.name ?? null, primitives:m.primitives.map(p => ({
        material:p.material, attributes:Object.fromEntries(Object.entries(p.attributes).sort().map(([name,i]) => [name,{count:j.accessors[i].count,type:j.accessors[i].type,componentType:j.accessors[i].componentType}])),
        indices:j.accessors[p.indices].count
      }))
    })),
    nodes:nodes.map((n,index)=>({index,name:n.name ?? null,children:n.children || [],mesh:n.mesh ?? null,skin:n.skin ?? null,
      matrix:n.matrix ?? null,translation:n.translation ?? null,rotation:n.rotation ?? null,scale:n.scale ?? null})),
    skins:(j.skins || []).map(s=>({name:s.name ?? null,joints:s.joints.map(i=>({index:i,name:nodes[i].name ?? null})),
      inverseBindMatrices:s.inverseBindMatrices ?? null})),
    materials:(j.materials || []).map((m,index)=>({index,name:m.name ?? null})),
    images:(j.images || []).map((i,index)=>{
      const v=views[i.bufferView];
      check(v && i.uri===undefined && v.buffer===0 && Number.isSafeInteger(v.byteLength) && v.byteLength>0 &&
        Number.isSafeInteger(v.byteOffset ?? 0) && (v.byteOffset ?? 0)>=0 && (v.byteOffset ?? 0)+v.byteLength<=bin.length,
        'Image must have a valid embedded buffer view');
      const start=v.byteOffset ?? 0;
      return {index,name:i.name ?? null,mimeType:i.mimeType,bytes:v.byteLength,sha256:sha(bin.subarray(start,start+v.byteLength))};
    }),
    clips:(j.animations || []).map(a=>({name:a.name,channels:a.channels.map(c=>({node:c.target.node,path:c.target.path}))}))
  };
}
function git(...args) {
  return cp.execFileSync('git',args,{cwd:root,maxBuffer:64*1024*1024});
}
function at(head,file) {
  const entry=git('ls-tree',head,'--',prefix+file).toString('utf8');
  check(/^100(644|755) blob [a-f0-9]{40}\t/.test(entry),'Expected regular tracked file: '+file);
  return git('show',head+':'+prefix+file);
}
async function inspect(head, candidate) {
  check(/^[a-f0-9]{40}$/.test(head),'Use a full commit SHA');
  check(git('rev-parse','HEAD').toString().trim()===head,'Exact checkout head mismatch');
  check(git('status','--porcelain','--untracked-files=no','--',FACTORY_PATH).length===0,'Tracked Factory changes would invalidate evidence');
  const record=approved(at(head,'docs/owner-approved-models.md').toString('utf8'));
  const bytes=at(head,'game/public/models/'+ID+'.glb');
  check(bytes.length<=manifest.budgets.maxFileBytes,'Runtime exceeds file budget');
  verifyRuntime(bytes,record);
  const spec=manifest.assets.find(a=>a.id===ID);
  const v=require('./validate.cjs');
  const metrics=await v.inspectModel(bytes,spec,{origin:'ground-center',collision:null});
  const {json,bin}=v.parseGlb(bytes);
  const report={schemaVersion:1,head,id:ID,registeredRevision:record.revision,runtime:{sha256:sha(bytes),bytes:bytes.length,registeredHashMatches:true},
    runtimeStructural:{...metrics,collisionChecked:false},inventory:inventory(json,bin),
    source:{status:'not-provided'},dependencyClosure:{status:'unverified'},reexport:{status:'not-run'},
    artisticAcceptance:false,runtimeAcceptance:false,published:false};
  if(candidate) {
    const dir=path.resolve(candidate);
    check(path.basename(dir)===record.revision,'Candidate must be the exact registered revision');
    const result=await v.validateCandidate(dir,spec);
    const m=JSON.parse(fs.readFileSync(path.join(dir,'candidate.json'),'utf8'));
    check(result.revision===record.revision && m.runtime.sha256===record.runtimeSha256,'Candidate is not the registered source/runtime pair');
    check(result.dependencies.length===0,'Nonempty dependency closure must be verified separately; no partial match');
    report.source={status:'descriptor-and-header-verified',sha256:m.source.sha256,bytes:fs.statSync(path.join(dir,m.source.path)).size,editableInspection:'not-run'};
    report.dependencyClosure={status:'verified-empty',dependencies:[]};
    report.runtimeStructural={...result.metrics,collisionChecked:true};
  }
  return report;
}
if(require.main===module) {
  const [head,candidate,...extra]=process.argv.slice(2);
  if(!head || extra.length) {console.error('Usage: node pb11_baseline.cjs FULL_HEAD [EXACT_CANDIDATE_DIR]');process.exitCode=1;}
  else inspect(head,candidate).then(report=>console.log(JSON.stringify(report,null,2))).catch(e=>{console.error(e.message);process.exitCode=1;});
}
module.exports={approved,verifyRuntime,inventory};
