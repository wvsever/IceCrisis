'use strict';
// Review-only audit of existing shared-vertex Factory LODs, no new simplifier.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const factory=path.resolve(__dirname,'../../../../../../../3d-factory');
const {parseGlb}=require(path.join(factory,'validate.cjs'));
const {modelAt,unpack}=require(path.join(factory,'derive_lods.cjs'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const PIN={
  revision:'008b6b87ab7afcb6a50731b07a5147ce95d02e56ff51b91dba2471b9b4d681a2',
  master:'b07d91db50ce2064cba66b99c072e713c51bfc5b7b4ebef9cb771bff9174f619',
  runtime:'b3b39e10ae1f2d4c695dc1c630b4e252cf38fcc0c9c67dc1b531b3d4c7bb8a34',
  head:'65c12b586f0ea500a8d6c4319401c0b76dde1407'
};
function alignment(a,b,c,na,nb,nc){
  const u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k]);
  const x=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const n=na.map((v,k)=>(v+nb[k]+nc[k])/3);
  const area=Math.hypot(...x),length=Math.hypot(...n);
  assert(area>1e-14&&length>1e-8,'Degenerate guard geometry');
  const dot=x.reduce((s,v,k)=>s+v*n[k],0)/(area*length);
  assert(Number.isFinite(dot)&&Math.abs(dot)>1e-4,'Ambiguous guard orientation');
  return dot;
}
function accessor(j,bin,id,kind){
  const a=j.accessors[id],v=j.bufferViews[a.bufferView];
  assert(v.buffer===0&&!a.sparse&&a.type===kind,'Unsupported guard accessor');
  const width=kind==='VEC3'?3:1,size=({5121:1,5123:2,5125:4,5126:4})[a.componentType];
  assert(size&&((kind==='VEC3'&&a.componentType===5126)||(kind==='SCALAR'&&a.componentType!==5126)),'Wrong accessor type');
  const start=(v.byteOffset??0)+(a.byteOffset??0),stride=v.byteStride??size*width;
  assert(stride>=width*size&&a.count>0&&start+(a.count-1)*stride+size*width<=(v.byteOffset??0)+v.byteLength,'Accessor bounds');
  return Array.from({length:a.count},(_,i)=>Array.from({length:width},(_,k)=>{
    const at=start+i*stride+k*size;
    return a.componentType===5126?bin.readFloatLE(at):bin.readUIntLE(at,size);
  }));
}
function audit(bytes){
  const {json:j,bin}=parseGlb(bytes);
  const meshes=j.meshes.filter(m=>m.name==='Bear fur cards');
  assert(meshes.length===1&&meshes[0].primitives.length===1,'Missing unique guard mesh');
  const p=meshes[0].primitives[0],mat=j.materials[p.material];
  assert((p.mode??4)===4&&mat.alphaMode==='MASK'&&!mat.doubleSided,'Unexpected guard material');
  const positions=accessor(j,bin,p.attributes.POSITION,'VEC3'),normals=accessor(j,bin,p.attributes.NORMAL,'VEC3');
  const indices=accessor(j,bin,p.indices,'SCALAR').map(x=>x[0]);
  assert(positions.length===normals.length&&indices.length%3===0&&indices.length>0,'Invalid guard arrays');
  let min=Infinity,max=-Infinity,reversed=0;
  for(let i=0;i<indices.length;i+=3){
    const t=indices.slice(i,i+3);
    assert(t.every(v=>v>=0&&v<positions.length),'Index out of range');
    const d=alignment(...t.map(v=>positions[v]),...t.map(v=>normals[v]));
    min=Math.min(min,d);max=Math.max(max,d);reversed+=Number(d<0);
  }
  return {triangles:indices.length/3,vertices:positions.length,reversed,minDot:min,maxDot:max,
    indexSha256:sha(Buffer.from(Uint32Array.from(indices).buffer))};
}
function main(){
  const [candidate,levelsDir,out,head]=process.argv.slice(2);
  assert(candidate&&levelsDir&&out&&/^[a-f0-9]{40}$/.test(head),'Usage: audit.cjs CANDIDATE LEVELS OUTPUT HEAD');
  const descriptor=JSON.parse(fs.readFileSync(path.join(candidate,'candidate.json'),'utf8'));
  const model=fs.readFileSync(path.join(candidate,'model.glb')),master=fs.readFileSync(path.join(candidate,'master.blend'));
  assert(descriptor.revision===PIN.revision&&descriptor.source.sha256===PIN.master&&descriptor.runtime.sha256===PIN.runtime
    &&sha(model)===PIN.runtime&&sha(master)===PIN.master,'Exact v5 asset identity mismatch');
  const report=JSON.parse(fs.readFileSync(path.join(levelsDir,'levels.json'),'utf8')),id=report.identity;
  assert(id.sourceRevision===PIN.revision&&id.sourceRuntimeSHA256===PIN.runtime&&id.sourceMasterSHA256===PIN.master
    &&/^[a-f0-9]{64}$/.test(id.derivedLevelsSHA256),'Wrong derivative source');
  const file=fs.readFileSync(path.join(levelsDir,id.derivedLevelsSHA256+'.levels'));
  assert(sha(file)===id.derivedLevelsSHA256,'Wrong derivative bytes');
  const parts=unpack(file),source=audit(model);
  assert(source.triangles===13800&&source.reversed===0,'Wrong v5 source winding');
  const lods=[{level:0,...source,usesSourceIndices:true}];
  const count=Math.max(...parts.map(p=>p.levels.length));
  assert(report.estimates.length===count+1,'Level report count mismatch');
  for(let level=1;level<=count;level++){
    const current=audit(modelAt(model,parts,level).bytes);
    assert(current.reversed===0&&current.vertices===source.vertices,'Guard LOD orientation or vertex identity regression');
    lods.push({level,...current,usesSourceIndices:current.indexSha256===source.indexSha256});
  }
  fs.writeFileSync(out,JSON.stringify({head,source:PIN,sourceRun:52847406788,sourceArtifact:18282295608,
    derivativeSha256:id.derivedLevelsSHA256,lods,classification:'offline shared-vertex derivative orientation',
    browserMeasured:false,artisticAcceptance:false,runtimeAcceptance:false},null,2)+'\n',{flag:'wx'});
}
module.exports={alignment,audit};
if(require.main===module)main();
