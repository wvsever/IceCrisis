'use strict';
// Indicators for the static exported surface, not an artistic acceptance gate.
const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0), sub=(a,b)=>a.map((x,i)=>x-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>Math.hypot(...a);
const need=(v,m)=>{if(!v)throw new Error(m);};
function accessor(j,bin,i,n){
  const a=j.accessors[i];
  if(a.sparse||a.bufferView===undefined)return null; // explicit unsupported measurement
  const v=j.bufferViews[a.bufferView],size={5121:1,5123:2,5125:4,5126:4}[a.componentType];
  if(!size||a.type!==({1:'SCALAR',2:'VEC2',3:'VEC3',4:'VEC4'}[n]))return null;
  const stride=v.byteStride??n*size,base=(v.byteOffset??0)+(a.byteOffset??0),end=base+(a.count-1)*stride+n*size;
  need(a.count>0&&a.count<=1000000&&v.buffer===0&&base>=(v.byteOffset??0)&&end<=(v.byteOffset??0)+v.byteLength&&end<=bin.length,'Surface diagnostic accessor range');
  return {count:a.count,get(k){
    need(Number.isInteger(k)&&k>=0&&k<a.count,'Surface diagnostic index range');
    return Array.from({length:n},(_,c)=>{
      const off=base+k*stride+c*size;
      const x=a.componentType===5126?bin.readFloatLE(off):bin.readUIntLE(off,size);
      return a.normalized&&a.componentType!==5126?x/(2**(8*size)-1):x;
    });
  }};
}
function quantile(values,p){
  if(!values.length)return null;
  return values[Math.max(0,Math.ceil(values.length*p)-1)];
}
function summarize(values){
  values.sort((a,b)=>a-b);
  return {count:values.length,min:values.length?values[0]:null,p50:quantile(values,.5),p95:quantile(values,.95),max:values.length?values.at(-1):null};
}
// Singular-value ratio of the UV -> world tangent mapping, computed with
// a stable determinant identity. 1 = locally isotropic; larger = anisotropic.
function uvTriangle(p,q,r,a,b,c){
  const e=sub(q,p),f=sub(r,p),u=sub(b,a),v=sub(c,a);
  const det=u[0]*v[1]-u[1]*v[0],uvScale=Math.max(norm(u),norm(v),norm(sub(c,b)));
  const area=norm(cross(e,f));
  if(!Number.isFinite(det)||!Number.isFinite(area)||!uvScale||Math.abs(det)<=1e-10*uvScale*uvScale)
    return {collapsed:true};
  const x=e.map((z,k)=>(z*v[1]-f[k]*u[1])/det),y=e.map((z,k)=>(f[k]*u[0]-z*v[0])/det);
  const scale=Math.max(norm(x),norm(y));
  if(!scale||!Number.isFinite(scale))return {unmeasured:true};
  const X=x.map(k=>k/scale),Y=y.map(k=>k/scale);
  const trace=dot(X,X)+dot(Y,Y),product=norm(cross(X,Y));
  if(!product)return {unmeasured:true};
  const high=(trace+Math.sqrt(Math.max(0,trace*trace-4*product*product)))/2;
  const anisotropy=high/product,density=Math.abs(det)/area;
  if(!Number.isFinite(anisotropy)||!Number.isFinite(density))return {unmeasured:true};
  return {anisotropy:Math.max(1,anisotropy),uvAreaPerSquareMetre:density,mirrored:det<0};
}
// Exact coincident geometry only, not a weld or rendered seam classifier.
// Group bounded edge incidences, not all vertex/edge pairs.
const MAX_SEAM_INCIDENCES=120000;
function seamDiagnostics(points,uv,indices,maxIncidences=MAX_SEAM_INCIDENCES){
  const started=performance.now();
  const report={status:'unmeasured',scope:'exact-default-scene-position-within-primitive',
    edgeIncidenceCount:indices?.count??null,reason:null};
  const finish=()=>({...report,elapsedMilliseconds:performance.now()-started,
    processPeakRssKiB:process.resourceUsage().maxRSS});
  if(!uv||!indices){report.reason='unsupported-accessor';return finish();}
  if(indices.count%3!==0||indices.count>Math.min(MAX_SEAM_INCIDENCES,maxIncidences)){
    report.reason='edge-incidence-budget';return finish();}
  const positionKeys=new Map(),edges=new Map();
  let zeroLengthIncidences=0;
  function key(i){
    if(!positionKeys.has(i)){
      need(Number.isInteger(i)&&i>=0&&i<points.length&&points[i].length===3
        &&points[i].every(Number.isFinite),'Invalid seam vertex');
      positionKeys.set(i,JSON.stringify(points[i]));
    }
    return positionKeys.get(i);
  }
  for(let offset=0;offset<indices.count;offset+=3){
    const triangle=offset/3;
    const ids=[0,1,2].map(k=>indices.get(offset+k)[0]);
    for(let k=0;k<3;k++){
      let i=ids[k],j=ids[(k+1)%3],a=key(i),b=key(j);
      if(a===b){zeroLengthIncidences++;continue;}
      if(a>b){[a,b]=[b,a];[i,j]=[j,i];}
      const edge=a+'|'+b,group=edges.get(edge);
      if(group){group.count++;
        if(group.count===2)group.second={triangle,vertices:[i,j]};
      }else edges.set(edge,{count:1,first:{triangle,vertices:[i,j]}});
    }
  }
  let boundaryEdges=0,ambiguousEdges=0,pairedEdges=0,splitIndexEdges=0,uvDiscontinuousEdges=0,
    maxEndpointUVGap=0, maxWorldEdgeLengthMetres=0;
  const witnesses=[];
  for(const g of edges.values()){
    if(g.count===1){boundaryEdges++;continue;}
    if(g.count!==2||g.first.triangle===g.second.triangle){ambiguousEdges++;continue;}
    pairedEdges++;
    const [a,b]=g.first.vertices,[c,d]=g.second.vertices;
    if(a===c&&b===d)continue;
    splitIndexEdges++;
    const gaps=[norm(sub(uv.get(a),uv.get(c))),norm(sub(uv.get(b),uv.get(d)))];
    need(gaps.every(Number.isFinite),'Invalid seam UV');
    const gap=Math.max(...gaps);
    if(gap===0)continue;
    uvDiscontinuousEdges++;
    const length=norm(sub(points[a],points[b]));
    maxEndpointUVGap=Math.max(maxEndpointUVGap,gap);
    maxWorldEdgeLengthMetres=Math.max(maxWorldEdgeLengthMetres,length);
    if(witnesses.length<12)witnesses.push({triangles:[g.first.triangle,g.second.triangle],
      vertices:[g.first.vertices,g.second.vertices],endpointUVGaps:gaps,sceneEdgeLengthMetres:length});
  }
  Object.assign(report,{status:'measured-scope-only',geometricEdgeCount:edges.size,
    zeroLengthIncidences,boundaryEdges,ambiguousEdges,pairedEdges,splitIndexEdges,
    uvDiscontinuousEdges,maxEndpointUVGap,maxSceneEdgeLengthMetres:maxWorldEdgeLengthMetres,witnesses});
  return finish();
}
// Authored accessor-space tangent agreement with local UV derivatives.
// Deliberately excludes ambiguous smooth multi-face reference directions.
function tangentReferenceDiagnostics(positions,uv,normals,tangents,indices,uvSet=0){
  const started=performance.now();
  const report={status:'unmeasured',uvSet,scope:'authored-accessor-local-space-consistent-triangle-derivative',
    reason:null};
  const finish=()=>({...report,elapsedMilliseconds:performance.now()-started,processPeakRssKiB:process.resourceUsage().maxRSS});
  if(!tangents){report.reason='tangent-not-authored-or-unsupported';return finish();}
  if(!positions||!uv||!normals||!indices){report.reason='unsupported-accessor';return finish();}
  if(indices.count%3||indices.count>240000||positions.count>120000||
     [uv,normals,tangents].some(x=>x.count!==positions.count)){report.reason='corner-or-vertex-budget';return finish();}
  const refs=new Map();
  let degenerateTriangles=0;
  const unit=x=>{const l=norm(x);return Number.isFinite(l)&&l>1e-12?x.map(v=>v/l):null;};
  const project=(x,n)=>unit(sub(x,n.map(v=>v*dot(x,n))));
  for(let i=0;i<indices.count;i+=3){
    const ids=[0,1,2].map(k=>indices.get(i+k)[0]);
    const [a,b,c]=ids.map(k=>positions.get(k)),[u,v,w]=ids.map(k=>uv.get(k));
    const e=sub(b,a),f=sub(c,a),du=sub(v,u),dv=sub(w,u);
    const det=du[0]*dv[1]-du[1]*dv[0],scale=Math.max(norm(du),norm(dv),norm(sub(w,v)));
    let t=null,bit=null;
    if(scale&&Math.abs(det)>1e-10*scale*scale&&norm(cross(e,f))>1e-12){
      t=unit(e.map((x,k)=>(x*dv[1]-f[k]*du[1])/det));
      bit=unit(e.map((x,k)=>(f[k]*du[0]-x*dv[0])/det));
    }
    if(!t||!bit)degenerateTriangles++;
    for(const id of ids){
      let row=refs.get(id);
      if(!row){row={count:0,invalid:false,ambiguous:false,first:null};refs.set(id,row);}
      row.count++;
      const n=unit(normals.get(id)),tref=n&&t?project(t,n):null,bref=n&&bit?project(bit,n):null;
      const sign=tref&&bref?dot(cross(n,tref),bref):0;
      if(!tref||!bref||Math.abs(sign)<1e-6){row.invalid=true;continue;}
      const current={t:tref,sign:sign<0?-1:1,triangle:i/3};
      if(!row.first)row.first=current;
      else if(dot(row.first.t,current.t)<1-1e-8||row.first.sign!==current.sign)row.ambiguous=true;
    }
  }
  let measuredVertices=0,ambiguousVertices=0,unmeasuredVertices=0,handednessMismatches=0,
      maxAngle=0,maxAngleVertex=null;
  const witnesses=[];
  for(const [id,row] of refs){
    if(row.invalid||!row.first){unmeasuredVertices++;continue;}
    if(row.ambiguous){ambiguousVertices++;continue;}
    const raw=tangents.get(id),actual=unit(raw.slice(0,3)),n=unit(normals.get(id));
    const projected=n&&actual?project(actual,n):null;
    if(!projected||Math.abs(Math.abs(raw[3])-1)>1e-6){unmeasuredVertices++;continue;}
    const cosine=Math.max(-1,Math.min(1,dot(projected,row.first.t)));
    const angle=Math.atan2(norm(cross(projected,row.first.t)),cosine);
    const mismatch=raw[3]*row.first.sign<0;
    measuredVertices++;
    if(mismatch)handednessMismatches++;
    if(maxAngleVertex===null||angle>maxAngle){maxAngle=angle;maxAngleVertex=id;}
    if((angle>1e-5||mismatch)&&witnesses.length<12)witnesses.push({vertex:id,referenceTriangle:row.first.triangle,
      angleRadians:angle,authoredSign:raw[3],referenceSign:row.first.sign});
  }
  return finishWith();
  function finishWith(){
    Object.assign(report,{status:measuredVertices?'measured-consistent-reference-subset':'unmeasured-no-consistent-reference',
      referencedVertices:refs.size,unreferencedVertices:positions.count-refs.size,measuredVertices,
      ambiguousVertices,unmeasuredVertices,degenerateTriangles,handednessMismatches,
      maxAngleRadians:measuredVertices?maxAngle:null,maxAngleVertex,witnesses,
      interpretation:'Local UV derivative agreement only; not exact MikkTSpace, Blender import preservation, shader rendering or acceptance.'});
    return finish();
  }
}
function surfaceDiagnostics(j,bin,p,points){
  const uv=accessor(j,bin,p.attributes.TEXCOORD_0,2),indices=accessor(j,bin,p.indices,1),
    normals=accessor(j,bin,p.attributes.NORMAL,3),tangents=p.attributes.TANGENT===undefined?null:accessor(j,bin,p.attributes.TANGENT,4);
  const uvReport={status:'not-measured-unsupported-accessor'};
  if(uv&&indices){
    need(indices.count%3===0&&indices.count<=240000&&uv.count===points.length,'Surface diagnostic triangle/vertex budget');
    const ratios=[],densities=[],examples=[];let collapsed=0,mirrored=0,unmeasured=0;
    for(let i=0;i<indices.count;i+=3){
      const ids=[0,1,2].map(k=>indices.get(i+k)[0]);
      const result=uvTriangle(...ids.map(k=>points[k]),...ids.map(k=>uv.get(k)));
      if(result.collapsed){collapsed++;if(examples.length<12)examples.push(i/3);}
      else if(result.unmeasured)unmeasured++;
      else{ratios.push(result.anisotropy);densities.push(result.uvAreaPerSquareMetre);if(result.mirrored)mirrored++;}
    }
    Object.assign(uvReport,{status:unmeasured?'partially-measured':'measured',triangleCount:indices.count/3,
      collapsedUVTriangles:collapsed,collapsedTriangleExamples:examples,mirroredUVTriangles:mirrored,
      numericallyUnmeasuredTriangles:unmeasured,anisotropy:summarize(ratios),uvAreaPerSquareMetre:summarize(densities)});
  }
  const basis={normalStatus:normals?'measured':'not-measured-unsupported-accessor',
    tangentStatus:p.attributes.TANGENT===undefined?'not-authored':normals&&tangents?'measured':'not-measured-unsupported-accessor'};
  if(normals){
    need(normals.count===points.length&&(!tangents||tangents.count===normals.count),'Surface basis count mismatch');
    let normalError=0,tangentError=0,orthogonality=0,invalidHandedness=0;
    for(let i=0;i<normals.count;i++){
      const n=normals.get(i);
      normalError=Math.max(normalError,Math.abs(norm(n)-1));
      if(tangents){
        const t=tangents.get(i),xyz=t.slice(0,3);
        tangentError=Math.max(tangentError,Math.abs(norm(xyz)-1));
        orthogonality=Math.max(orthogonality,Math.abs(dot(n,xyz)));
        if(Math.abs(Math.abs(t[3])-1)>1e-6)invalidHandedness++;
      }
    }
    basis.maxNormalUnitLengthError=normalError;
    if(tangents)Object.assign(basis,{maxTangentUnitLengthError:tangentError,maxAbsoluteNormalTangentDot:orthogonality,invalidHandedness});
  }
  const normalTexture=j.materials?.[p.material]?.normalTexture;
  const transform=normalTexture?.extensions?.KHR_texture_transform;
  const selectedUV=transform?.texCoord??normalTexture?.texCoord??0;
  const authoredReference=transform?{status:'unmeasured-normal-texture-transform'}:
    tangentReferenceDiagnostics(accessor(j,bin,p.attributes.POSITION,3),
      p.attributes['TEXCOORD_'+selectedUV]===undefined?null:accessor(j,bin,p.attributes['TEXCOORD_'+selectedUV],2),
      normals,tangents,indices,selectedUV);
  return {uv:uvReport,basis,authoredTangentReference:authoredReference,seams:seamDiagnostics(points,uv,indices),interpretation:'Static exported geometry indicators; mirrored UVs and UV seams may be intentional. No deformation, rendered or artistic acceptance claim.'};
}
module.exports={uvTriangle,surfaceDiagnostics,seamDiagnostics,tangentReferenceDiagnostics};
