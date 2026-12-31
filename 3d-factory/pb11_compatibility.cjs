'use strict';
// A conservative comparison gate, not a replacement for canonical/source QA.
const fs=require('node:fs');
const crypto=require('node:crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const check=(v,m)=>{if(!v)throw new Error(m);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sorted=o=>Object.fromEntries(Object.entries(o).sort(([a],[b])=>a<b?-1:a>b?1:0));
const finite=v=>v.every(Number.isFinite);
function accessor(j,bin,i,type,allowed) {
  const a=j.accessors[i], v=j.bufferViews[a?.bufferView];
  const sizes={5121:1,5123:2,5125:4,5126:4}, dims={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
  check(a && v && !a.sparse && !a.normalized && a.type===type && allowed.includes(a.componentType),'Unsupported accessor '+i);
  const size=sizes[a.componentType], n=dims[type], width=size*n, stride=v.byteStride??width;
  const start=(v.byteOffset??0)+(a.byteOffset??0);
  check(v.buffer===0 && [start,stride,v.byteLength,a.count,v.byteOffset??0,a.byteOffset??0].every(Number.isSafeInteger) &&
    (v.byteOffset??0)>=0 && (a.byteOffset??0)>=0 && stride>=width && a.count>0 && a.count<=1000000 &&
    start+(a.count-1)*stride+width<=(v.byteOffset??0)+v.byteLength &&
    (v.byteOffset??0)+v.byteLength<=bin.length,'Accessor range invalid '+i);
  const read=a.componentType===5126?'readFloatLE':a.componentType===5125?'readUInt32LE':a.componentType===5123?'readUInt16LE':'readUInt8';
  const h=crypto.createHash('sha256');
  const rows=[];
  for(let k=0;k<a.count;k++){
    const offset=start+k*stride;
    h.update(bin.subarray(offset,offset+width));
    const row=Array.from({length:n},(_,q)=>bin[read](offset+q*size));
    check(finite(row),'Nonfinite accessor '+i);
    rows.push(row);
  }
  return {rows,digest:h.digest('hex'),count:a.count,componentType:a.componentType};
}
function signature(j,bin){
  const nodes=j.nodes, parents=new Map();
  for(const [i,n] of nodes.entries())for(const c of n.children||[]){
    check(nodes[c]&&!parents.has(c),'Invalid node hierarchy');
    parents.set(c,i);
  }
  check(j.skins?.length===1,'Expected single bear skin');
  const skin=j.skins[0], names=skin.joints.map(i=>nodes[i]?.name);
  check(names.length && names.every(n=>typeof n==='string'&&n.length) && new Set(names).size===names.length,'Missing or duplicate joint name');
  const binds=accessor(j,bin,skin.inverseBindMatrices,'MAT4',[5126]);
  check(binds.count===names.length,'Inverse bind count mismatch');
  function frame(n){
    const t=n.translation??[0,0,0], q=n.rotation??[0,0,0,1], s=n.scale??[1,1,1];
    check(!n.matrix&&t.length===3&&q.length===4&&s.length===3&&finite([...t,...q,...s]),'Invalid or matrix-based rest transform');
    return {translation:t,rotation:q,scale:s};
  }
  function ancestry(i){
    const chain=[], seen=new Set([i]);
    while(parents.has(i)){
      i=parents.get(i);check(!seen.has(i),'Node parent cycle');seen.add(i);
      const n=nodes[i];check(typeof n.name==='string'&&n.name.length,'Unnamed ancestor');
      chain.push({name:n.name,...frame(n)});
    }
    return chain;
  }
  const joints=Object.create(null);
  for(const [k,i] of skin.joints.entries()){
    const n=nodes[i], parent=parents.get(i);
    check(!n.matrix,'Matrix joint transform requires reviewed conversion');
    const t=n.translation??[0,0,0], q=n.rotation??[0,0,0,1], s=n.scale??[1,1,1];
    check(t.length===3&&q.length===4&&s.length===3&&finite([...t,...q,...s]),'Invalid rest transform');
    const parentName=parent===undefined?null:nodes[parent].name;
    check(parent===undefined||typeof parentName==='string'&&parentName.length,'Unnamed joint parent');
    joints[n.name]={parent:parentName,translation:t,rotation:q,scale:s,bind:binds.rows[k],ancestors:ancestry(i)};
  }
  const primitives=Object.create(null);
  for(const [nodeIndex,node] of nodes.entries()){
    if(node.mesh===undefined)continue;
    check(node.skin===0 && node.name,'Unbound or unnamed bear mesh');
    for(const p of j.meshes[node.mesh].primitives){
      const material=j.materials[p.material]?.name, key=node.name+'/'+material;
      check(material&&!Object.hasOwn(primitives,key),'Missing or ambiguous mesh/material interface');
      const a=p.attributes, position=accessor(j,bin,a.POSITION,'VEC3',[5126]);
      const indices=accessor(j,bin,p.indices,'SCALAR',[5121,5123,5125]);
      check(indices.count%3===0 && indices.rows.every(x=>x[0]<position.count),'Invalid primitive indices');
      const uv=accessor(j,bin,a.TEXCOORD_0,'VEC2',[5126]);
      const normal=accessor(j,bin,a.NORMAL,'VEC3',[5126]);
      const tangent=a.TANGENT===undefined?null:accessor(j,bin,a.TANGENT,'VEC4',[5126]);
      const ji=accessor(j,bin,a.JOINTS_0,'VEC4',[5121,5123]);
      const weights=accessor(j,bin,a.WEIGHTS_0,'VEC4',[5126]);
      check([uv,ji,weights,normal,...(tangent?[tangent]:[])].every(x=>x.count===position.count),'Vertex attribute count mismatch');
      for(const [k,w] of weights.rows.entries()){
        check(w.every(x=>x>=0&&x<=1)&&Math.abs(w.reduce((s,x)=>s+x,0)-1)<=1e-4,'Unnormalized skin weights: '+key);
        check(ji.rows[k].every(x=>x<names.length),'Joint index outside skin: '+key);
      }
      check(a.JOINTS_1===undefined&&a.WEIGHTS_1===undefined,'Additional skin influences need explicit compatibility review');
      const groom={};
      for(const name of ['TEXCOORD_1','TEXCOORD_2'])if(a[name]!==undefined){
        const g=accessor(j,bin,a[name],'VEC2',[5126]);
        check(g.count===position.count,'Groom attribute count mismatch: '+key);
        groom[name]=g.digest;
      }
      if(material==='bear-coat')check(Object.keys(groom).length===2,'Body groom ABI missing');
      primitives[key]={attributes:Object.keys(a).sort(),vertices:position.count,position:position.digest,indices:indices.digest,
        uv:uv.digest,normal:normal.digest,tangent:tangent?.digest??null,frame:frame(node),ancestors:ancestry(nodeIndex),groom,weights:weights.digest,jointIndices:ji.digest};
    }
  }
  check(Object.keys(primitives).length,'No bear primitives');
  const clips=Object.create(null);
  for(const a of j.animations||[]){
    check(a.name&&!Object.hasOwn(clips,a.name),'Missing or duplicate animation name');
    const channels=Object.create(null);
    for(const c of a.channels){
      const name=nodes[c.target.node]?.name, target=c.target.path, key=name+'/'+target;
      check(names.includes(name)&&['translation','rotation','scale'].includes(target)&&!Object.hasOwn(channels,key),'Invalid or duplicate animation channel');
      const s=a.samplers[c.sampler], interpolation=s.interpolation??'LINEAR';
      check(['LINEAR','STEP','CUBICSPLINE'].includes(interpolation),'Unknown interpolation');
      const input=accessor(j,bin,s.input,'SCALAR',[5126]);
      const output=accessor(j,bin,s.output,target==='rotation'?'VEC4':'VEC3',[5126]);
      check(input.rows[0][0]>=0&&input.rows.every((x,k)=>k===0||x[0]>input.rows[k-1][0])&&
        output.count===input.count*(interpolation==='CUBICSPLINE'?3:1),'Invalid animation samples');
      channels[key]={interpolation,start:input.rows[0][0],end:input.rows.at(-1)[0],time:input.digest,values:output.digest};
    }
    check(Object.keys(channels).length,'Empty animation');
    clips[a.name]=sorted(channels);
  }
  for(const name of ['idle','walk','run','crouch','launch','airborne','catch','land','swim','climb'])check(Object.hasOwn(clips,name),'Missing required clip '+name);
  return {jointOrder:names,joints:sorted(joints),primitives:sorted(primitives),clips:sorted(clips)};
}
function compare(base,next){
  const blockers=[],review=[];
  if(!same(Object.keys(base.joints),Object.keys(next.joints)))blockers.push('Joint names changed');
  if(!same(base.jointOrder,next.jointOrder))blockers.push('Joint index order changed; verify remapping');
  for(const name of Object.keys(base.joints))if(Object.hasOwn(next.joints,name)&&!same(base.joints[name],next.joints[name]))blockers.push('Rest/bind or parent changed: '+name);
  if(!same(Object.keys(base.primitives),Object.keys(next.primitives)))blockers.push('Mesh/material interface changed');
  for(const [key,p] of Object.entries(base.primitives)){
    const n=next.primitives[key];if(!n)continue;
    if(!same(p.attributes,n.attributes)||!same(Object.keys(p.groom),Object.keys(n.groom)))blockers.push('Vertex/groom ABI changed: '+key);
    if(!same([p.frame,p.ancestors],[n.frame,n.ancestors]))blockers.push('Mesh attachment transform changed: '+key);
    if(!same([p.vertices,p.position,p.indices,p.uv,p.normal,p.tangent],[n.vertices,n.position,n.indices,n.uv,n.normal,n.tangent]))review.push('Geometry/UV correspondence changed: '+key+'; verify seam, skin and groom remapping');
    if(!same(p.groom,n.groom))review.push('Groom data changed: '+key);
    if(!same([p.weights,p.jointIndices],[n.weights,n.jointIndices]))review.push('Skin binding changed: '+key);
  }
  if(!same(Object.keys(base.clips),Object.keys(next.clips)))blockers.push('Clip inventory changed');
  for(const [name,channels] of Object.entries(base.clips)){
    const n=next.clips[name];if(!n)continue;
    if(!same(Object.keys(channels),Object.keys(n)))blockers.push('Animation channel interface changed: '+name);
    else if(!same(channels,n))review.push('Animation samples/timing changed: '+name+'; verify motion and transitions');
  }
  return {status:blockers.length?'incompatible':review.length?'review-required':'unchanged-interfaces',blockers,review,
    editableInspection:false,structuralAcceptance:false,artisticAcceptance:false,runtimeAcceptance:false,publicationAuthorized:false};
}
function read(file,expected){
  check(/^[a-f0-9]{64}$/.test(expected),'Expected exact SHA-256');
  const stat=fs.lstatSync(file);
  check(stat.isFile()&&stat.size>0&&stat.size<=52428800,'Invalid GLB file size/type');
  const bytes=fs.readFileSync(file);
  check(hash(bytes)===expected,'GLB digest mismatch');
  const {json,bin}=require('./validate.cjs').parseGlb(bytes);
  return signature(json,bin);
}
if(require.main===module){
  try{
    const [base,baseHash,next,nextHash,...extra]=process.argv.slice(2);
    check(base&&baseHash&&next&&nextHash&&!extra.length,'Usage: node pb11_compatibility.cjs BASE.glb BASE_SHA256 NEXT.glb NEXT_SHA256');
    const result=compare(read(base,baseHash),read(next,nextHash));
    console.log(JSON.stringify({schemaVersion:1,baseSha256:baseHash,nextSha256:nextHash,...result},null,2));
    process.exitCode=result.status==='incompatible'?1:result.status==='review-required'?2:0;
  }catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={accessor,signature,compare};
