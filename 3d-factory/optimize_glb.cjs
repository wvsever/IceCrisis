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
const IMAGE_PROFILE='core-glb-identical-image-views-v1';
const VERTEX_PROFILE='core-glb-exact-vertex-tuples-v1';
const STEP_PROFILE='core-glb-exact-step-keys-v1';
const LINEAR_PROFILE='core-glb-exact-linear-trs-keys-v1';
const QUAT_PROFILE='core-glb-exact-quaternion-plateaus-v1';
const COMBINED_PROFILE='core-glb-combined-lossless-v1';
const PRIMITIVE_PROFILE='core-glb-contiguous-shared-primitive-consolidation-v1';
const DISJOINT_PROFILE='core-glb-disjoint-primitive-consolidation-v1';
const TIMELINE_PROFILE='core-glb-identical-animation-timelines-v1';
const PROFILES=[GAP_PROFILE,INDEX_PROFILE,IMAGE_PROFILE,VERTEX_PROFILE,STEP_PROFILE,LINEAR_PROFILE,QUAT_PROFILE,COMBINED_PROFILE,PRIMITIVE_PROFILE,DISJOINT_PROFILE,TIMELINE_PROFILE];
// Immutable algorithm order for v1. Image view indices may be renumbered,
// so perform that operation last. Vertex remapping precedes index narrowing.
const COMBINED_STAGES=Object.freeze([GAP_PROFILE,VERTEX_PROFILE,INDEX_PROFILE,STEP_PROFILE,LINEAR_PROFILE,QUAT_PROFILE,IMAGE_PROFILE]);

// Only exclusively owned, tightly packed float32 STEP TRS samplers.
// Shared input timelines, morph weights, sparse/interleaved views and other
// interpolation modes are deliberately not rewritten.
function stepLayouts({json:j,ranges},interpolation='STEP',quaternion=false){
  const uses=new Map(),viewUses=new Map();
  const use=(map,i)=>{if(i!==undefined)map.set(i,(map.get(i)||0)+1);};
  for(const a of j.accessors||[]){
    use(viewUses,a.bufferView);
    if(a.sparse){use(viewUses,a.sparse.indices.bufferView);use(viewUses,a.sparse.values.bufferView);}
  }
  for(const image of j.images||[])use(viewUses,image.bufferView);
  for(const mesh of j.meshes||[])for(const p of mesh.primitives){
    use(uses,p.indices);for(const i of Object.values(p.attributes))use(uses,i);
    for(const t of p.targets||[])for(const i of Object.values(t))use(uses,i);
  }
  for(const skin of j.skins||[])use(uses,skin.inverseBindMatrices);
  for(const a of j.animations||[])for(const s of a.samplers){use(uses,s.input);use(uses,s.output);}
  const sorted=[...ranges].sort((a,b)=>a.start-b.start||a.end-b.end||a.i-b.i),exclusive=new Set();
  let end=-1;
  for(let n=0;n<sorted.length;n++){
    const r=sorted[n];
    if(end<=r.start&&(n+1===sorted.length||sorted[n+1].start>=r.end))exclusive.add(r.i);
    end=Math.max(end,r.end);
  }
  function layout(id,type,width){
    const a=j.accessors[id],v=j.bufferViews[a?.bufferView],r=ranges[a?.bufferView];
    if(!a||!v||!r||uses.get(id)!==1||viewUses.get(a.bufferView)!==1||!exclusive.has(a.bufferView)||
      a.type!==type||a.componentType!==5126||a.normalized||a.sparse||(a.byteOffset??0)!==0||
      !Number.isSafeInteger(a.count)||a.count<3||a.count>100000||v.byteStride!==undefined||v.target!==undefined||
      r.end-r.start!==a.count*width||
      !Object.keys(v).every(k=>['buffer','byteOffset','byteLength','name'].includes(k))||
      !Object.keys(a).every(k=>['bufferView','byteOffset','componentType','count','type','normalized','min','max','name'].includes(k)))return null;
    return {id,view:a.bufferView,width,count:a.count};
  }
  const eligible=new Map();let total=0;
  for(const [ai,a] of (j.animations||[]).entries()){
    const paths=new Map();
    for(const ch of a.channels){
      if(!paths.has(ch.sampler))paths.set(ch.sampler,new Set());
      paths.get(ch.sampler).add(ch.target.path);
    }
    for(const [si,s] of a.samplers.entries()){
      const targets=paths.get(si);
      if((s.interpolation??'LINEAR')!==interpolation||!targets?.size||
        ![...targets].every(t=>(quaternion?['rotation']:interpolation==='STEP'?['translation','rotation','scale']:['translation','scale']).includes(t)))continue;
      const rotation=targets.has('rotation');
      if(rotation&&targets.size!==1)continue;
      const input=layout(s.input,'SCALAR',4),output=layout(s.output,rotation?'VEC4':'VEC3',rotation?16:12);
      if(!input||!output||input.count!==output.count)continue;
      if(total+input.count>500000||eligible.size>=256)continue;
      total+=input.count;
      eligible.set(ai+':'+si,{ai,si,input,output});
    }
  }
  return eligible;
}
function stepRow(d,a,i){
  const start=d.ranges[a.view].start+i*a.width;
  return d.bin.subarray(start,start+a.width);
}
function stepTime(d,a,i){return stepRow(d,a,i).readFloatLE(0);}
function checkedStepTimes(d,a){
  let previous=-Infinity;
  for(let i=0;i<a.count;i++){
    const t=stepTime(d,a,i);
    requireThat(Number.isFinite(t)&&t>=0&&t>previous,'Invalid STEP timeline');
    previous=t;
  }
}
// Independent sweep: every original event must match the value held by the
// output at that time; every output event must be an original event. This
// proves the piecewise-constant function on every interval, not sampled poses.
function verifyStepEquivalence(before,after,proof){
  const a=decode(before),b=decode(after),layouts=stepLayouts(a),expected=normalized(a.json),changed=new Set();
  requireThat(Array.isArray(proof)&&proof.length<=256,'Invalid STEP conversion proof');
  const seen=new Set();let removed=0,saved=0;
  for(const item of proof){
    const key=item.animation+':'+item.sampler,x=layouts.get(key);
    requireThat(x&&!seen.has(key),'Ineligible STEP sampler');
    seen.add(key);
    const n=b.json.accessors[x.input.id].count;
    requireThat(Number.isSafeInteger(n)&&n>=2&&n<x.input.count&&b.json.accessors[x.output.id].count===n,'Invalid STEP key count');
    const y={input:{...x.input,count:n},output:{...x.output,count:n}};
    checkedStepTimes(a,x.input);checkedStepTimes(b,y.input);
    requireThat(stepRow(a,x.input,0).equals(stepRow(b,y.input,0))&&
      stepRow(a,x.input,x.input.count-1).equals(stepRow(b,y.input,n-1)),'STEP endpoint changed');
    let k=0;
    for(let i=0;i<x.input.count;i++){
      const t=stepTime(a,x.input,i);
      if(k+1<n){
        const next=stepTime(b,y.input,k+1);
        requireThat(next>=t,'Invented STEP event');
        if(next===t){k++;requireThat(stepRow(a,x.input,i).equals(stepRow(b,y.input,k)),'STEP timestamp bytes changed');}
      }
      requireThat(stepRow(a,x.output,i).equals(stepRow(b,y.output,k)),'STEP held value changed');
    }
    requireThat(k===n-1,'Unmatched STEP event');
    const delta=x.input.count-n;
    requireThat(item.removed===delta,'STEP removal count mismatch');
    removed+=delta;saved+=delta*(x.input.width+x.output.width);
    for(const row of [x.input,x.output]){
      expected.accessors[row.id].count=n;
      expected.bufferViews[row.view].byteLength=n*row.width;
      changed.add(row.view);
    }
  }
  assert.deepStrictEqual(expected,normalized(b.json),'Unexpected non-layout STEP JSON change');
  for(const r of a.ranges){
    requireThat(r.start%4===b.ranges[r.i].start%4,'Changed alignment');
    if(!changed.has(r.i))requireThat(viewBytes(a,r.i).equals(viewBytes(b,r.i)),'Non-STEP buffer view bytes changed');
  }
  return {removed,saved};
}
function reduceStepKeys(bytes){
  const source=decode(bytes),baseline=repack(bytes),layouts=stepLayouts(source);
  const json=structuredClone(source.json),data=Buffer.from(source.bin),stepSamplers=[];
  for(const x of layouts.values()){
    checkedStepTimes(source,x.input);
    const keep=[0];
    for(let i=1;i<x.input.count-1;i++)
      if(!stepRow(source,x.output,i).equals(stepRow(source,x.output,keep.at(-1))))keep.push(i);
    keep.push(x.input.count-1);
    if(keep.length===x.input.count)continue;
    for(const row of [x.input,x.output]){
      const r=source.ranges[row.view];
      for(const [n,i] of keep.entries())stepRow(source,row,i).copy(data,r.start+n*row.width);
      json.accessors[row.id].count=keep.length;
      json.bufferViews[row.view].byteLength=keep.length*row.width;
    }
    stepSamplers.push({animation:x.ai,sampler:x.si,removed:x.input.count-keep.length});
  }
  if(!stepSamplers.length)return {bytes:baseline,stepSamplers:[],removedKeys:0,animationBytesSaved:0};
  const candidate=repack(encode(json,data));
  if(candidate.length>=baseline.length)return {bytes:baseline,stepSamplers:[],removedKeys:0,animationBytesSaved:0};
  const {removed,saved}=verifyStepEquivalence(bytes,candidate,stepSamplers);
  return {bytes:candidate,stepSamplers,removedKeys:removed,animationBytesSaved:saved};
}

// Float32 numbers are exact integer multiples of 2^-149. Convert the
// encoded bits to that integer, not a rounded floating-point slope.
function exactFloat32(row,offset=0){
  const bits=row.readUInt32LE(offset),exponent=(bits>>>23)&255,mantissa=bits&0x7fffff;
  requireThat(exponent!==255,'Nonfinite LINEAR key');
  const magnitude=exponent===0?BigInt(mantissa):BigInt(0x800000|mantissa)<<BigInt(exponent-1);
  return bits>>>31?-magnitude:magnitude;
}
function linearPoint(d,x,i){
  return [exactFloat32(stepRow(d,x.input,i)),...[0,4,8].map(k=>exactFloat32(stepRow(d,x.output,i),k))];
}
function collinear(a,b,c){
  const dt=c[0]-a[0],at=b[0]-a[0];
  return dt>0n&&at>0n&&at<dt&&[1,2,3].every(k=>(b[k]-a[k])*dt===(c[k]-a[k])*at);
}
function linearSupported(d,x){
  checkedStepTimes(d,x.input);
  // Preserve signed-zero identities conservatively, including at removed keys.
  for(let i=0;i<x.input.count;i++){
    for(const row of [stepRow(d,x.input,i),stepRow(d,x.output,i)])
      for(let k=0;k<row.length;k+=4){
        const bits=row.readUInt32LE(k);
        if(bits===0x80000000||((bits>>>23)&255)===255)return false;
      }
  }
  return true;
}
function verifyLinearEquivalence(before,after,proof,quaternion=false){
  const a=decode(before),b=decode(after),layouts=stepLayouts(a,'LINEAR',quaternion),expected=normalized(a.json),changed=new Set();
  requireThat(Array.isArray(proof)&&proof.length<=256,'Invalid LINEAR conversion proof');
  const seen=new Set();let removed=0,saved=0;
  for(const item of proof){
    const key=item.animation+':'+item.sampler,x=layouts.get(key);
    requireThat(x&&!seen.has(key)&&linearSupported(a,x),'Ineligible LINEAR sampler');seen.add(key);
    const n=b.json.accessors[x.input.id].count;
    requireThat(Number.isSafeInteger(n)&&n>=2&&n<x.input.count&&b.json.accessors[x.output.id].count===n,'Invalid LINEAR key count');
    const y={input:{...x.input,count:n},output:{...x.output,count:n}};
    requireThat(linearSupported(b,y),'Unsupported LINEAR output');
    for(const row of ['input','output']){
      requireThat(stepRow(a,x[row],0).equals(stepRow(b,y[row],0))&&
        stepRow(a,x[row],x.input.count-1).equals(stepRow(b,y[row],n-1)),'LINEAR endpoint changed');
    }
    // Independent sweep of every original key against the enclosing output
    // segment. Retained events must be byte-identical original events.
    let k=0;
    for(let i=0;i<x.input.count;i++){
      const t=stepTime(a,x.input,i);
      if(k+1<n){
        const next=stepTime(b,y.input,k+1);
        requireThat(next>=t,'Invented LINEAR event');
        if(next===t)k++;
      }
      if(t===stepTime(b,y.input,k)){
        requireThat(stepRow(a,x.input,i).equals(stepRow(b,y.input,k))&&
          stepRow(a,x.output,i).equals(stepRow(b,y.output,k)),'Retained LINEAR key changed');
      }else{
        requireThat(k+1<n&&(quaternion?
          stepRow(b,y.output,k).equals(stepRow(a,x.output,i))&&
          stepRow(b,y.output,k+1).equals(stepRow(a,x.output,i)):
          collinear(linearPoint(b,y,k),linearPoint(a,x,i),linearPoint(b,y,k+1))),
          quaternion?'Quaternion plateau changed':'LINEAR interpolation changed');
      }
    }
    requireThat(k===n-1,'Unmatched LINEAR event');
    const delta=x.input.count-n;
    requireThat(item.removed===delta,'LINEAR removal count mismatch');
    removed+=delta;saved+=delta*(x.input.width+x.output.width);
    for(const row of [x.input,x.output]){
      expected.accessors[row.id].count=n;
      expected.bufferViews[row.view].byteLength=n*row.width;
      changed.add(row.view);
    }
  }
  assert.deepStrictEqual(expected,normalized(b.json),'Unexpected non-layout LINEAR JSON change');
  for(const r of a.ranges){
    requireThat(r.start%4===b.ranges[r.i].start%4,'Changed alignment');
    if(!changed.has(r.i))requireThat(viewBytes(a,r.i).equals(viewBytes(b,r.i)),'Non-LINEAR buffer view bytes changed');
  }
  return {removed,saved};
}
function reduceLinearKeys(bytes,quaternion=false){
  const source=decode(bytes),baseline=repack(bytes),layouts=stepLayouts(source,'LINEAR',quaternion);
  const json=structuredClone(source.json),data=Buffer.from(source.bin),linearSamplers=[];
  for(const x of layouts.values()){
    if(!linearSupported(source,x))continue;
    const keep=[0];
    if(quaternion){
      // A rotating interval must retain BOTH original boundary keys. Only
      // delete the interior of a run of bit-identical quaternion values.
      for(let i=1;i<x.input.count-1;i++){
        const current=stepRow(source,x.output,i);
        if(!current.equals(stepRow(source,x.output,i-1))||
          !current.equals(stepRow(source,x.output,i+1)))keep.push(i);
      }
    }else{
      let prev=linearPoint(source,x,0),current=linearPoint(source,x,1);
      // Compare adjacent original slopes; every change of slope is retained.
      for(let i=1;i<x.input.count-1;i++){
        const next=linearPoint(source,x,i+1);
        if(!collinear(prev,current,next))keep.push(i);
        prev=current;current=next;
      }
    }
    keep.push(x.input.count-1);
    if(keep.length===x.input.count)continue;
    for(const row of [x.input,x.output]){
      const r=source.ranges[row.view];
      for(const [n,i] of keep.entries())stepRow(source,row,i).copy(data,r.start+n*row.width);
      json.accessors[row.id].count=keep.length;
      json.bufferViews[row.view].byteLength=keep.length*row.width;
    }
    linearSamplers.push({animation:x.ai,sampler:x.si,removed:x.input.count-keep.length});
  }
  if(!linearSamplers.length)return {bytes:baseline,linearSamplers:[],removedKeys:0,animationBytesSaved:0};
  const candidate=repack(encode(json,data));
  if(candidate.length>=baseline.length)return {bytes:baseline,linearSamplers:[],removedKeys:0,animationBytesSaved:0};
  const {removed,saved}=verifyLinearEquivalence(bytes,candidate,linearSamplers,quaternion);
  return {bytes:candidate,linearSamplers,removedKeys:removed,animationBytesSaved:saved};
}

// Separate profile identity and report fields. The independent verifier
// never accepts a nonconstant quaternion segment with a removed key.
function reduceQuaternionKeys(bytes){
  const {linearSamplers,...result}=reduceLinearKeys(bytes,true);
  return {...result,quaternionSamplers:linearSamplers};
}
function verifyQuaternionEquivalence(before,after,proof){
  return verifyLinearEquivalence(before,after,proof,true);
}

// First conservative profile: one indexed triangle primitive, no morph
// targets, no custom attributes or shared/interleaved/sparse backing views.
// All core vertex attributes (including joints and weights) participate.
const COMPONENT_BYTES={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
function vertexLayout({json:j,ranges}){
  if(j.meshes?.length!==1||j.meshes[0].primitives.length!==1)return null;
  const p=j.meshes[0].primitives[0];
  if((p.mode??4)!==4||p.indices===undefined||p.targets?.length)return null;
  const keys=Object.keys(p.attributes).sort();
  if(!keys.includes('POSITION')||keys.length>16||
    !keys.every(k=>/^(POSITION|NORMAL|TANGENT|TEXCOORD_[0-9]+|COLOR_[0-9]+|JOINTS_[0-9]+|WEIGHTS_[0-9]+)$/.test(k)))return null;
  const ids=[...keys.map(k=>p.attributes[k]),p.indices];
  if(new Set(ids).size!==ids.length)return null;
  const other=new Set();
  for(const s of j.skins||[])other.add(s.inverseBindMatrices);
  for(const a of j.animations||[])for(const s of a.samplers){other.add(s.input);other.add(s.output);}
  const viewUses=new Map();
  const use=i=>{if(i!==undefined)viewUses.set(i,(viewUses.get(i)||0)+1);};
  for(const a of j.accessors){use(a.bufferView);if(a.sparse){use(a.sparse.indices.bufferView);use(a.sparse.values.bufferView);}}
  for(const i of j.images||[])use(i.bufferView);
  const sorted=[...ranges].sort((a,b)=>a.start-b.start||a.end-b.end||a.i-b.i),exclusive=new Set();
  let end=-1;
  for(let n=0;n<sorted.length;n++){
    const r=sorted[n];
    if(end<=r.start&&(n+1===sorted.length||sorted[n+1].start>=r.end))exclusive.add(r.i);
    end=Math.max(end,r.end);
  }
  const attrs=[];let count=null,totalWidth=0;
  for(const [n,id] of ids.entries()){
    const index=n===keys.length,a=j.accessors[id],v=j.bufferViews[a?.bufferView],r=ranges[a?.bufferView];
    if(!a||!v||!r||other.has(id)||a.sparse||(a.byteOffset??0)!==0||v.byteStride!==undefined||
      viewUses.get(a.bufferView)!==1||!exclusive.has(a.bufferView)||
      !Object.keys(v).every(k=>['buffer','byteOffset','byteLength','target','name'].includes(k))||
      !Object.keys(a).every(k=>['bufferView','byteOffset','componentType','count','type','normalized','min','max','name'].includes(k)))return null;
    const size=COMPONENT_BYTES[a.componentType],components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],width=size*components;
    if(!Number.isSafeInteger(a.count)||a.count<=0||!size||!components||r.end-r.start!==width*a.count)return null;
    const row={id,view:a.bufferView,width,count:a.count};
    if(index){
      if(a.type!=='SCALAR'||![5121,5123,5125].includes(a.componentType)||a.normalized||
        a.count%3!==0||a.count>240000||v.target!==34963)return null;
      return {attrs,index:row,count,totalWidth};
    }
    if(width%4!==0||v.target!==34962||a.type==='SCALAR'||a.count>100000)return null;
    if(count===null)count=a.count;
    if(count!==a.count)return null;
    totalWidth+=width;if(totalWidth>256)return null;
    attrs.push(row);
  }
  return null;
}
function vertexRow(decoded,a,i){
  const r=decoded.ranges[a.view],start=r.start+i*a.width;
  return decoded.bin.subarray(start,start+a.width);
}
function vertexIndex(decoded,a,i){return vertexRow(decoded,a,i).readUIntLE(0,a.width);}
function verifyVertexEquivalence(before,after,mapping){
  const a=decode(before),b=decode(after),x=vertexLayout(a),y=vertexLayout(b);
  requireThat(x&&y&&Array.isArray(mapping)&&mapping.length===x.count&&y.count<=x.count,'Invalid vertex conversion proof');
  const seen=new Set(),changed=new Set();
  for(let i=0;i<x.count;i++){
    const target=mapping[i];
    requireThat(Number.isSafeInteger(target)&&target>=0&&target<y.count,'Invalid vertex mapping');
    if(!seen.has(target)){requireThat(target===seen.size,'Noncanonical vertex mapping');seen.add(target);}
    for(let k=0;k<x.attrs.length;k++)
      requireThat(vertexRow(a,x.attrs[k],i).equals(vertexRow(b,y.attrs[k],target)),'Vertex attribute tuple changed');
  }
  requireThat(seen.size===y.count,'Unmapped output vertex');
  const expected=normalized(a.json);
  for(const attr of x.attrs){
    expected.accessors[attr.id].count=y.count;
    expected.bufferViews[attr.view].byteLength=y.count*attr.width;
    changed.add(attr.view);
  }
  let min=Infinity,max=-Infinity;
  for(let i=0;i<x.index.count;i++){
    const old=vertexIndex(a,x.index,i),value=vertexIndex(b,y.index,i);
    requireThat(old<x.count&&value===mapping[old],'Triangle corner mapping changed');
    min=Math.min(min,value);max=Math.max(max,value);
  }
  const index=expected.accessors[x.index.id];
  if(index.min!==undefined)index.min=[min];
  if(index.max!==undefined)index.max=[max];
  changed.add(x.index.view);
  assert.deepStrictEqual(expected,normalized(b.json),'Unexpected non-layout vertex JSON change');
  for(const r of a.ranges){
    requireThat(r.start%4===b.ranges[r.i].start%4,'Changed alignment');
    if(!changed.has(r.i))requireThat(viewBytes(a,r.i).equals(viewBytes(b,r.i)),'Non-vertex buffer view bytes changed');
  }
  return true;
}
function deduplicateVertices(bytes){
  const source=decode(bytes),baseline=repack(bytes),layout=vertexLayout(source);
  if(!layout)return {bytes:baseline,removedVertices:0,vertexBytesSaved:0};
  const {attrs,index,count,totalWidth}=layout;
  const seen=new Map(),mapping=[],representatives=[];
  // Exact fixed-width tuple keys, not epsilon welding or hash-only matching.
  for(let i=0;i<count;i++){
    const key=Buffer.concat(attrs.map(a=>vertexRow(source,a,i)),totalWidth).toString('base64');
    if(!seen.has(key)){seen.set(key,representatives.length);representatives.push(i);}
    mapping.push(seen.get(key));
  }
  const removedVertices=count-representatives.length;
  if(!removedVertices)return {bytes:baseline,removedVertices:0,vertexBytesSaved:0};
  const json=structuredClone(source.json),data=Buffer.from(source.bin);
  for(const attr of attrs){
    const r=source.ranges[attr.view];
    for(const [n,i] of representatives.entries())vertexRow(source,attr,i).copy(data,r.start+n*attr.width);
    json.accessors[attr.id].count=representatives.length;
    json.bufferViews[attr.view].byteLength=representatives.length*attr.width;
  }
  let min=Infinity,max=-Infinity;
  for(let n=0;n<index.count;n++){
    const old=vertexIndex(source,index,n);
    requireThat(old<count,'Index outside vertex range');
    const value=mapping[old];
    data.writeUIntLE(value,source.ranges[index.view].start+n*index.width,index.width);
    min=Math.min(min,value);max=Math.max(max,value);
  }
  if(json.accessors[index.id].min!==undefined)json.accessors[index.id].min=[min];
  if(json.accessors[index.id].max!==undefined)json.accessors[index.id].max=[max];
  const candidate=repack(encode(json,data));
  if(candidate.length>=baseline.length)return {bytes:baseline,removedVertices:0,vertexBytesSaved:0};
  verifyVertexEquivalence(bytes,candidate,mapping);
  return {bytes:candidate,removedVertices,vertexBytesSaved:removedVertices*totalWidth};
}

// Only exclusive, non-overlapping, plain image views can be removed.
// Preserve separate image, texture and sampler objects and every image byte.
function imageCandidates({json:j,ranges}){
  const other=new Set(),mimes=new Map();
  for(const a of j.accessors||[]){
    other.add(a.bufferView);
    if(a.sparse){other.add(a.sparse.indices.bufferView);other.add(a.sparse.values.bufferView);}
  }
  for(const image of j.images||[]){
    const i=image.bufferView;
    if(!mimes.has(i))mimes.set(i,new Set());
    mimes.get(i).add(image.mimeType);
  }
  const sorted=[...ranges].sort((a,b)=>a.start-b.start||a.end-b.end||a.i-b.i);
  const result=new Map();let maxEnd=-1;
  for(let n=0;n<sorted.length;n++){
    const r=sorted[n],v=j.bufferViews[r.i],mime=mimes.get(r.i);
    if(mime?.size===1&&!other.has(r.i)&&maxEnd<=r.start&&
       (n+1===sorted.length||sorted[n+1].start>=r.end)&&
       Object.keys(v).every(k=>['buffer','byteOffset','byteLength'].includes(k)))
      result.set(r.i,[...mime][0]);
    maxEnd=Math.max(maxEnd,r.end);
  }
  return result;
}
function remapImageViews(j,duplicates){
  const map=new Map(),kept=[];
  for(let i=0;i<j.bufferViews.length;i++){
    if(!duplicates.has(i)){map.set(i,kept.length);kept.push(j.bufferViews[i]);}
  }
  for(const [i,target] of duplicates)map.set(i,map.get(target));
  const remap=o=>{if(o.bufferView!==undefined){
    requireThat(map.has(o.bufferView),'Invalid buffer view reference');
    o.bufferView=map.get(o.bufferView);
  }};
  for(const a of j.accessors||[]){
    remap(a);
    if(a.sparse){remap(a.sparse.indices);remap(a.sparse.values);}
  }
  for(const i of j.images||[])remap(i);
  j.bufferViews=kept;
  return map;
}
function viewBytes(decoded,i){
  const r=decoded.ranges[i];
  return decoded.bin.subarray(r.start,r.end);
}
function verifyImageEquivalence(before,after,pairs){
  const a=decode(before),b=decode(after),allowed=imageCandidates(a);
  requireThat(Array.isArray(pairs),'Invalid image conversion proof');
  const duplicates=new Map();
  for(const pair of pairs){
    requireThat(Array.isArray(pair)&&pair.length===2,'Invalid image conversion pair');
    const [i,target]=pair;
    requireThat(Number.isSafeInteger(i)&&Number.isSafeInteger(target)&&target<i&&
      allowed.has(i)&&allowed.get(i)===allowed.get(target)&&!duplicates.has(i)&&
      !duplicates.has(target),'Ineligible image view conversion');
    requireThat(viewBytes(a,i).equals(viewBytes(a,target)),'Image payload differs');
    duplicates.set(i,target);
  }
  for(const target of duplicates.values())requireThat(!duplicates.has(target),'Chained image conversion');
  const expected=structuredClone(a.json),map=remapImageViews(expected,duplicates);
  assert.deepStrictEqual(normalized(expected),normalized(b.json),'Unexpected non-layout image JSON change');
  for(const r of a.ranges){
    const target=map.get(r.i),s=b.ranges[target];
    requireThat(viewBytes(a,r.i).equals(viewBytes(b,target)),'Buffer view bytes changed: '+r.i);
    if(!duplicates.has(r.i))requireThat(r.start%4===s.start%4,'Changed alignment');
  }
  return true;
}
function deduplicateImages(bytes){
  const source=decode(bytes),baseline=repack(bytes);
  const eligible=imageCandidates(source),seen=new Map(),duplicates=new Map();
  // Candidates are non-overlapping, so hashing and exact comparisons are
  // bounded by the GLB byte budget; retain one representative per digest.
  for(const [i,mime] of [...eligible].sort((a,b)=>a[0]-b[0])){
    const data=viewBytes(source,i),key=mime+':'+data.length+':'+sha(data);
    if(seen.has(key)){
      const target=seen.get(key);
      requireThat(data.equals(viewBytes(source,target)),'Image digest collision');
      duplicates.set(i,target);
    }else seen.set(key,i);
  }
  if(!duplicates.size)return {bytes:baseline,imagePairs:[]};
  const json=structuredClone(source.json);
  remapImageViews(json,duplicates);
  const candidate=repack(encode(json,source.bin));
  if(candidate.length>=baseline.length)return {bytes:baseline,imagePairs:[]};
  const imagePairs=[...duplicates];
  verifyImageEquivalence(bytes,candidate,imagePairs);
  return {bytes:candidate,imagePairs};
}
// Share only exclusive packed float32 timestamp views, never output values.
// Retain each accessor identity, metadata, sampler, channel and clip.
function timelineCandidates({json:j,ranges,bin}){
  if(j.accessors.length>100000)return new Set();
  const inputs=new Set(),other=new Set(),viewUses=new Map();
  const use=i=>{if(i!==undefined)viewUses.set(i,(viewUses.get(i)||0)+1);};
  for(const a of j.accessors){
    use(a.bufferView);
    if(a.sparse){use(a.sparse.indices.bufferView);use(a.sparse.values.bufferView);}
  }
  for(const i of j.images||[])use(i.bufferView);
  for(const mesh of j.meshes||[])for(const p of mesh.primitives){
    other.add(p.indices);
    for(const i of Object.values(p.attributes))other.add(i);
    for(const target of p.targets||[])for(const i of Object.values(target))other.add(i);
  }
  for(const s of j.skins||[])other.add(s.inverseBindMatrices);
  for(const a of j.animations||[])for(const s of a.samplers){inputs.add(s.input);other.add(s.output);}
  const sorted=[...ranges].sort((a,b)=>a.start-b.start||a.end-b.end||a.i-b.i),exclusive=new Set();
  let end=-1;
  for(let n=0;n<sorted.length;n++){
    const r=sorted[n];
    if(end<=r.start&&(n+1===sorted.length||sorted[n+1].start>=r.end))exclusive.add(r.i);
    end=Math.max(end,r.end);
  }
  const eligible=new Set();let keys=0;
  for(const id of [...inputs].sort((a,b)=>a-b)){
    const a=j.accessors[id],v=j.bufferViews[a?.bufferView],r=ranges[a?.bufferView];
    if(other.has(id)||!a||!v||!r||a.type!=='SCALAR'||a.componentType!==5126||
      a.normalized||a.sparse||(a.byteOffset??0)!==0||r.start%4!==0||
      !Number.isSafeInteger(a.count)||a.count<1||a.count>100000||
      r.end-r.start!==a.count*4||viewUses.get(a.bufferView)!==1||!exclusive.has(a.bufferView)||
      !Object.keys(v).every(k=>['buffer','byteOffset','byteLength'].includes(k)))continue;
    if(eligible.size>=512||keys+a.count>500000)continue;
    let valid=true,previous=-Infinity;
    for(let i=0;i<a.count;i++){
      const t=bin.readFloatLE(r.start+i*4);
      if(!Number.isFinite(t)||t<0||t<=previous){valid=false;break;}previous=t;
    }
    if(!valid)continue;
    keys+=a.count;eligible.add(a.bufferView);
  }
  return eligible;
}
function verifyTimelineEquivalence(before,after,pairs){
  const a=decode(before),b=decode(after),allowed=timelineCandidates(a),duplicates=new Map();
  requireThat(Array.isArray(pairs)&&pairs.length<=511,'Invalid timeline proof');
  let saved=0;
  for(const pair of pairs){
    requireThat(Array.isArray(pair)&&pair.length===2,'Invalid timeline pair');
    const [i,target]=pair;
    requireThat(Number.isSafeInteger(i)&&Number.isSafeInteger(target)&&target<i&&
      allowed.has(i)&&allowed.has(target)&&!duplicates.has(i)&&!duplicates.has(target),'Ineligible timeline view conversion');
    requireThat(viewBytes(a,i).equals(viewBytes(a,target)),'Timeline timestamps differ');
    duplicates.set(i,target);saved+=viewBytes(a,i).length;
  }
  for(const target of duplicates.values())requireThat(!duplicates.has(target),'Chained timeline conversion');
  const expected=structuredClone(a.json),map=remapImageViews(expected,duplicates);
  assert.deepStrictEqual(normalized(expected),normalized(b.json),'Unexpected timeline metadata change');
  // Independently verify all original views, including every timestamp and
  // output sample, against their new positions. No output accessor changes.
  for(const r of a.ranges){
    const target=map.get(r.i),s=b.ranges[target];
    requireThat(r.start%4===s.start%4&&viewBytes(a,r.i).equals(viewBytes(b,target)),'Timeline or unrelated view bytes changed');
  }
  return {removedTimelineViews:pairs.length,animationBytesSaved:saved};
}
function deduplicateTimelines(bytes){
  const source=decode(bytes),baseline=repack(bytes),seen=new Map(),duplicates=new Map();
  const fallback={bytes:baseline,timelinePairs:[],animationBytesSaved:0};
  for(const i of [...timelineCandidates(source)].sort((a,b)=>a-b)){
    const data=viewBytes(source,i),key=data.length+':'+sha(data);
    if(seen.has(key)){
      const target=seen.get(key);
      requireThat(data.equals(viewBytes(source,target)),'Timeline digest collision');
      duplicates.set(i,target);
    }else seen.set(key,i);
  }
  if(!duplicates.size)return fallback;
  const json=structuredClone(source.json);
  remapImageViews(json,duplicates);
  const candidate=repack(encode(json,source.bin));
  if(candidate.length>=baseline.length)return fallback;
  const timelinePairs=[...duplicates],proof=verifyTimelineEquivalence(bytes,candidate,timelinePairs);
  return {bytes:candidate,timelinePairs,animationBytesSaved:proof.animationBytesSaved};
}

function embeddedImageBytes(bytes){
  const source=decode(bytes),views=new Set((source.json.images||[]).map(i=>i.bufferView));
  const ranges=[...views].map(i=>source.ranges[i]).sort((a,b)=>a.start-b.start||a.end-b.end);
  let end=0,total=0;
  for(const r of ranges){total+=Math.max(0,r.end-Math.max(r.start,end));end=Math.max(end,r.end);}
  return total;
}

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
// Initial draw-call profile: one mesh, identical opaque material and exact
// shared vertex accessor identities, contiguous ordered index slices in one
// exclusive index view. No geometry copies, vertex remapping or index widening.
function primitiveLayout({json:j,ranges}){
  if(j.meshes?.length!==1)return null;
  const ps=j.meshes[0].primitives;
  if(ps.length<2||ps.length>32||j.accessors.length>100000||j.meshes[0].weights!==undefined)return null;
  const p=ps[0],material=j.materials?.[p.material];
  if(!material||(material.alphaMode??'OPAQUE')!=='OPAQUE')return null;
  const attrs=Object.entries(p.attributes).sort(([a],[b])=>a.localeCompare(b));
  const attrIds=new Set(attrs.map(([,i])=>i));
  if(!Object.hasOwn(p.attributes,'POSITION')||attrs.length>16||
    !attrs.every(([k])=>/^(POSITION|NORMAL|TANGENT|TEXCOORD_[0-9]+|COLOR_[0-9]+|JOINTS_[0-9]+|WEIGHTS_[0-9]+)$/.test(k)))return null;
  const ids=new Set();let view,width,total=0;
  for(const q of ps){
    if((q.mode??4)!==4||q.material!==p.material||q.indices===undefined||
      !Object.keys(q).every(k=>['attributes','indices','material','mode'].includes(k))||
      JSON.stringify(Object.entries(q.attributes).sort(([a],[b])=>a.localeCompare(b)))!==JSON.stringify(attrs)||
      ids.has(q.indices)||attrIds.has(q.indices))return null;
    const x=j.accessors[q.indices],v=j.bufferViews[x?.bufferView],r=ranges[x?.bufferView];
    if(!x||!v||!r||x.type!=='SCALAR'||![5121,5123,5125].includes(x.componentType)||
      x.normalized||x.sparse||!Number.isSafeInteger(x.count)||x.count<=0||x.count%3!==0||
      !Object.keys(x).every(k=>['bufferView','byteOffset','componentType','count','type'].includes(k))||
      v.target!==34963||v.byteStride!==undefined||
      !Object.keys(v).every(k=>['buffer','byteOffset','byteLength','target'].includes(k)))return null;
    if(view===undefined){view=x.bufferView;width={5121:1,5123:2,5125:4}[x.componentType];}
    if(x.bufferView!==view||width!==({5121:1,5123:2,5125:4}[x.componentType])||(x.byteOffset??0)!==total*width)return null;
    ids.add(q.indices);total+=x.count;if(total>240000)return null;
  }
  if(j.bufferViews[view].byteLength!==total*width)return null;
  const r=ranges[view];
  if(ranges.some(s=>s.i!==view&&s.start<r.end&&r.start<s.end))return null;
  // No hidden users of removed index accessors or the shared index view.
  for(const [i,x] of j.accessors.entries()){
    if((x.bufferView===view&&!ids.has(i))||x.sparse?.indices.bufferView===view||x.sparse?.values.bufferView===view)return null;
  }
  if((j.images||[]).some(i=>i.bufferView===view))return null;
  for(const s of j.skins||[])if(ids.has(s.inverseBindMatrices))return null;
  for(const a of j.animations||[])for(const s of a.samplers)
    if(ids.has(s.input)||ids.has(s.output))return null;
  return {ids:[...ids],view,width,total,primitiveCount:ps.length,
    vertexCount:j.accessors[p.attributes.POSITION].count};
}
function consolidatedJSON(j,layout){
  const out=structuredClone(j),first=layout.ids[0],removed=new Set(layout.ids.slice(1)),map=new Map();
  out.accessors[first].count=layout.total;
  out.accessors=out.accessors.filter((_,i)=>{if(removed.has(i))return false;map.set(i,map.size);return true;});
  const remap=i=>{requireThat(map.has(i),'Removed accessor still referenced');return map.get(i);};
  const p=out.meshes[0].primitives[0];
  p.indices=remap(p.indices);
  for(const key of Object.keys(p.attributes))p.attributes[key]=remap(p.attributes[key]);
  out.meshes[0].primitives=[p];
  for(const s of out.skins||[])if(s.inverseBindMatrices!==undefined)s.inverseBindMatrices=remap(s.inverseBindMatrices);
  for(const a of out.animations||[])for(const s of a.samplers){s.input=remap(s.input);s.output=remap(s.output);}
  return out;
}
function verifyPrimitiveEquivalence(before,after){
  const a=decode(before),b=decode(after),x=primitiveLayout(a);
  requireThat(x,'Ineligible primitive consolidation');
  assert.deepStrictEqual(normalized(consolidatedJSON(a.json,x)),normalized(b.json),'Unexpected primitive JSON change');
  // Independently traverse original draw order and compare every decoded
  // index to the merged draw. Attribute identities and all bytes are retained.
  const p=b.json.meshes[0].primitives[0],merged=b.json.accessors[p.indices];
  const r=b.ranges[merged.bufferView];let n=0;
  for(const q of a.json.meshes[0].primitives){
    const src=a.json.accessors[q.indices],start=a.ranges[src.bufferView].start+(src.byteOffset??0);
    for(let i=0;i<src.count;i++){
      requireThat(a.bin.readUIntLE(start+i*x.width,x.width)===b.bin.readUIntLE(r.start+n*x.width,x.width),
        'Primitive triangle corner changed');n++;
    }
  }
  requireThat(n===merged.count,'Primitive index count changed');
  for(const r of a.ranges){
    const s=b.ranges[r.i];
    requireThat(r.start%4===s.start%4&&viewBytes(a,r.i).equals(viewBytes(b,r.i)),'Primitive buffer view bytes changed');
  }
  return {removedPrimitives:x.primitiveCount-1,removedRepeatedVertexReferences:(x.primitiveCount-1)*x.vertexCount};
}
function consolidatePrimitives(bytes){
  const source=decode(bytes),baseline=repack(bytes),layout=primitiveLayout(source);
  if(!layout)return {bytes:baseline,removedPrimitives:0,removedRepeatedVertexReferences:0};
  const candidate=repack(encode(consolidatedJSON(source.json,layout),source.bin));
  if(candidate.length>=baseline.length)return {bytes:baseline,removedPrimitives:0,removedRepeatedVertexReferences:0};
  return {bytes:candidate,...verifyPrimitiveEquivalence(bytes,candidate)};
}

// Disjoint packed buffers: preserve EVERY vertex record (even unused ones),
// and rebase local indices in original draw/corner order. No welding.
function disjointLayout({json:j,ranges}){
  if(j.meshes?.length!==1||j.meshes[0].weights!==undefined)return null;
  const ps=j.meshes[0].primitives;
  if(ps.length<2||ps.length>32||j.accessors.length>100000)return null;
  const material=j.materials?.[ps[0].material];
  if(!material||(material.alphaMode??'OPAQUE')!=='OPAQUE')return null;
  const keys=Object.keys(ps[0].attributes).sort();
  if(!keys.includes('POSITION')||keys.length>16||
    !keys.every(k=>/^(POSITION|NORMAL|TANGENT|TEXCOORD_[0-9]+|COLOR_[0-9]+|JOINTS_[0-9]+|WEIGHTS_[0-9]+)$/.test(k)))return null;
  const accessors=new Set(),views=new Set(),rows=[],templates=new Map();
  let vertices=0,indices=0,indexWidth;
  function take(id,target){
    const x=j.accessors[id],v=j.bufferViews[x?.bufferView],r=ranges[x?.bufferView];
    if(!x||!v||!r||accessors.has(id)||views.has(x.bufferView)||x.sparse||(x.byteOffset??0)!==0||
      !Number.isSafeInteger(x.count)||x.count<=0||
      !Object.keys(x).every(k=>['bufferView','byteOffset','componentType','count','type','normalized','min','max'].includes(k))||
      v.target!==target||!Object.keys(v).every(k=>['buffer','byteOffset','byteLength','target'].includes(k)))return null;
    const size={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}[x.componentType],
      components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[x.type],width=size*components;
    if(!width||r.start%4!==0||r.end-r.start!==x.count*width)return null;
    accessors.add(id);views.add(x.bufferView);
    return {id,view:x.bufferView,width,count:x.count,components};
  }
  for(const p of ps){
    if((p.mode??4)!==4||p.material!==ps[0].material||
      !Object.keys(p).every(k=>['attributes','indices','material','mode'].includes(k))||
      JSON.stringify(Object.keys(p.attributes).sort())!==JSON.stringify(keys))return null;
    const attrs={};let count;
    for(const k of keys){
      const row=take(p.attributes[k],34962);if(!row||row.width%4!==0)return null;
      const x=j.accessors[row.id];
      if(count===undefined)count=row.count;
      if(row.count!==count)return null;
      // Preserve exact accessor interpretation. Bounds, when present, are
      // combined; all other layout/semantic fields must match.
      if((x.min===undefined)!==(x.max===undefined)||
        (x.min!==undefined&&(!Array.isArray(x.min)||!Array.isArray(x.max)||
          x.min.length!==row.components||x.max.length!==row.components||
          ![...x.min,...x.max].every(Number.isFinite))))return null;
      if(k==='POSITION'&&(x.type!=='VEC3'||x.componentType!==5126||!x.min))return null;
      const signature=JSON.stringify([x.componentType,x.type,x.normalized??false,x.min!==undefined]);
      if(templates.has(k)&&templates.get(k)!==signature)return null;
      templates.set(k,signature);attrs[k]=row;
    }
    const idx=take(p.indices,34963);if(!idx)return null;
    const x=j.accessors[idx.id];
    if(x.type!=='SCALAR'||![5123,5125].includes(x.componentType)||x.normalized||x.min!==undefined||x.max!==undefined||idx.count%3!==0)return null;
    indexWidth??=idx.width;
    if(idx.width!==indexWidth)return null;
    rows.push({attrs,idx,base:vertices,count});vertices+=count;indices+=idx.count;
    if(vertices>100000||indices>240000||(indexWidth===2&&vertices>65535))return null;
  }
  // Reject any additional accessor, image, sparse backing data or animation
  // reference to geometry being removed. Retain all other references.
  for(const [i,x] of j.accessors.entries()){
    if((views.has(x.bufferView)&&!accessors.has(i))||views.has(x.sparse?.indices.bufferView)||views.has(x.sparse?.values.bufferView))return null;
  }
  if((j.images||[]).some(i=>views.has(i.bufferView)))return null;
  if((j.skins||[]).some(s=>accessors.has(s.inverseBindMatrices)))return null;
  for(const a of j.animations||[])for(const s of a.samplers)
    if(accessors.has(s.input)||accessors.has(s.output))return null;
  const sorted=[...ranges].sort((a,b)=>a.start-b.start||a.end-b.end||a.i-b.i);let end=-1,activeGeometryEnd=-1;
  for(const r of sorted){
    if((views.has(r.i)&&end>r.start)||activeGeometryEnd>r.start)return null;
    end=Math.max(end,r.end);if(views.has(r.i))activeGeometryEnd=Math.max(activeGeometryEnd,r.end);
  }
  return {keys,rows,accessors,views,vertices,indices,indexWidth};
}
function disjointMetadata(j,l){
  const out=structuredClone(j),viewMap=new Map(),accessorMap=new Map();
  out.bufferViews=out.bufferViews.filter((_,i)=>{if(l.views.has(i))return false;viewMap.set(i,viewMap.size);return true;});
  out.accessors=out.accessors.filter((_,i)=>{if(l.accessors.has(i))return false;accessorMap.set(i,accessorMap.size);return true;});
  const remap=(m,i)=>{requireThat(m.has(i),'Removed reference still in use');return m.get(i);};
  for(const x of out.accessors){
    if(x.bufferView!==undefined)x.bufferView=remap(viewMap,x.bufferView);
    if(x.sparse){x.sparse.indices.bufferView=remap(viewMap,x.sparse.indices.bufferView);x.sparse.values.bufferView=remap(viewMap,x.sparse.values.bufferView);}
  }
  for(const i of out.images||[])if(i.bufferView!==undefined)i.bufferView=remap(viewMap,i.bufferView);
  for(const s of out.skins||[])if(s.inverseBindMatrices!==undefined)s.inverseBindMatrices=remap(accessorMap,s.inverseBindMatrices);
  for(const a of out.animations||[])for(const s of a.samplers){s.input=remap(accessorMap,s.input);s.output=remap(accessorMap,s.output);}
  const p={...out.meshes[0].primitives[0],attributes:{}};
  function add(row,count,target,key){
    const x={...j.accessors[row.id],count,bufferView:out.bufferViews.length};
    if(x.min!==undefined){
      x.min=x.min.map((_,k)=>Math.min(...l.rows.map(r=>j.accessors[r.attrs[key].id].min[k])));
      x.max=x.max.map((_,k)=>Math.max(...l.rows.map(r=>j.accessors[r.attrs[key].id].max[k])));
    }
    out.bufferViews.push({buffer:0,byteOffset:0,byteLength:count*row.width,target});
    const id=out.accessors.length;out.accessors.push(x);return id;
  }
  for(const k of l.keys)p.attributes[k]=add(l.rows[0].attrs[k],l.vertices,34962,k);
  p.indices=add(l.rows[0].idx,l.indices,34963);
  out.meshes[0].primitives=[p];return {json:out,viewMap};
}
function verifyDisjointEquivalence(before,after){
  const a=decode(before),b=decode(after),l=disjointLayout(a);
  requireThat(l,'Ineligible disjoint primitive consolidation');
  const expected=disjointMetadata(a.json,l);
  assert.deepStrictEqual(normalized(expected.json),normalized(b.json),'Unexpected disjoint primitive metadata');
  for(const [old,id] of expected.viewMap){
    requireThat(a.ranges[old].start%4===b.ranges[id].start%4&&viewBytes(a,old).equals(viewBytes(b,id)),'Unrelated view changed');
  }
  const p=b.json.meshes[0].primitives[0],idx=b.json.accessors[p.indices],dst=b.ranges[idx.bufferView].start;
  let corner=0;
  for(const row of l.rows){
    for(const k of l.keys){
      const attr=row.attrs[k],out=b.json.accessors[p.attributes[k]],r=b.ranges[out.bufferView];
      const start=r.start+row.base*attr.width;
      requireThat(viewBytes(a,attr.view).equals(b.bin.subarray(start,start+attr.count*attr.width)),'Disjoint vertex record changed');
    }
    const src=a.ranges[row.idx.view].start;
    for(let i=0;i<row.idx.count;i++){
      const local=a.bin.readUIntLE(src+i*l.indexWidth,l.indexWidth);
      requireThat(local<row.count&&b.bin.readUIntLE(dst+corner*l.indexWidth,l.indexWidth)===local+row.base,'Disjoint triangle corner changed');
      corner++;
    }
  }
  requireThat(corner===l.indices,'Disjoint corner count mismatch');
  return {removedPrimitives:l.rows.length-1,removedRepeatedVertexReferences:0};
}
function consolidateDisjointPrimitives(bytes){
  const source=decode(bytes),baseline=repack(bytes),l=disjointLayout(source);
  const fallback={bytes:baseline,removedPrimitives:0,removedRepeatedVertexReferences:0};
  if(!l)return fallback;
  const {json,viewMap}=disjointMetadata(source.json,l),chunks=[source.bin.subarray(0,source.json.buffers[0].byteLength)];
  let offset=chunks[0].length;
  // Existing non-geometry views keep their original ranges; repack removes
  // old geometry. Bound transient allocation before constructing the output.
  const geometry=geometryPayload(source).combined;
  if(bytes.length+geometry+4096>LIMIT)return fallback;
  function append(id,data){
    const pad=(4-offset%4)%4;chunks.push(Buffer.alloc(pad));offset+=pad;
    json.bufferViews[id].byteOffset=offset;chunks.push(data);offset+=data.length;
  }
  const p=json.meshes[0].primitives[0];
  for(const k of l.keys)append(json.accessors[p.attributes[k]].bufferView,Buffer.concat(l.rows.map(r=>viewBytes(source,r.attrs[k].view))));
  const indices=Buffer.alloc(l.indices*l.indexWidth);let n=0;
  for(const row of l.rows){
    const start=source.ranges[row.idx.view].start;
    for(let i=0;i<row.idx.count;i++){
      const local=source.bin.readUIntLE(start+i*l.indexWidth,l.indexWidth);
      requireThat(local<row.count,'Disjoint local index out of bounds');
      indices.writeUIntLE(local+row.base,n*l.indexWidth,l.indexWidth);n++;
    }
  }
  append(json.accessors[p.indices].bufferView,indices);json.buffers[0].byteLength=offset;
  const candidate=repack(encode(json,Buffer.concat(chunks,offset)));
  if(candidate.length>=baseline.length)return fallback;
  return {bytes:candidate,...verifyDisjointEquivalence(bytes,candidate)};
}

// Every stage runs its original independent proof and canonical validation.
// Stage receipts are compact and stage-local; they are NOT new candidates.
// The outer identity binds the original committed runtime directly to final bytes.
function combinedReceipt(r){
  return {profile:r.identity.algorithm,inputSHA256:r.identity.sourceRuntimeSHA256,
    outputSHA256:r.identity.derivedRuntimeSHA256,inputBytes:r.before.glbBytes,outputBytes:r.after.glbBytes,
    bytesSaved:r.bytesSaved,indexAccessorBytesSaved:r.indexAccessorBytesSaved,
    removedDuplicateVertices:r.removedDuplicateVertices,vertexPayloadBytesSaved:r.vertexPayloadBytesSaved,
    removedStepKeys:r.removedStepKeys,removedLinearKeys:r.removedLinearKeys,removedQuaternionKeys:r.removedQuaternionKeys,
    animationPayloadBytesSaved:r.animationPayloadBytesSaved,embeddedImageBytesSaved:r.embeddedImageBytesSaved,
    convertedIndexAccessorCount:r.convertedIndexAccessors.length,duplicateImageViewCount:r.duplicateImageViews.length};
}
async function optimizeCombined(bytes,spec,descriptor){
  const t=performance.now(),sourceDigest=sha(bytes);
  requireThat(sourceDigest===descriptor.runtime.sha256,'Source runtime digest mismatch');
  let current=bytes,before=null,after=null,previousDigest=sourceDigest;
  const stages=[];
  for(const profile of COMBINED_STAGES){
    const stage=await optimize(current,spec,{...descriptor,runtime:{...descriptor.runtime,sha256:previousDigest}},profile);
    const r=stage.report,receipt=combinedReceipt(r);
    requireThat(receipt.inputSHA256===previousDigest&&receipt.outputSHA256===sha(stage.bytes)&&
      receipt.inputBytes===current.length&&receipt.outputBytes===stage.bytes.length&&
      receipt.bytesSaved===current.length-stage.bytes.length&&receipt.bytesSaved>=0,'Invalid combined stage chain');
    if(after!==null)assert.deepStrictEqual(r.before,after,'Combined stage metrics discontinuity');
    before??=r.before;after=r.after;stages.push(receipt);
    current=stage.bytes;previousDigest=receipt.outputSHA256;
  }
  const sum=k=>stages.reduce((n,s)=>n+s[k],0);
  const bytesSaved=bytes.length-current.length,indexSaved=sum('indexAccessorBytesSaved'),
    vertexSaved=sum('vertexPayloadBytesSaved'),animationSaved=sum('animationPayloadBytesSaved'),
    imageSaved=sum('embeddedImageBytesSaved');
  requireThat(sum('bytesSaved')===bytesSaved&&before.glbBytes-after.glbBytes===bytesSaved&&
    before.indexAccessorBytes-after.indexAccessorBytes===indexSaved&&
    before.animationReferencedViewBytes-after.animationReferencedViewBytes===animationSaved&&
    embeddedImageBytes(bytes)-embeddedImageBytes(current)===imageSaved,'Combined payload accounting mismatch');
  const av=before.geometryReferencedViewBytes,bv=after.geometryReferencedViewBytes;
  assert.deepStrictEqual(bv,{...av,vertex:av.vertex-vertexSaved,index:av.index-indexSaved,
    combined:av.combined-vertexSaved-indexSaved},'Combined geometry accounting mismatch');
  const identity={algorithm:COMBINED_PROFILE,assetId:descriptor.id,sourceRevision:descriptor.revision,
    sourceMasterSHA256:descriptor.source.sha256,sourceRuntimeSHA256:sourceDigest,derivedRuntimeSHA256:previousDigest};
  return {bytes:current,report:{version:1,identity,derivativeId:sha(JSON.stringify(identity)),
    status:bytesSaved>0?'reduced':'no-benefit',before,after,bytesSaved,stages,
    indexAccessorBytesSaved:indexSaved,removedDuplicateVertices:sum('removedDuplicateVertices'),
    vertexPayloadBytesSaved:vertexSaved,removedStepKeys:sum('removedStepKeys'),removedLinearKeys:sum('removedLinearKeys'),
    removedQuaternionKeys:sum('removedQuaternionKeys'),animationPayloadBytesSaved:animationSaved,
    embeddedImageBytesBefore:embeddedImageBytes(bytes),embeddedImageBytesAfter:embeddedImageBytes(current),
    embeddedImageBytesSaved:imageSaved,convertedIndexAccessorCount:sum('convertedIndexAccessorCount'),
    duplicateImageViewCount:sum('duplicateImageViewCount'),
    equivalence:'ordered composition of independently checked exact stage transformations',
    geometryAndAnimation:'exact corner attributes and mathematical supported animation functions; vertex identity/connectivity and engine rounding may differ',
    visualRegression:'not-rendered',engineCompatibility:'not-verified',previewPackageBytes:'not-measured',releaseReady:false,
    geometryMemoryInterpretation:'unique referenced source byte ranges; actual GPU allocation not measured',
    elapsedMilliseconds:performance.now()-t,processPeakRSSKiB:process.resourceUsage().maxRSS}};
}
// Reconstruct from the original immutable bytes, not a supplied intermediate.
// Timing and process metrics are intentionally not part of deterministic proof.
async function verifyCombinedEquivalence(before,after,spec,descriptor,report){
  const rebuilt=await optimizeCombined(before,spec,descriptor);
  requireThat(Buffer.isBuffer(after)&&rebuilt.bytes.equals(after),'Combined derivative bytes mismatch');
  const stable=r=>{const {elapsedMilliseconds,processPeakRSSKiB,...rest}=r;return rest;};
  assert.deepStrictEqual(stable(report),stable(rebuilt.report),'Combined proof or provenance mismatch');
  return true;
}
async function optimize(bytes,spec,descriptor,profile=GAP_PROFILE){
  const t=performance.now();
  requireThat(PROFILES.includes(profile),'Unsupported optimization profile');
  if(profile===COMBINED_PROFILE)return optimizeCombined(bytes,spec,descriptor);
  requireThat(sha(bytes)===descriptor.runtime.sha256,'Source runtime digest mismatch');
  const before=await inspectModel(bytes,spec,descriptor);
  const result=profile===INDEX_PROFILE?narrowIndices(bytes):
    profile===IMAGE_PROFILE?deduplicateImages(bytes):
    profile===VERTEX_PROFILE?deduplicateVertices(bytes):
    profile===STEP_PROFILE?reduceStepKeys(bytes):
    profile===LINEAR_PROFILE?reduceLinearKeys(bytes):
    profile===QUAT_PROFILE?reduceQuaternionKeys(bytes):
    profile===PRIMITIVE_PROFILE?consolidatePrimitives(bytes):
    profile===DISJOINT_PROFILE?consolidateDisjointPrimitives(bytes):
    profile===TIMELINE_PROFILE?deduplicateTimelines(bytes):{bytes:repack(bytes)};
  result.converted??=[];result.imagePairs??=[];result.removedVertices??=0;result.vertexBytesSaved??=0;
  result.stepSamplers??=[];result.linearSamplers??=[];result.quaternionSamplers??=[];result.removedKeys??=0;result.animationBytesSaved??=0;
  result.removedPrimitives??=0;result.removedRepeatedVertexReferences??=0;result.timelinePairs??=[];
  const out=result.bytes;
  const after=await inspectModel(out,spec,descriptor);
  const a=counts(bytes,before),b=counts(out,after);
  assert.deepStrictEqual({...a,glbBytes:0,indexAccessorBytes:0,geometryReferencedViewBytes:null,vertices:0,drawCalls:0,animationReferencedViewBytes:0},
    {...b,glbBytes:0,indexAccessorBytes:0,geometryReferencedViewBytes:null,vertices:0,drawCalls:0,animationReferencedViewBytes:0},'Structural metrics changed');
  requireThat(a.animationReferencedViewBytes-b.animationReferencedViewBytes===result.animationBytesSaved,'Unexpected animation payload change');
  const decodedSource=decode(bytes);
  const sceneStack=[...decodedSource.json.scenes[decodedSource.json.scene].nodes];let instances=0;
  while(sceneStack.length){const node=decodedSource.json.nodes[sceneStack.pop()];
    if(node.mesh!==undefined)instances++;sceneStack.push(...(node.children||[]));}
  requireThat(a.vertices-b.vertices===(result.removedVertices+result.removedRepeatedVertexReferences)*instances,'Unexpected vertex count change');
  requireThat(a.drawCalls-b.drawCalls===result.removedPrimitives*instances,'Unexpected draw call change');
  assert.deepStrictEqual(before.dimensions,after.dimensions,'World dimensions changed');
  const saved=a.indexAccessorBytes-b.indexAccessorBytes;
  requireThat(saved>=0,'Index payload grew');
  const av=a.geometryReferencedViewBytes,bv=b.geometryReferencedViewBytes;
  assert.deepStrictEqual(bv,{...av,vertex:av.vertex-result.vertexBytesSaved,index:av.index-saved,combined:av.combined-saved-result.vertexBytesSaved},
    'Unexpected geometry buffer-view payload change');
  const imageBefore=embeddedImageBytes(bytes),imageAfter=embeddedImageBytes(out);
  const decodeForImageProof=decode(bytes);
  const imageSaved=result.imagePairs.reduce((n,[i])=>n+viewBytes(decodeForImageProof,i).length,0);
  requireThat(imageBefore-imageAfter===imageSaved,'Unexpected embedded image payload change');
  const identity={algorithm:profile,assetId:descriptor.id,sourceRevision:descriptor.revision,
    sourceMasterSHA256:descriptor.source.sha256,sourceRuntimeSHA256:sha(bytes),derivedRuntimeSHA256:sha(out)};
  return {bytes:out,report:{version:1,identity,derivativeId:sha(JSON.stringify(identity)),
    status:out.length<bytes.length?'reduced':'no-benefit',before:a,after:b,bytesSaved:bytes.length-out.length,
    convertedIndexAccessors:result.converted,indexAccessorBytesSaved:a.indexAccessorBytes-b.indexAccessorBytes,
    removedDuplicateVertices:result.removedVertices,vertexPayloadBytesSaved:result.vertexBytesSaved,
    consolidatedPrimitives:result.removedPrimitives,drawCallsSaved:a.drawCalls-b.drawCalls,
    removedRepeatedVertexReferences:result.removedRepeatedVertexReferences,
    reducedStepSamplers:result.stepSamplers,removedStepKeys:profile===STEP_PROFILE?result.removedKeys:0,
    reducedLinearSamplers:result.linearSamplers,removedLinearKeys:profile===LINEAR_PROFILE?result.removedKeys:0,
    reducedQuaternionSamplers:result.quaternionSamplers,removedQuaternionKeys:profile===QUAT_PROFILE?result.removedKeys:0,animationPayloadBytesSaved:result.animationBytesSaved,
    duplicateAnimationTimelineViews:result.timelinePairs,removedTimelineViews:result.timelinePairs.length,
    timelinePayloadBytesSaved:profile===TIMELINE_PROFILE?result.animationBytesSaved:0,
    duplicateImageViews:result.imagePairs,embeddedImageBytesBefore:imageBefore,embeddedImageBytesAfter:imageAfter,
    embeddedImageBytesSaved:imageSaved,
    equivalence:result.timelinePairs.length?'exact timestamps and output samples; all accessor identities, clip/sampler/channel metadata and other view data preserved':profile===DISJOINT_PROFILE&&result.removedPrimitives?'all vertex records and ordered triangle corner attributes exact; local indices rebased; unrelated data unchanged':result.removedPrimitives?'identical ordered index stream, shared attributes, material and all buffer-view bytes':result.quaternionSamplers.length?'exact constant quaternion intervals and unchanged rotating segments, timestamps and endpoints':result.linearSamplers.length?'exact real-valued piecewise-linear translation/scale function; original breakpoints and endpoints preserved':result.removedKeys?'exact STEP held values over every interval and exact endpoints; other core data unchanged':result.removedVertices?'every original attribute tuple preserved; indexed triangle corner tuples in exact order; other core data unchanged':result.imagePairs.length?'exact embedded image bytes, texture/material identities and all other core view data preserved':result.converted.length?'decoded triangle indices exact; all other buffer-view bytes and non-layout core JSON identical':'all buffer-view bytes and non-layout core JSON identical',
    geometryAndAnimation:result.removedPrimitives?'exact ordered triangle data; primitive identity and draw boundaries changed; engine rendering not measured':result.quaternionSamplers.length?'mathematical constant orientation preserved; rotating intervals unchanged; engine rounding and rendered deviation not measured':result.linearSamplers.length?'exact mathematical LINEAR function; runtime floating-point rounding and rendered deviation not measured':result.removedKeys?'exact core STEP function preserved; key identities changed; no rendered deviation measurement':result.removedVertices?'exact corner attributes preserved; vertex identity/connectivity changed by welding; no rendered deviation measurement':'exact decoded core data preserved; no rendered deviation measurement',
    visualRegression:'not-rendered',engineCompatibility:'not-verified',previewPackageBytes:'not-measured',releaseReady:false,
    geometryMemoryInterpretation:'unique referenced source byte ranges; actual GPU allocation not measured',
    elapsedMilliseconds:performance.now()-t,processPeakRSSKiB:process.resourceUsage().maxRSS}};
}
function outputDirectory(source,out,repository=require('./factory_paths.cjs').ROOT){
  const destination=path.join(fs.realpathSync(path.dirname(path.resolve(out))),path.basename(path.resolve(out)));
  const within=(root)=>{const rel=path.relative(fs.realpathSync(root),destination);return rel===''||(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep));};
  requireThat(!within(source)&&!within(repository),'Output must be outside the repository and source candidate');
  return destination;
}
// A complete validated candidate, read only.
async function loadCandidate(dir){
  const descriptorPath=path.join(dir,'candidate.json');
  requireThat(fs.lstatSync(descriptorPath).isFile()&&fs.statSync(descriptorPath).size<=65536,'Invalid descriptor file');
  const m=JSON.parse(fs.readFileSync(descriptorPath,'utf8'));
  const spec=manifest.assets.find(a=>a.id===m.id&&a.kind==='model');
  requireThat(spec,'Unknown model');metadata(m,spec);
  await validateCandidate(dir,spec);
  const runtime=path.join(dir,m.runtime.path);
  requireThat(fs.lstatSync(runtime).isFile()&&fs.statSync(runtime).size<=LIMIT,'Invalid runtime file');
  return {bytes:fs.readFileSync(runtime),spec,descriptor:m};
}
async function main(){
  const [dir,out,flag,profile]=process.argv.slice(2);
  requireThat(dir&&out&&(process.argv.length===4||(process.argv.length===6&&flag==='--profile'&&PROFILES.includes(profile))),
    'Usage: node optimize_glb.cjs CANDIDATE_DIR NEW_OUTPUT_DIR [--profile core-glb-gap-repack-v1|core-glb-u16-indices-v1|core-glb-identical-image-views-v1|core-glb-exact-vertex-tuples-v1|core-glb-exact-step-keys-v1|core-glb-exact-linear-trs-keys-v1|core-glb-exact-quaternion-plateaus-v1|core-glb-combined-lossless-v1|core-glb-contiguous-shared-primitive-consolidation-v1|core-glb-disjoint-primitive-consolidation-v1|core-glb-identical-animation-timelines-v1]');
  const destination=outputDirectory(dir,out);
  const {bytes,spec,descriptor}=await loadCandidate(dir);
  const result=await optimize(bytes,spec,descriptor,profile);
  fs.mkdirSync(destination); // exclusive; do not overwrite any artifact
  fs.writeFileSync(path.join(destination,result.report.identity.derivedRuntimeSHA256+'.glb'),result.bytes,{flag:'wx'});
  fs.writeFileSync(path.join(destination,'optimization.json'),JSON.stringify(result.report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify(result.report,null,2));
}
module.exports={loadCandidate,repack,verifyEquivalent,optimize,encode,outputDirectory,narrowIndices,verifyIndexEquivalence,deduplicateImages,verifyImageEquivalence,embeddedImageBytes,deduplicateVertices,verifyVertexEquivalence,reduceStepKeys,verifyStepEquivalence,reduceLinearKeys,verifyLinearEquivalence,reduceQuaternionKeys,verifyQuaternionEquivalence,verifyCombinedEquivalence,consolidatePrimitives,verifyPrimitiveEquivalence,consolidateDisjointPrimitives,verifyDisjointEquivalence,deduplicateTimelines,verifyTimelineEquivalence,geometryPayload:(bytes)=>geometryPayload(decode(bytes))};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
