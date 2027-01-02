'use strict';
// Lossy, review-only levels of detail. Never replace or promote a master.
// Same method and file layout as the game (game/src/assets/simplify.ts and
// levels.ts): simpler index lists over the unchanged vertices, so no glTF
// extension, decoder or second copy of the textures is needed.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {performance}=require('node:perf_hooks');
const {parseGlb,inspectModel}=require('./validate.cjs');
const {encode,outputDirectory,loadCandidate}=require('./optimize_glb.cjs');
const ALGORITHM='arctic-shared-vertex-levels-v1';
// The simplifier as Three.js 0.188.0 ships it. Its digest is part of the identity of
// every set of levels, so other bytes, also of the same version, make other records.
const SIMPLIFIER=path.join(__dirname,'vendor/meshopt_simplifier.module.js');
const SIMPLIFIER_SHA256='614402ffac05c8a40711f0d9a5d9a904dadc3ee2e7ed56d4568751dbd7fc8c35';
// Attribute weights and smallest surface as in the game.
const WEIGHTS=[.5,.5,.5,.5,.5],SMALLEST=300;
// Quality limits, not performance targets: how far a level may stray from the
// source surface, as a share of that surface's bounding-box diagonal, and how
// far 95% of its shading normals may turn. A level over a limit is rejected.
const LEVELS=Object.freeze([
  Object.freeze({share:.5,maxRelativeDeviation:.01,maxNormalP95Degrees:20}),
  Object.freeze({share:.25,maxRelativeDeviation:.02,maxNormalP95Degrees:35}),
  Object.freeze({share:.1,maxRelativeDeviation:.04,maxNormalP95Degrees:50}),
]);
// Broken ice has a hard edge at more than a fifth of its corners: the shading
// normals there differ by more than 30 degrees. The simplifier must be allowed to
// work across such edges, or it tears the surface instead. Each face has its own
// place in the texture there, so a shifted texture counts heavily, or the picture
// of one face smears over the next. Each level keeps more triangles, and its
// shading may turn further, as it serves a greater distance. Those weights also make the simplifier's
// estimate 2.6 times or more too large, which `overstated` takes out again.
const HARD=Object.freeze({share:.2,cosine:Math.cos(Math.PI/6),normal:4,texture:20,keep:Object.freeze([.45,.3,.15]),normals:Object.freeze([40,55,70]),overstated:2.5});
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const requireThat=(ok,msg)=>{if(!ok)throw new Error(msg);};

async function loadSimplifier(){
  const digest=sha(fs.readFileSync(SIMPLIFIER));
  requireThat(digest===SIMPLIFIER_SHA256,'Mesh simplifier differs from the pinned bytes');
  const {MeshoptSimplifier}=await import(pathToFileURL(SIMPLIFIER).href);
  await MeshoptSimplifier.ready;
  return {simplifier:MeshoptSimplifier,digest};
}
function floats(j,bin,id,type,width){
  const a=j.accessors[id],v=j.bufferViews[a?.bufferView];
  if(!v||a.sparse||a.type!==type||a.componentType!==5126)return null;
  const start=(v.byteOffset??0)+(a.byteOffset??0),stride=v.byteStride??width*4,out=new Float32Array(a.count*width);
  for(let i=0;i<a.count;i++)for(let k=0;k<width;k++)out[i*width+k]=bin.readFloatLE(start+i*stride+k*4);
  return out;
}
function indexList(j,bin,id){
  const a=j.accessors[id],v=j.bufferViews[a.bufferView],size={5121:1,5123:2,5125:4}[a.componentType];
  const start=(v.byteOffset??0)+(a.byteOffset??0);
  return Uint32Array.from({length:a.count},(_,i)=>bin.readUIntLE(start+i*size,size));
}
// Each surface once, in the order in which the game meets it in the scene.
function surfaces(j,bin){
  const found=new Map();
  const visit=n=>{
    const node=j.nodes[n];
    if(node.mesh!==undefined)for(const [pi,p] of j.meshes[node.mesh].primitives.entries()){
      const key=JSON.stringify([p.indices,Object.entries(p.attributes).sort()]),at={mesh:node.mesh,primitive:pi};
      if(found.has(key)){
        const {uses}=found.get(key);
        if(!uses.some(u=>u.mesh===at.mesh&&u.primitive===at.primitive))uses.push(at);
        continue;
      }
      found.set(key,{uses:[at],morphs:!!p.targets?.length,vertices:j.accessors[p.attributes.POSITION].count,
        index:indexList(j,bin,p.indices),position:floats(j,bin,p.attributes.POSITION,'VEC3',3),
        normal:floats(j,bin,p.attributes.NORMAL,'VEC3',3),uv:floats(j,bin,p.attributes.TEXCOORD_0,'VEC2',2)});
    }
    for(const child of node.children||[])visit(child);
  };
  for(const n of j.scenes[j.scene].nodes)visit(n);
  return [...found.values()];
}

// Nearest point on a triangle (Ericson, Real-Time Collision Detection 5.1.5).
// Writes the corner weights and returns the squared distance.
function nearest(p,t,x,y,z,w){
  const a=t*9,ax=p[a],ay=p[a+1],az=p[a+2],ux=p[a+3]-ax,uy=p[a+4]-ay,uz=p[a+5]-az,vx=p[a+6]-ax,vy=p[a+7]-ay,vz=p[a+8]-az;
  const px=x-ax,py=y-ay,pz=z-az,d1=ux*px+uy*py+uz*pz,d2=vx*px+vy*py+vz*pz;
  const uu=ux*ux+uy*uy+uz*uz,uv=ux*vx+uy*vy+uz*vz,vv=vx*vx+vy*vy+vz*vz;
  const d3=d1-uu,d4=d2-uv,d5=d1-uv,d6=d2-vv,vc=d1*d4-d3*d2,vb=d5*d2-d1*d6,va=d3*d6-d5*d4;
  let b,c;
  if(d1<=0&&d2<=0){b=0;c=0;}
  else if(d3>=0&&d4<=d3){b=1;c=0;}
  else if(vc<=0&&d1>=0&&d3<=0){b=d1/(d1-d3);c=0;}
  else if(d6>=0&&d5<=d6){b=0;c=1;}
  else if(vb<=0&&d2>=0&&d6<=0){b=0;c=d2/(d2-d6);}
  else if(va<=0&&d4-d3>=0&&d5-d6>=0){c=(d4-d3)/((d4-d3)+(d5-d6));b=1-c;}
  else{const s=1/(va+vb+vc);b=vb*s;c=vc*s;}
  w[0]=1-b-c;w[1]=b;w[2]=c;
  const ex=px-b*ux-c*vx,ey=py-b*uy-c*vy,ez=pz-b*uz-c*vz;
  return ex*ex+ey*ey+ez*ez;
}
// Bounding-box tree over the triangles of an index list.
function tree(position,index){
  const count=index.length/3,p=new Float64Array(count*9),box=[],kids=[],order=Uint32Array.from({length:count},(_,i)=>i);
  for(let i=0;i<index.length;i++)for(let k=0;k<3;k++)p[i*3+k]=position[index[i]*3+k];
  const build=(from,to)=>{
    const id=kids.length,b=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
    for(let i=from;i<to;i++)for(let n=0;n<9;n++){
      const x=p[order[i]*9+n],k=n%3;if(x<b[k])b[k]=x;if(x>b[k+3])b[k+3]=x;
    }
    box.push(b);kids.push(null);
    if(to-from<=4){kids[id]=[from,to];return id;}
    let axis=0;for(const k of [1,2])if(b[k+3]-b[k]>b[axis+3]-b[axis])axis=k;
    const mid=t=>p[t*9+axis]+p[t*9+axis+3]+p[t*9+axis+6];
    order.subarray(from,to).sort((s,t)=>mid(s)-mid(t)||s-t);
    const half=(from+to)>>1;
    build(from,half);const right=build(half,to);kids[id]=right;
    return id;
  };
  build(0,count);
  const away=(b,x,y,z)=>{
    const dx=Math.max(b[0]-x,0,x-b[3]),dy=Math.max(b[1]-y,0,y-b[4]),dz=Math.max(b[2]-z,0,z-b[5]);
    return dx*dx+dy*dy+dz*dz;
  };
  // The side that a triangle faces, for telling apart two sheets back to back.
  const faces=(t,n)=>{
    const a=t*9,ux=p[a+3]-p[a],uy=p[a+4]-p[a+1],uz=p[a+5]-p[a+2],vx=p[a+6]-p[a],vy=p[a+7]-p[a+1],vz=p[a+8]-p[a+2];
    return (uy*vz-uz*vy)*n[0]+(uz*vx-ux*vz)*n[1]+(ux*vy-uy*vx)*n[2]>0;
  };
  const w=[0,0,0];
  // The nearest triangle, or the nearest one that faces `side` within `reach`.
  return (x,y,z,side=null,reach=Infinity)=>{
    const best={squared:reach*reach,triangle:-1,weights:[0,0,0]};
    const walk=(id,distance)=>{
      if(distance>best.squared)return;
      const kid=kids[id];
      if(typeof kid!=='number'){
        for(let i=kid[0];i<kid[1];i++){
          if(side&&!faces(order[i],side))continue;
          const d=nearest(p,order[i],x,y,z,w);
          if(d<best.squared||(best.triangle<0&&d===best.squared)){best.squared=d;best.triangle=order[i];best.weights=[...w];}
        }
        return;
      }
      const l=away(box[id+1],x,y,z),r=away(box[kid],x,y,z);
      if(l<=r){walk(id+1,l);walk(kid,r);}else{walk(kid,r);walk(id+1,l);}
    };
    walk(0,0);
    return best;
  };
}
function hardEdged({position,normal,vertices}){
  const first=new Map(),hard=new Set();
  for(let i=0;i<vertices;i++){
    const key=`${position[i*3]},${position[i*3+1]},${position[i*3+2]}`,at=first.get(key);
    if(at===undefined)first.set(key,i);
    else if(normal[i*3]*normal[at*3]+normal[i*3+1]*normal[at*3+1]+normal[i*3+2]*normal[at*3+2]<HARD.cosine)hard.add(key);
  }
  return hard.size>first.size*HARD.share;
}
function extent(position,index){
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const i of index)for(let k=0;k<3;k++){const x=position[i*3+k];lo[k]=Math.min(lo[k],x);hi[k]=Math.max(hi[k],x);}
  return Math.sqrt(hi.reduce((n,x,k)=>n+(x-lo[k])**2,0));
}
// Sampled two-way surface deviation, measured without using the simplifier's
// own estimate. Samples: a barycentric grid on every triangle of both sides,
// corners included. A sampled maximum can miss a narrower peak between samples.
function measure(surface,simpler,hard=false){
  const {position,normal,index}=surface;
  const toLevel=tree(position,simpler),toSource=tree(position,index);
  const farthest=(from,find,steps)=>{
    const seen=new Set();let worst=0;
    for(let t=0;t<from.length;t+=3)for(let i=0;i<=steps;i++)for(let k=0;k<=steps-i;k++){
      const w=[(steps-i-k)/steps,i/steps,k/steps],corner=w.indexOf(1);
      if(corner>=0){if(seen.has(from[t+corner]))continue;seen.add(from[t+corner]);}
      const at=[0,1,2].map(c=>w[0]*position[from[t]*3+c]+w[1]*position[from[t+1]*3+c]+w[2]*position[from[t+2]*3+c]);
      worst=Math.max(worst,find(...at).squared);
    }
    return Math.sqrt(worst);
  };
  const maxDeviation=Math.max(farthest(index,toLevel,2),farthest(simpler,toSource,4));
  // Compare each vertex normal with the level nearby on the same side. A fin
  // has two sheets back to back, and the nearest one can be the wrong one.
  // At a hard edge one corner has several normals, so that even the unchanged
  // surface seems turned by 70 degrees. There, compare the middle of each triangle.
  const places=hard?Array.from({length:index.length/3},(_,t)=>index.subarray(t*3,t*3+3)):[...new Set(index)].map(vertex=>[vertex]);
  const angles=places.map(corners=>{
    const mean=list=>[0,1,2].map(c=>corners.reduce((n,v)=>n+list[v*3+c],0)/corners.length),own=mean(normal),at=mean(position);
    let hit=toLevel(...at,own,maxDeviation);if(hit.triangle<0)hit=toLevel(...at);
    const n=[0,1,2].map(c=>hit.weights.reduce((s,w,k)=>s+w*normal[simpler[hit.triangle*3+k]*3+c],0));
    const size=Math.sqrt(n.reduce((s,x)=>s+x*x,0)*own.reduce((s,x)=>s+x*x,0));
    // Opposite normals can cancel out; that is the worst case, not a skipped one.
    return size>0?Math.acos(Math.min(1,Math.max(-1,n.reduce((s,x,c)=>s+x*own[c],0)/size)))*180/Math.PI:180;
  });
  angles.sort((a,b)=>a-b);
  return {maxDeviation,relativeDeviation:maxDeviation/extent(position,index),
    normalP95Degrees:angles[Math.ceil(angles.length*.95)-1],normalMaxDegrees:angles.at(-1)};
}
const exceeds=(delta,limit)=>[
  ...(delta.relativeDeviation<=limit.maxRelativeDeviation?[]:['surface deviation']),
  ...(delta.normalP95Degrees<=limit.maxNormalP95Degrees?[]:['shading normals']),
];

function simplifySurface(surface,simplifier,limits){
  const {position,normal,uv,index,vertices}=surface,row={vertices,triangles:index.length/3,levels:[],rejected:[]};
  if(row.triangles<SMALLEST)return {...row,skipped:'too small'};
  if(surface.morphs)return {...row,skipped:'morph targets'};
  if(!position||!normal||!uv)return {...row,skipped:'unsupported vertex layout'};
  const attributes=new Float32Array(vertices*5);
  for(let i=0;i<vertices;i++){attributes.set(normal.subarray(i*3,i*3+3),i*5);attributes.set(uv.subarray(i*2,i*2+2),i*5+3);}
  const scale=simplifier.getScale(position,3),hard=hardEdged(surface);let previous=index.length;
  if(hard)row.hardEdges=true;
  const steps=hard?limits.map((limit,i)=>({...limit,share:HARD.keep[i],maxNormalP95Degrees:HARD.normals[i]})):limits;
  for(const limit of steps){
    const {share}=limit;
    const [indices,error]=simplifier.simplifyWithAttributes(index,position,3,attributes,5,hard?[HARD.normal,HARD.normal,HARD.normal,HARD.texture,HARD.texture]:WEIGHTS,null,
      Math.floor(index.length*share/3)*3,1,hard?['Permissive']:[]);
    const level={share,triangles:indices.length/3,estimatedError:error*scale/(hard?HARD.overstated:1)};
    if(!indices.length||indices.length>previous*.9){row.rejected.push({...level,reasons:['no useful reduction']});break;}
    const quality=measure(surface,indices,hard),reasons=exceeds(quality,limit);
    // Coarser levels come from the same surface, so stop at the first bad one.
    if(reasons.length){row.rejected.push({...level,quality,reasons});break;}
    row.levels.push({...level,quality,indices});previous=indices.length;
  }
  return row;
}
// The game's file layout. The error that chooses a level at run time is the
// larger of the simplifier's estimate and the deviation measured here.
function pack(rows){
  const all=[];let start=0;
  const parts=rows.map(r=>({vertices:r.vertices,levels:r.levels.map(l=>{
    const entry={start,count:l.indices.length,error:Math.max(l.estimatedError,l.quality.maxDeviation)};
    all.push(l.indices);start+=entry.count;return entry;
  }),fur:[]}));
  const text=JSON.stringify(parts),head=Buffer.from(text.padEnd(Math.ceil(text.length/4)*4)),size=Buffer.alloc(4),body=Buffer.alloc(start*4);
  size.writeUInt32LE(head.length);
  let at=0;for(const list of all)for(const i of list)at=body.writeUInt32LE(i,at);
  return Buffer.concat([size,head,body]);
}
function unpack(file){
  requireThat(Buffer.isBuffer(file)&&file.length>=8&&file.length%4===0,'Invalid levels file');
  const size=file.readUInt32LE(0);
  requireThat(size>0&&size%4===0&&size<=file.length-4,'Invalid levels file');
  const body=file.subarray(4+size);
  return JSON.parse(file.toString('utf8',4,4+size)).map(p=>({...p,levels:p.levels.map(l=>{
    requireThat(l.start>=0&&l.count>0&&(l.start+l.count)*4<=body.length,'Invalid levels file');
    return {...l,indices:Uint32Array.from({length:l.count},(_,i)=>body.readUInt32LE((l.start+i)*4))};
  })}));
}
// The model with every surface at one level, for the canonical inspection only.
function modelAt(bytes,parts,level){
  const {json,bin}=parseGlb(bytes),list=surfaces(json,bin),chunks=[bin];let offset=bin.length,indexBytes=0;
  requireThat(list.length===parts.length&&list.every((s,i)=>s.vertices===parts[i].vertices),'Levels belong to another model');
  for(const [i,part] of parts.entries()){
    const chosen=part.levels[Math.min(level,part.levels.length)-1],size=part.vertices>65535?4:2;
    if(!chosen){indexBytes+=list[i].index.length*size;continue;}
    requireThat(chosen.indices.every(v=>v<part.vertices),'Level index outside vertex range');
    const data=Buffer.alloc(Math.ceil(chosen.count*size/4)*4);
    chosen.indices.forEach((v,n)=>data.writeUIntLE(v,n*size,size));
    json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:chosen.count*size,target:34963});
    json.accessors.push({bufferView:json.bufferViews.length-1,componentType:size===4?5125:5123,count:chosen.count,type:'SCALAR'});
    for(const u of list[i].uses)json.meshes[u.mesh].primitives[u.primitive].indices=json.accessors.length-1;
    chunks.push(data);offset+=data.length;indexBytes+=chosen.count*size;
  }
  json.buffers[0].byteLength=offset;
  return {bytes:encode(json,Buffer.concat(chunks)),indexBytes};
}
// The levels of every surface, without the checks on the model as a whole.
async function cutLevels(bytes,limits=LEVELS){
  const {simplifier,digest}=await loadSimplifier(),{json,bin}=parseGlb(bytes);
  return {digest,json,rows:surfaces(json,bin).map(s=>simplifySurface(s,simplifier,limits))};
}
async function deriveLevels(bytes,spec,descriptor,limits=LEVELS){
  const started=performance.now(),sourceDigest=sha(bytes);
  requireThat(sourceDigest===descriptor.runtime.sha256,'Source runtime digest mismatch');
  const source=await inspectModel(bytes,spec,descriptor);
  const {digest,json,rows}=await cutLevels(bytes,limits);
  const file=pack(rows),parts=unpack(file),estimates=[];
  const vertexViews=new Set(json.meshes.flatMap(m=>m.primitives).flatMap(p=>Object.values(p.attributes)).map(a=>json.accessors[a].bufferView));
  const vertexBytes=[...vertexViews].reduce((n,v)=>n+json.bufferViews[v].byteLength,0);
  let previous=Infinity;
  for(let level=0;level<=Math.max(...rows.map(r=>r.levels.length));level++){
    const model=modelAt(bytes,parts,level),after=level?await inspectModel(model.bytes,spec,descriptor):source;
    requireThat(after.triangles<previous&&after.drawCalls===source.drawCalls&&after.textureBytes===source.textureBytes,'Level regression');
    assert.deepStrictEqual(after.clips,source.clips,'Animation changed');
    previous=after.triangles;
    estimates.push({level,triangles:after.triangles,drawCalls:after.drawCalls,indexBufferBytes:model.indexBytes,
      vertexBufferBytes:vertexBytes,textureMemoryBytes:after.textureBytes});
  }
  const identity={algorithm:ALGORITHM,assetId:descriptor.id,sourceRevision:descriptor.revision,sourceMasterSHA256:descriptor.source.sha256,
    sourceRuntimeSHA256:sourceDigest,simplifierSHA256:digest,limits,derivedLevelsSHA256:sha(file)};
  return {bytes:file,report:{version:1,identity,derivativeId:sha(JSON.stringify(identity)),
    status:estimates.length>1?'reduced':'no-benefit',levelsBytes:file.length,sourceRuntimeBytes:bytes.length,
    surfaces:rows.map(r=>({...r,levels:r.levels.map(({indices,...l})=>l)})),estimates,
    qualityInterpretation:'sampled maximum distance in mesh units, both ways, in the bind pose; posed skin, texture shift and rendered difference not measured',
    estimateInterpretation:'per copy of the model; draw calls and buffer sizes computed from the file, not measured on a GPU',
    visualRegression:'not-rendered',engineCompatibility:'not-verified',releaseReady:false,
    elapsedMilliseconds:performance.now()-started,processPeakRSSKiB:process.resourceUsage().maxRSS}};
}
// Rebuild from the original bytes; timing and memory use are not evidence.
async function verifyLevels(bytes,file,spec,descriptor,report,limits=LEVELS){
  const rebuilt=await deriveLevels(bytes,spec,descriptor,limits);
  requireThat(Buffer.isBuffer(file)&&rebuilt.bytes.equals(file),'Derived levels mismatch');
  const stable=({elapsedMilliseconds,processPeakRSSKiB,...rest})=>JSON.parse(JSON.stringify(rest));
  assert.deepStrictEqual(stable(report),stable(rebuilt.report),'Levels report mismatch');
  return true;
}
async function main(){
  const args=process.argv.slice(2),verify=args[0]==='verify'&&args.shift();
  requireThat(args.length===2,'Usage: node derive_lods.cjs [verify] CANDIDATE_DIR OUTPUT_DIR');
  const [dir,out]=args,destination=verify?path.resolve(out):outputDirectory(dir,out);
  const {bytes,spec,descriptor}=await loadCandidate(dir);
  if(verify){
    const report=JSON.parse(fs.readFileSync(path.join(destination,'levels.json'),'utf8')),digest=report.identity?.derivedLevelsSHA256;
    requireThat(/^[a-f0-9]{64}$/.test(digest),'Invalid derived digest');
    await verifyLevels(bytes,fs.readFileSync(path.join(destination,digest+'.levels')),spec,descriptor,report);
    console.log('Exact derived levels reproduced');
    return;
  }
  const result=await deriveLevels(bytes,spec,descriptor);
  fs.mkdirSync(destination); // exclusive; do not overwrite any artifact
  fs.writeFileSync(path.join(destination,result.report.identity.derivedLevelsSHA256+'.levels'),result.bytes,{flag:'wx'});
  fs.writeFileSync(path.join(destination,'levels.json'),JSON.stringify(result.report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify(result.report,null,2));
}
module.exports={ALGORITHM,LEVELS,cutLevels,deriveLevels,verifyLevels,measure,unpack,modelAt};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
