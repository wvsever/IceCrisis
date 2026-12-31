'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const validator = require('gltf-validator');
const manifest = require('./manifest.json');
const nonmodel = require('./nonmodel.cjs');
const {surfaceDiagnostics}=require('./surface_diagnostics.cjs');
const {ASSETS: root, FACTORY_PATH: factoryPath} = require('./factory_paths.cjs');
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const check = (v,m) => { if (!v) throw new Error(m); };
const hex = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const vec = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
function keys(o, expected) {
  check(o && typeof o === 'object' && !Array.isArray(o) &&
    Object.keys(o).sort().join(',') === expected.split(' ').sort().join(','), 'Invalid object fields: '+expected);
}
function revision(m) {
  if (m.kind !== undefined) return nonmodel.revision(m);
  // Stable JSON array, independent of property ordering and self-reference.
  return hash(JSON.stringify([m.schemaVersion,m.id,m.author,m.license,m.provenance,m.exporter,
    m.units,m.orientation,m.origin,[m.runtime.path,m.runtime.sha256],[m.source.path,m.source.sha256],
    m.dependencies.map(d=>[d.id,d.revision]),m.collision && [m.collision.type,m.collision.center,m.collision.size]]));
}
function metadata(m, spec) {
  if (spec.kind !== 'model') return nonmodel.metadata(m, spec, manifest);
  keys(m,'schemaVersion id revision author license provenance exporter units orientation origin runtime source dependencies collision');
  check(m.schemaVersion===1 && m.id===spec.id && hex(m.revision),'Invalid identity/version');
  for(const k of ['author','license','provenance','exporter']) check(typeof m[k]==='string' && m[k].trim() && !/^(todo|tbd|unknown|placeholder)$/i.test(m[k].trim()),'Missing '+k);
  check(m.units===manifest.units && m.orientation===manifest.coordinateSystem,'Wrong units/orientation');
  check(['ground-center','center'].includes(m.origin),'Invalid origin');
  for(const f of [m.runtime,m.source]) {
    keys(f,'path sha256'); check(typeof f.path==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(f.path) && hex(f.sha256),'Invalid file descriptor');
  }
  check(m.runtime.path.endsWith('.glb') && m.source.path.endsWith('.blend'),'Expected GLB and editable Blender source');
  check(Array.isArray(m.dependencies),'Invalid dependencies');
  let last='';
  for(const d of m.dependencies) {
    keys(d,'id revision'); check(manifest.assets.some(a=>a.id===d.id) && d.id!==m.id && d.id>last && hex(d.revision),'Invalid, duplicate or unsorted dependency'); last=d.id;
  }
  if(m.collision!==null) {
    keys(m.collision,'type center size');
    check(['box','capsule'].includes(m.collision.type) && vec(m.collision.center) && vec(m.collision.size) && m.collision.size.every(x=>x>0),'Invalid collider');
  }
  check(!spec.collision || m.collision!==null,'Missing collision proxy');
  check(revision(m)===m.revision,'Revision digest mismatch');
}
function readSafe(p) {
  check(fs.lstatSync(p).isFile() && !fs.lstatSync(p).isSymbolicLink(),'Not a regular file');
  const size=fs.statSync(p).size;
  check(size>0 && size<=manifest.budgets.maxFileBytes,'Empty or oversized file');
  return fs.readFileSync(p);
}
function parseGlb(b) {
  check(b.length>=20 && b.toString('ascii',0,4)==='glTF' && b.readUInt32LE(4)===2 && b.readUInt32LE(8)===b.length,'Invalid GLB header');
  let off=12, json, bin;
  while(off<b.length) {
    check(off+8<=b.length,'Truncated GLB chunk');
    const n=b.readUInt32LE(off), t=b.readUInt32LE(off+4); off+=8;
    check(n%4===0 && off+n<=b.length,'Invalid GLB chunk length');
    if(!json) {check(t===0x4e4f534a,'JSON must be first');json=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b.subarray(off,off+n)));}
    else {check(t===0x004e4942 && !bin,'Unsupported/duplicate GLB chunk');bin=b.subarray(off,off+n);}
    off+=n;
  }
  check(json && bin && json.asset?.version==='2.0','Missing GLB JSON/BIN');
  check(!json.extensionsUsed?.length && !json.extensionsRequired?.length,'Extensions not yet approved for baseline');
  check(json.buffers?.length===1 && json.buffers[0].uri===undefined && json.images?.every(i=>i.uri===undefined && ['image/png','image/jpeg'].includes(i.mimeType))!==false,'External or unsupported resources');
  return {json,bin};
}
const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function multiply(a,b){return Array.from({length:16},(_,i)=>{const c=i>>2,r=i%4;return [0,1,2,3].reduce((s,k)=>s+a[k*4+r]*b[c*4+k],0);});}
function matrix(n){
  if(n.matrix)return n.matrix;
  const [x,y,z,w]=n.rotation||[0,0,0,1], [a,b,c]=n.scale||[1,1,1], [u,v,t]=n.translation||[0,0,0];
  return [(1-2*y*y-2*z*z)*a,(2*x*y+2*z*w)*a,(2*x*z-2*y*w)*a,0,
    (2*x*y-2*z*w)*b,(1-2*x*x-2*z*z)*b,(2*y*z+2*x*w)*b,0,
    (2*x*z+2*y*w)*c,(2*y*z-2*x*w)*c,(1-2*x*x-2*y*y)*c,0,u,v,t,1];
}
function positions(j,bin,index) {
  const a=j.accessors[index],v=j.bufferViews[a.bufferView];
  check(a.type==='VEC3' && a.componentType===5126 && !a.sparse && a.count>0 && a.count<=1000000,'Unsupported or oversized POSITION accessor');
  const off=(v.byteOffset||0)+(a.byteOffset||0), stride=v.byteStride||12;
  return Array.from({length:a.count},(_,i)=>[0,1,2].map(k=>bin.readFloatLE(off+i*stride+k*4)));
}
function indexedTriangles(j,bin,index,points) {
  const a=j.accessors[index],v=j.bufferViews[a.bufferView];
  check(a.type==='SCALAR' && !a.sparse && [5121,5123,5125].includes(a.componentType) && a.count%3===0,'Unsupported triangle index accessor');
  const size={5121:1,5123:2,5125:4}[a.componentType], off=(v.byteOffset||0)+(a.byteOffset||0);
  const get=i=>bin.readUIntLE(off+i*size,size);
  for(let i=0;i<a.count;i+=3){
    const [x,y,z]=[get(i),get(i+1),get(i+2)].map(k=>points[k]);
    check(x&&y&&z,'Index outside vertex range');
    const u=y.map((n,k)=>n-x[k]),w=z.map((n,k)=>n-x[k]);
    const cross=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
    check(cross.some(n=>n!==0),'Zero-area triangle');
  }
}
async function inspectModel(bytes,spec,m) {
  const {json:j,bin}=parseGlb(bytes);
  const report=await validator.validateBytes(new Uint8Array(bytes),{format:'glb',maxIssues:200,severityOverrides:{ACCESSOR_INDEX_TRIANGLE_DEGENERATE:0}});
  check(report.issues.numErrors===0,'Khronos errors: '+JSON.stringify(report.issues.messages.slice(0,12)));
  check(report.issues.numWarnings===0,'Khronos warnings require correction: '+JSON.stringify(report.issues.messages.filter(x=>x.severity===1).slice(0,12)));
  check(j.scene!==undefined && j.scenes?.[j.scene]?.nodes?.length,'No default scene');
  check(j.materials?.length && j.meshes?.length,'Missing mesh or materials');
  const lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
  let triangles=0,drawCalls=0,skinned=0,vertices=0;
  const surfaceQA=[];
  const active=new Set(), visited=new Set();
  function visit(index,parent,depth){
    check(depth<128 && !active.has(index) && !visited.has(index),'Invalid scene hierarchy');
    active.add(index);visited.add(index);const n=j.nodes[index], w=multiply(parent,matrix(n));
    check(w.every(Number.isFinite),'Non-finite world transform');
    if(n.mesh!==undefined) for(const p of j.meshes[n.mesh].primitives){
      check((p.mode??4)===4 && p.indices!==undefined && p.material!==undefined && p.attributes.NORMAL!==undefined && p.attributes.TEXCOORD_0!==undefined,'Expected indexed triangles, material, normals and UV0');
      if(j.materials[p.material].normalTexture) check(p.attributes.TANGENT!==undefined,'Normal map requires tangents');
      if(n.skin!==undefined) {check(p.attributes.JOINTS_0!==undefined && p.attributes.WEIGHTS_0!==undefined,'Missing skin attributes');skinned++;}
      triangles+=j.accessors[p.indices].count/3;drawCalls++;
      check(triangles<=spec.maxTriangles && drawCalls<=manifest.budgets.maxDrawCallsPerModel,'Geometry/draw-call budget exceeded');
      vertices+=j.accessors[p.attributes.POSITION].count;check(vertices<=1000000,'Vertex budget exceeded');
      const points=positions(j,bin,p.attributes.POSITION).map(q=>[0,1,2].map(k=>w[k]*q[0]+w[k+4]*q[1]+w[k+8]*q[2]+w[k+12]));
      indexedTriangles(j,bin,p.indices,points);
      surfaceQA.push({node:index,mesh:n.mesh,primitive:j.meshes[n.mesh].primitives.indexOf(p),...surfaceDiagnostics(j,bin,p,points)});
      for(const q of points) for(let k=0;k<3;k++){
        const x=q[k];
        check(Number.isFinite(x),'Non-finite position');lo[k]=Math.min(lo[k],x);hi[k]=Math.max(hi[k],x);
      }
    }
    for(const child of n.children||[]) visit(child,w,depth+1);
    active.delete(index);
  }
  for(const n of j.scenes[j.scene].nodes) visit(n,I,0);
  check(triangles>0 && Number.isInteger(triangles),'Empty geometry');
  const dimensions=hi.map((x,i)=>x-lo[i]);
  check(dimensions.every((x,i)=>x>=spec.minDimensions[i] && x<=spec.maxDimensions[i]),'World bounds outside metre envelope: '+dimensions);
  const center=lo.map((x,i)=>(x+hi[i])/2), tolerance=Math.max(...dimensions)*0.1;
  check(Math.abs(center[0])<=tolerance && Math.abs(center[2])<=tolerance && Math.abs(m.origin==='ground-center'?lo[1]:center[1])<=tolerance,'Model origin outside tolerance');
  if(m.collision) check(m.collision.center.every((x,i)=>Math.abs(x-center[i])<=dimensions[i]/2 && m.collision.size[i]<=dimensions[i]*1.2),'Collider outside model envelope');
  if(spec.rig) check(skinned===drawCalls && j.skins?.length,'Required skin missing or unskinned mesh');
  const clips={};
  for(const a of j.animations||[]){
    check(a.name && !Object.hasOwn(clips,a.name) && a.channels.length,'Unnamed/duplicate/empty animation');
    check(a.channels.every(c=>visited.has(c.target.node)),'Animation targets outside scene');
    const duration=Math.max(...a.samplers.map(s=>j.accessors[s.input].max?.[0]??0));
    check(Number.isFinite(duration)&&duration>0&&duration<=120,'Invalid clip duration');clips[a.name]=duration;
  }
  for(const name of spec.clips) check(Object.hasOwn(clips,name),'Missing required clip: '+name);
  let textureBytes=0;
  for(const image of report.info?.resources||[]) if(image.image) {
    const {width,height}=image.image;
    check(width>0&&height>0&&width<=manifest.budgets.maxTextureEdge&&height<=manifest.budgets.maxTextureEdge,'Texture dimension limit');
    textureBytes+=Math.ceil(width*height*4*4/3);
  }
  check(textureBytes<=manifest.budgets.maxTextureMemoryBytes,'Texture memory limit');
  return {dimensions,triangles,drawCalls,textureBytes,clips,surfaceQA,khronos:report.issues};
}
function walk(dir) {
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
    const p=path.join(dir,e.name);check(!e.isSymbolicLink(),'Symlink: '+p);return e.isDirectory()?walk(p):[p];
  });
}
async function validateCandidate(dir,spec){
  const m=JSON.parse(readSafe(path.join(dir,'candidate.json')).toString('utf8'));metadata(m,spec);
  check(path.basename(dir)===m.revision,'Directory/revision mismatch');
  if (spec.kind !== 'model') return nonmodel.validate(dir,m,spec,manifest,readSafe);
  const expected=['candidate.json',m.runtime.path,m.source.path].sort();
  check(fs.readdirSync(dir).sort().join(',')===expected.join(','),'Incomplete or unexpected candidate files');
  const b=readSafe(path.join(dir,m.runtime.path)),s=readSafe(path.join(dir,m.source.path));
  check(hash(b)===m.runtime.sha256 && hash(s)===m.source.sha256,'File checksum mismatch');
  check(s.length>12 && s.toString('ascii',0,7)==='BLENDER','Invalid/unverified Blender source header (uncompressed source required)');
  return {id:m.id,revision:m.revision,dependencies:m.dependencies,metrics:await inspectModel(b,spec,m)};
}
// Validate each root independently: the inventory may contain alternatives,
 // but one distributable dependency closure may select only one revision per ID.
function dependencyClosure(rootKey,deps){
  const active=new Set(),done=new Set(),chosen=new Map();
  function visit(key){
    const [id,rev]=key.split(':');
    check(!active.has(key),'Dependency cycle: '+key);
    check(!chosen.has(id)||chosen.get(id)===rev,'Conflicting dependency revisions: '+id);
    chosen.set(id,rev);
    if(done.has(key))return;
    check(deps.has(key),'Missing dependency '+key);
    active.add(key);
    for(const d of deps.get(key))visit(d.id+':'+d.revision);
    active.delete(key);done.add(key);
  }
  visit(rootKey);
  return chosen;
}
async function main(){
  const [head,base,out]=process.argv.slice(2);
  check(/^[a-f0-9]{40}$/.test(head)&&/^[a-f0-9]{40}$/.test(base)&&out,'Usage: validate.cjs HEAD BASE OUTPUT');
  const git=(...args)=>cp.execFileSync('git',args,{cwd:path.resolve(root,'..','..'),encoding:'utf8',maxBuffer:16*1024*1024}).trim();
  check(git('rev-parse','HEAD')===head,'Exact head mismatch');
  const changed=git('diff','--name-only','--no-renames',base+'...'+head,'--','games/arctic-leap').split('\n').filter(Boolean);
  const findings=[], rows=[], validated=[], targets=new Set();
  const fail=(p,e)=>findings.push({path:p,message:String(e.message||e)});
  for(const p of changed){
    if(p.startsWith('games/arctic-leap/assets/')||p.startsWith('games/arctic-leap/references/'))fail(p,'Promotion/reference changes forbidden in phase 1');
    if(p.startsWith('games/arctic-leap/candidates/')){
      const parts=p.split('/');
      if(parts.length!==7)fail(p,'Unexpected candidate path');
      else targets.add(parts.slice(0,6).join('/'));
      const prior=git('ls-tree',base,'--',parts.length===7?parts.slice(0,6).join('/'):p);
      if(prior)fail(p,'Existing candidate revisions immutable');
    }
  }
  const known=new Map();
  for(const spec of manifest.assets){
    const dir=path.join(root,'candidates',spec.category,spec.id);
    const revisions=fs.existsSync(dir)?fs.readdirSync(dir):[];
    rows.push({id:spec.id,category:spec.category,required:spec.required,candidates:revisions,
      structural:'not-verified',artistic:'not-accepted',runtime:'not-accepted',optimization:'not-verified'});
    for(const rev of revisions)known.set(spec.id+':'+rev,spec);
  }
  try{
    for(const p of walk(path.join(root,'candidates'))){
      if(path.basename(p)==='README.md')continue;
      const rel=path.relative(root,p).split(path.sep);
      if(rel.length!==5 || !known.has(rel[2]+':'+rel[3]) || known.get(rel[2]+':'+rel[3]).category!==rel[1] || !hex(rel[3]))fail(p,'Unknown candidate path');
    }
  }catch(e){fail('candidates',e);}
  // Full validation for contract/tool changes or a manual run on main; otherwise changed revisions.
  const full=head===base||changed.some(p=>p.startsWith(factoryPath+'/'));
  if(full)for(const [key,spec] of known){const [,rev]=key.split(':');targets.add('games/arctic-leap/candidates/'+spec.category+'/'+spec.id+'/'+rev);}
  // Include transitive reverse dependencies based on actual descriptors; do not silently trust old metadata.
  const deps=new Map();
  for(const [key,spec] of known){
    const [,rev]=key.split(':'); const dir=path.join(root,'candidates',spec.category,spec.id,rev);
    try{const m=JSON.parse(readSafe(path.join(dir,'candidate.json')));metadata(m,spec);deps.set(key,m.dependencies);}
    catch(e){fail(dir,e);}
  }
  for(const [key,ds] of deps)for(const d of ds)if(!known.has(d.id+':'+d.revision))fail(key,'Missing dependency '+d.id+':'+d.revision);
  for(const key of deps.keys()){
    try{dependencyClosure(key,deps);}catch(e){fail(key,e);}
  }
  let expanded=true;
  while(expanded){expanded=false;for(const [key,ds] of deps){
    const [id,rev]=key.split(':'), spec=known.get(key), target='games/arctic-leap/candidates/'+spec.category+'/'+id+'/'+rev;
    if(targets.has(target))for(const d of ds){
      const dep=known.get(d.id+':'+d.revision);if(!dep)continue;
      const t='games/arctic-leap/candidates/'+dep.category+'/'+d.id+'/'+d.revision;if(!targets.has(t)){targets.add(t);expanded=true;}
    }
    else if(ds.some(d=>{const dep=known.get(d.id+':'+d.revision);return dep&&targets.has('games/arctic-leap/candidates/'+dep.category+'/'+d.id+'/'+d.revision);})){targets.add(target);expanded=true;}
  }}
  for(const target of targets){
    const [, , ,category,id,rev]=target.split('/');
    const spec=manifest.assets.find(a=>a.id===id&&a.category===category);
    try{check(spec && ['model','material','effect','audio','ui'].includes(spec.kind)&&hex(rev),'Unknown or not-yet-supported asset category');
      validated.push(await validateCandidate(path.join(root,'..','..',target),spec));
    }catch(e){fail(target,e);}
  }
  for(const row of rows){row.validatedRevisions=validated.filter(v=>v.id===row.id).map(v=>v.revision);if(row.validatedRevisions.length)row.structural='validated-revisions-only';}
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,'readiness.json'),JSON.stringify({head,base,rows,validated,findings,releaseReady:false,blockers:['Independent artistic acceptance','Keystone runtime acceptance','Promotion/distribution not implemented']},null,2));
  const summary=['# Arctic Leap structural QA', 'Head: '+head,'Validated revisions: '+validated.length,'Findings: '+findings.length,'Release ready: NO','',...rows.map(r=>'- '+r.id+': '+(r.candidates.length?r.structural:'missing'))].join('\n')+'\n';
  fs.writeFileSync(path.join(out,'summary.md'),summary);
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary);
  for(const f of findings)console.error('::error::'+(f.path+': '+f.message).replaceAll('%','%25').replaceAll('\r','%0D').replaceAll('\n','%0A'));
  process.exitCode=findings.length?1:0;
}
module.exports={hash,revision,metadata,parseGlb,inspectModel,validateCandidate,dependencyClosure};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
