'use strict';
// Lossless preview derivative only. Never replace or promote a master.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const {parseGlb,inspectModel,validateCandidate,metadata}=require('./validate.cjs');
const manifest=require('./manifest.json');
const LIMIT=manifest.budgets.maxFileBytes;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const requireThat=(ok,msg)=>{if(!ok)throw new Error(msg);};
function decode(bytes){
  requireThat(Buffer.isBuffer(bytes)&&bytes.length<=LIMIT,'GLB byte budget');
  const {json,bin}=parseGlb(bytes);
  const declared=json.buffers[0].byteLength;
  requireThat(Number.isSafeInteger(declared)&&declared>0&&declared<=bin.length&&bin.length-declared<=3,'Invalid declared buffer length');
  requireThat(Array.isArray(json.bufferViews)&&json.bufferViews.length>0&&json.bufferViews.length<=100000,'Buffer view count limit');
  // No extension-private byte pointers may be relocated.
  const stack=[json];
  while(stack.length){const value=stack.pop();if(value&&typeof value==='object'){
    requireThat(!Object.hasOwn(value,'extensions'),'Extension object is not supported');
    for(const child of Object.values(value))if(child&&typeof child==='object')stack.push(child);
  }}
  const ranges=json.bufferViews.map((v,i)=>{
    const start=v.byteOffset??0,end=start+v.byteLength;
    requireThat(v.buffer===0&&Number.isSafeInteger(start)&&start>=0&&Number.isSafeInteger(v.byteLength)&&v.byteLength>0&&Number.isSafeInteger(end)&&end<=declared,'Invalid buffer view '+i);
    return {start,end,i};
  });
  return {json,bin,ranges};
}
function encode(json,bin){
  const j=Buffer.from(JSON.stringify(json)), jp=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]);
  const bp=Buffer.concat([bin,Buffer.alloc((4-bin.length%4)%4)]);
  const h=Buffer.alloc(20),b=Buffer.alloc(8);
  h.write('glTF');h.writeUInt32LE(2,4);h.writeUInt32LE(28+jp.length+bp.length,8);h.writeUInt32LE(jp.length,12);h.writeUInt32LE(0x4e4f534a,16);
  b.writeUInt32LE(bp.length,0);b.writeUInt32LE(0x004e4942,4);
  return Buffer.concat([h,jp,b,bp]);
}
function normalized(json){
  const j=structuredClone(json);
  delete j.buffers[0].byteLength;
  for(const v of j.bufferViews)delete v.byteOffset;
  return j;
}
function verifyEquivalent(before,after){
  const a=decode(before),b=decode(after);
  assert.deepStrictEqual(normalized(a.json),normalized(b.json),'Non-layout JSON changed');
  for(const r of a.ranges){
    const s=b.ranges[r.i];
    requireThat(r.start%4===s.start%4,'Changed alignment');
    requireThat(a.bin.subarray(r.start,r.end).equals(b.bin.subarray(s.start,s.end)),'Buffer view bytes changed: '+r.i);
  }
  return true;
}
function repack(bytes){
  const {json,bin,ranges}=decode(bytes);
  const groups=[];
  for(const r of [...ranges].sort((a,b)=>a.start-b.start||a.end-b.end||a.i-b.i)){
    const last=groups.at(-1);
    // Preserve overlapping/adjacent views and their relative offsets.
    if(last&&r.start<=last.end){last.end=Math.max(last.end,r.end);last.views.push(r);}
    else groups.push({start:r.start,end:r.end,views:[r]});
  }
  const chunks=[];let cursor=0;
  for(const g of groups){
    const pad=(g.start%4-cursor%4+4)%4;
    if(pad)chunks.push(Buffer.alloc(pad));
    cursor+=pad;
    for(const r of g.views)json.bufferViews[r.i].byteOffset=cursor+r.start-g.start;
    const data=bin.subarray(g.start,g.end);chunks.push(data);cursor+=data.length;
  }
  json.buffers[0].byteLength=cursor;
  const candidate=encode(json,Buffer.concat(chunks,cursor));
  const result=candidate.length<bytes.length?candidate:bytes;
  verifyEquivalent(bytes,result);
  return result;
}
const GAP_PROFILE='core-glb-gap-repack-v1';
const INDEX_PROFILE='core-glb-u16-indices-v1';

// Conservative eligibility: only a whole, exclusive, non-overlapping index
// view, never an attribute, animation, skin, image or sparse view.
function indexCandidates(decoded){
  const {json:j,ranges}=decoded;
  requireThat(j.accessors.length<=100000,'Accessor count limit');
  const indices=new Set(),other=new Set(),viewUses=new Map();
  const useView=i=>{if(i!==undefined)viewUses.set(i,(viewUses.get(i)||0)+1);};
  for(const a of j.accessors){
    useView(a.bufferView);
    if(a.sparse){useView(a.sparse.indices.bufferView);useView(a.sparse.values.bufferView);}
  }
  for(const image of j.images||[])useView(image.bufferView);
  for(const mesh of j.meshes)for(const p of mesh.primitives){
    if(p.indices!==undefined && (p.mode??4)===4)indices.add(p.indices);
    else if(p.indices!==undefined)other.add(p.indices);
    for(const i of Object.values(p.attributes))other.add(i);
    for(const target of p.targets||[])for(const i of Object.values(target))other.add(i);
  }
  for(const skin of j.skins||[])other.add(skin.inverseBindMatrices);
  for(const animation of j.animations||[])for(const sampler of animation.samplers){
    other.add(sampler.input);other.add(sampler.output);
  }
  // An interval can overlap an earlier long interval even when its immediate
  // predecessor ends before it. Track the prefix maximum, and next start.
  const sorted=[...ranges].sort((a,b)=>a.start-b.start||a.end-b.end||a.i-b.i);
  const exclusive=new Set();let maxEnd=-1;
  for(let n=0;n<sorted.length;n++){
    const q=sorted[n];
    if(maxEnd<=q.start && (n+1===sorted.length||sorted[n+1].start>=q.end))exclusive.add(q.i);
    maxEnd=Math.max(maxEnd,q.end);
  }
  return [...indices].sort((a,b)=>a-b).filter(i=>{
    const a=j.accessors[i],v=j.bufferViews[a.bufferView];
    return !other.has(i)&&a.type==='SCALAR'&&a.componentType===5125&&!a.sparse&&!a.normalized&&
      (a.byteOffset??0)===0&&Number.isSafeInteger(a.count)&&a.count>0&&a.count%3===0&&
      v?.target===34963&&v.byteStride===undefined&&v.byteLength===a.count*4&&
      viewUses.get(a.bufferView)===1&&exclusive.has(a.bufferView);
  });
}
function verifyIndexEquivalence(before,after,converted){
  const a=decode(before),b=decode(after),allowed=new Set(indexCandidates(a));
  const aj=normalized(a.json),bj=normalized(b.json),changed=new Map();
  requireThat(Array.isArray(converted)&&new Set(converted).size===converted.length,'Invalid conversion proof');
  let checked=0;
  for(const i of converted){
    requireThat(allowed.has(i),'Ineligible converted index accessor');
    const x=aj.accessors[i],y=bj.accessors[i],view=x.bufferView;
    requireThat(y.componentType===5123 && bj.bufferViews[view].byteLength===x.count*2,'Invalid narrowed index layout');
    checked+=x.count;requireThat(checked<=1000000,'Index conversion budget');
    const ar=a.ranges[view],br=b.ranges[view];
    for(let n=0;n<x.count;n++)
      requireThat(a.bin.readUInt32LE(ar.start+n*4)===b.bin.readUInt16LE(br.start+n*2),'Decoded index changed');
    y.componentType=5125;bj.bufferViews[view].byteLength=aj.bufferViews[view].byteLength;
    changed.set(view,i);
  }
  assert.deepStrictEqual(aj,bj,'Unexpected non-index JSON change');
  for(const ar of a.ranges){
    const br=b.ranges[ar.i];
    requireThat(ar.start%4===br.start%4,'Changed alignment');
    if(!changed.has(ar.i))
      requireThat(a.bin.subarray(ar.start,ar.end).equals(b.bin.subarray(br.start,br.end)),'Non-index buffer view bytes changed');
  }
  return true;
}
function narrowIndices(bytes){
  const source=decode(bytes),baseline=repack(bytes);
  const {json:j,bin,ranges}=source;
  const eligible=indexCandidates(source);
  const converted=[];let scanned=0;
  // Copy only once; retain other bytes and compact gaps using the existing
  // lossless proof. Never use an index value reserved for primitive restart.
  const data=Buffer.from(bin);
  for(const i of eligible){
    const a=j.accessors[i],r=ranges[a.bufferView];
    if(scanned+a.count>1000000)break;
    scanned+=a.count;
    let fits=true;
    for(let n=0;n<a.count;n++)if(bin.readUInt32LE(r.start+n*4)>65534){fits=false;break;}
    if(!fits)continue;
    for(let n=0;n<a.count;n++)data.writeUInt16LE(bin.readUInt32LE(r.start+n*4),r.start+n*2);
    a.componentType=5123;j.bufferViews[a.bufferView].byteLength=a.count*2;converted.push(i);
  }
  if(!converted.length)return {bytes:baseline,converted:[]};
  const candidate=repack(encode(j,data));
  if(candidate.length>=baseline.length)return {bytes:baseline,converted:[]};
  verifyIndexEquivalence(bytes,candidate,converted);
  return {bytes:candidate,converted};
}
// Measure physical GLB byte ranges referenced by mesh definitions, once per
// range even when accessors, primitives or instances share/overlap views.
// Whole views can include stride padding or other data. This is a source
// payload proxy, not a GPU allocation or a claim about engine upload layout.
function geometryPayload(decoded){
  const {json:j,ranges}=decoded;
  const vertex=new Set(),index=new Set();
  function use(set,i){
    const a=j.accessors[i];
    requireThat(a!==undefined,'Invalid geometry accessor');
    const add=v=>{
      requireThat(Number.isSafeInteger(v)&&v>=0&&v<ranges.length,'Invalid geometry buffer view');
      set.add(v);
    };
    if(a.bufferView!==undefined)add(a.bufferView);
    if(a.sparse){add(a.sparse.indices.bufferView);add(a.sparse.values.bufferView);}
  }
  for(const mesh of j.meshes)for(const primitive of mesh.primitives){
    for(const i of Object.values(primitive.attributes))use(vertex,i);
    for(const target of primitive.targets||[])for(const i of Object.values(target))use(vertex,i);
    if(primitive.indices!==undefined)use(index,primitive.indices);
  }
  function unionBytes(views){
    let end=0,total=0;
    for(const r of [...views].map(i=>ranges[i]).sort((a,b)=>a.start-b.start||a.end-b.end)){
      total+=Math.max(0,r.end-Math.max(r.start,end));
      end=Math.max(end,r.end);
    }
    return total;
  }
  const v=unionBytes(vertex),i=unionBytes(index),combined=unionBytes(new Set([...vertex,...index]));
  return {vertex:v,index:i,combined,sharedBetweenVertexAndIndex:v+i-combined};
}
function counts(bytes,metrics){
  const decoded=decode(bytes),{json:j}=decoded;
  let vertices=0;
  const stack=[...j.scenes[j.scene].nodes];
  while(stack.length){const n=j.nodes[stack.pop()];if(n.mesh!==undefined)
    for(const p of j.meshes[n.mesh].primitives)vertices+=j.accessors[p.attributes.POSITION].count;
    stack.push(...(n.children||[]));
  }
  const views=new Set();
  for(const a of j.animations||[])for(const s of a.samplers)for(const i of [s.input,s.output]){
    const x=j.accessors[i];if(x.bufferView!==undefined)views.add(x.bufferView);
    if(x.sparse){views.add(x.sparse.indices.bufferView);views.add(x.sparse.values.bufferView);}
  }
  const indices=new Set();
  for(const mesh of j.meshes)for(const p of mesh.primitives)if(p.indices!==undefined)indices.add(p.indices);
  const indexAccessorBytes=[...indices].reduce((n,i)=>{
    const a=j.accessors[i];return n+a.count*({5121:1,5123:2,5125:4}[a.componentType]);
  },0);
  return {glbBytes:bytes.length,indexAccessorBytes,geometryReferencedViewBytes:geometryPayload(decoded),triangles:metrics.triangles,vertices,drawCalls:metrics.drawCalls,
    estimatedTextureMemoryBytes:metrics.textureBytes,animationReferencedViewBytes:[...views].reduce((n,i)=>n+j.bufferViews[i].byteLength,0),clips:metrics.clips};
}
async function optimize(bytes,spec,descriptor,profile=GAP_PROFILE){
  const t=performance.now();
  requireThat([GAP_PROFILE,INDEX_PROFILE].includes(profile),'Unsupported optimization profile');
  requireThat(sha(bytes)===descriptor.runtime.sha256,'Source runtime digest mismatch');
  const before=await inspectModel(bytes,spec,descriptor);
  const result=profile===INDEX_PROFILE?narrowIndices(bytes):{bytes:repack(bytes),converted:[]};
  const out=result.bytes;
  const after=await inspectModel(out,spec,descriptor);
  const a=counts(bytes,before),b=counts(out,after);
  assert.deepStrictEqual({...a,glbBytes:0,indexAccessorBytes:0,geometryReferencedViewBytes:null},
    {...b,glbBytes:0,indexAccessorBytes:0,geometryReferencedViewBytes:null},'Structural metrics changed');
  const saved=a.indexAccessorBytes-b.indexAccessorBytes;
  requireThat(saved>=0,'Index payload grew');
  const av=a.geometryReferencedViewBytes,bv=b.geometryReferencedViewBytes;
  assert.deepStrictEqual(bv,{...av,index:av.index-saved,combined:av.combined-saved},
    'Unexpected geometry buffer-view payload change');
  const identity={algorithm:profile,assetId:descriptor.id,sourceRevision:descriptor.revision,
    sourceMasterSHA256:descriptor.source.sha256,sourceRuntimeSHA256:sha(bytes),derivedRuntimeSHA256:sha(out)};
  return {bytes:out,report:{version:1,identity,derivativeId:sha(JSON.stringify(identity)),
    status:out.length<bytes.length?'reduced':'no-benefit',before:a,after:b,bytesSaved:bytes.length-out.length,
    convertedIndexAccessors:result.converted,indexAccessorBytesSaved:a.indexAccessorBytes-b.indexAccessorBytes,
    equivalence:result.converted.length?'decoded triangle indices exact; all other buffer-view bytes and non-layout core JSON identical':'all buffer-view bytes and non-layout core JSON identical',
    geometryAndAnimation:'exact decoded core data preserved; no rendered deviation measurement',
    visualRegression:'not-rendered',engineCompatibility:'not-verified',previewPackageBytes:'not-measured',releaseReady:false,
    geometryMemoryInterpretation:'unique referenced source byte ranges; actual GPU allocation not measured',
    elapsedMilliseconds:performance.now()-t,processPeakRSSKiB:process.resourceUsage().maxRSS}};
}
function outputDirectory(source,out,repository=path.resolve(__dirname,'../../..')){
  const destination=path.join(fs.realpathSync(path.dirname(path.resolve(out))),path.basename(path.resolve(out)));
  const within=(root)=>{const rel=path.relative(fs.realpathSync(root),destination);return rel===''||(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep));};
  requireThat(!within(source)&&!within(repository),'Output must be outside the repository and source candidate');
  return destination;
}
async function main(){
  const [dir,out,flag,profile]=process.argv.slice(2);
  requireThat(dir&&out&&(process.argv.length===4||(process.argv.length===6&&flag==='--profile'&&[GAP_PROFILE,INDEX_PROFILE].includes(profile))),
    'Usage: node optimize_glb.cjs CANDIDATE_DIR NEW_OUTPUT_DIR [--profile core-glb-gap-repack-v1|core-glb-u16-indices-v1]');
  const destination=outputDirectory(dir,out);
  const descriptorPath=path.join(dir,'candidate.json');
  requireThat(fs.lstatSync(descriptorPath).isFile()&&fs.statSync(descriptorPath).size<=65536,'Invalid descriptor file');
  const m=JSON.parse(fs.readFileSync(descriptorPath,'utf8'));
  const spec=manifest.assets.find(a=>a.id===m.id&&a.kind==='model');
  requireThat(spec,'Unknown model');metadata(m,spec);
  await validateCandidate(dir,spec);
  const runtime=path.join(dir,m.runtime.path);
  requireThat(fs.lstatSync(runtime).isFile()&&fs.statSync(runtime).size<=LIMIT,'Invalid runtime file');
  const result=await optimize(fs.readFileSync(runtime),spec,m,profile);
  fs.mkdirSync(destination); // exclusive; do not overwrite any artifact
  fs.writeFileSync(path.join(destination,result.report.identity.derivedRuntimeSHA256+'.glb'),result.bytes,{flag:'wx'});
  fs.writeFileSync(path.join(destination,'optimization.json'),JSON.stringify(result.report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify(result.report,null,2));
}
module.exports={repack,verifyEquivalent,optimize,encode,outputDirectory,narrowIndices,verifyIndexEquivalence,geometryPayload:(bytes)=>geometryPayload(decode(bytes))};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
