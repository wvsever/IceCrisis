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
  return {uv:uvReport,basis,seams:seamDiagnostics(points,uv,indices),interpretation:'Static exported geometry indicators; mirrored UVs and UV seams may be intentional. No deformation, rendered or artistic acceptance claim.'};
}
module.exports={uvTriangle,surfaceDiagnostics,seamDiagnostics};
