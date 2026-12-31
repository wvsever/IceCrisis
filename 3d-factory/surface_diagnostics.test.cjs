'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {uvTriangle,surfaceDiagnostics,seamDiagnostics}=require('./surface_diagnostics.cjs');
const {fixture}=require('./synthetic_model_fixture.cjs');
const {parseGlb}=require('./validate.cjs');
const p=[0,0,0],q=[1,0,0],r=[0,1,0],a=[0,0],b=[1,0],c=[0,1];
test('isotropic, stretched, collapsed and mirrored UV triangles are distinguished',()=>{
  assert.equal(uvTriangle(p,q,r,a,b,c).anisotropy,1);
  assert.ok(Math.abs(uvTriangle(p,q,r,a,[.1,0],c).anisotropy-10)<1e-9);
  assert.equal(uvTriangle(p,q,r,a,b,[.5,0]).collapsed,true);
  assert.equal(uvTriangle(p,q,r,a,c,b).mirrored,true);
});
test('uniform scale changes density but not distortion',()=>{
  const x=uvTriangle(p,[2,0,0],[0,2,0],a,b,c);
  assert.equal(x.anisotropy,1);assert.equal(x.uvAreaPerSquareMetre,.25);
});
test('actual GLB accessors detect deliberately collapsed UVs and tangent defect',()=>{
  const {json,bin:original}=parseGlb(fixture());
  const bin=Buffer.concat([original,Buffer.alloc(64)]);
  for(let i=96;i<128;i++)bin[i]=0; // collapsed UVs
  for(let i=152;i<216;i+=16){bin.writeFloatLE(1,i+4);bin.writeFloatLE(1,i+12);} // tangent parallel to normal
  json.bufferViews.push({buffer:0,byteOffset:152,byteLength:64});
  json.accessors.push({bufferView:4,componentType:5126,count:4,type:'VEC4'});
  const prim=json.meshes[0].primitives[0];prim.attributes.TANGENT=4;
  const points=Array.from({length:4},(_,i)=>[0,1,2].map(k=>bin.readFloatLE(i*12+k*4)));
  const d=surfaceDiagnostics(json,bin,prim,points);
  assert.equal(d.seams.status,'measured-scope-only');
  assert.equal(d.uv.collapsedUVTriangles,4);assert.equal(d.basis.maxAbsoluteNormalTangentDot,1);
  json.accessors[2].sparse={};
  assert.equal(surfaceDiagnostics(json,bin,prim,points).uv.status,'not-measured-unsupported-accessor');
});

test('exact geometric edge matching distinguishes UV seam and duplicate vertices with matching UV',()=>{
  const points=[[0,0,0],[1,0,0],[0,1,0],[1,0,0],[0,0,0],[1,-1,0]];
  const accessor=values=>({count:values.length,get:i=>values[i]});
  const indices=accessor([0,1,2,3,4,5].map(i=>[i]));
  const continuous=[[0,0],[1,0],[0,1],[1,0],[0,0],[1,-1]];
  const good=seamDiagnostics(points,accessor(continuous),indices);
  assert.equal(good.pairedEdges,1);assert.equal(good.splitIndexEdges,1);
  assert.equal(good.uvDiscontinuousEdges,0);assert.equal(good.boundaryEdges,4);
  const split=continuous.map(v=>v.slice());split[3]=[2,0];split[4]=[1,0];
  const seam=seamDiagnostics(points,accessor(split),indices);
  assert.equal(seam.uvDiscontinuousEdges,1);assert.equal(seam.maxEndpointUVGap,1);
  assert.deepEqual(seam.witnesses[0].triangles,[0,1]);
  assert.deepEqual(seam.witnesses[0].vertices,[[0,1],[4,3]]);
  assert.equal(seam.maxSceneEdgeLengthMetres,1);
  const offset=points.map(v=>v.slice());offset[3][2]=1e-8;offset[4][2]=1e-8;
  assert.equal(seamDiagnostics(offset,accessor(split),indices).uvDiscontinuousEdges,0);
});
test('ambiguous edge incidence and exhausted seam budget never imply clean seams',()=>{
  const points=[[0,0,0],[1,0,0],[0,1,0],[1,-1,0],[0,0,1]];
  const accessor=values=>({count:values.length,get:i=>values[i]});
  const indices=accessor([0,1,2,1,0,3,0,1,4].map(i=>[i]));
  const uv=accessor(points.map(p=>p.slice(0,2)));
  const ambiguous=seamDiagnostics(points,uv,indices);
  assert.equal(ambiguous.ambiguousEdges,1);assert.equal(ambiguous.pairedEdges,0);
  const limited=seamDiagnostics(points,uv,indices,8);
  assert.equal(limited.status,'unmeasured');assert.equal(limited.reason,'edge-incidence-budget');
  assert.equal(limited.uvDiscontinuousEdges,undefined);
  assert.equal(seamDiagnostics(points,null,indices).reason,'unsupported-accessor');
});

const {tangentReferenceDiagnostics}=require('./surface_diagnostics.cjs');
const av=values=>({count:values.length,get:i=>values[i]});
test('orthonormal but rotated/reversed tangents and flipped handedness differ from local UV reference',()=>{
 const pos=av([[0,0,0],[1,0,0],[0,1,0]]),uv=av([[0,0],[1,0],[0,1]]),
   normals=av(Array(3).fill([0,0,1])),idx=av([[0],[1],[2]]);
 const measure=t=>tangentReferenceDiagnostics(pos,uv,normals,av(t),idx);
 const good=measure(Array(3).fill([1,0,0,1]));
 assert.equal(good.measuredVertices,3);assert.equal(good.maxAngleRadians,0);assert.equal(good.handednessMismatches,0);
 const bad=measure([[0,1,0,1],[-1,0,0,1],[1,0,0,-1]]);
 assert.ok(Math.abs(bad.maxAngleRadians-Math.PI)<1e-12);
 assert.equal(bad.maxAngleVertex,1);assert.equal(bad.handednessMismatches,1);
 const mirrored=tangentReferenceDiagnostics(pos,av([[0,0],[0,1],[1,0]]),normals,av(Array(3).fill([0,1,0,-1])),idx);
 assert.equal(mirrored.maxAngleRadians,0);assert.equal(mirrored.handednessMismatches,0);
});
test('conflicting incident derivatives and degenerate UVs never fabricate a unique reference',()=>{
 const pos=av([[0,0,0],[1,0,0],[0,1,0],[-1,0,0],[0,-1,0]]),
  uv=av([[0,0],[1,0],[0,1],[1,0],[0,1]]),n=av(Array(5).fill([0,0,1])),
  t=av(Array(5).fill([1,0,0,1])),idx=av([[0],[1],[2],[0],[3],[4]]);
 const m=tangentReferenceDiagnostics(pos,uv,n,t,idx);
 assert.equal(m.ambiguousVertices,1);assert.equal(m.measuredVertices,4);
 const d=tangentReferenceDiagnostics(pos,av(Array(5).fill([0,0])),n,t,idx);
 assert.equal(d.status,'unmeasured-no-consistent-reference');assert.equal(d.unmeasuredVertices,5);
 assert.equal(d.maxAngleRadians,null);
});
test('actual GLB accessor evidence does not use scene-transformed coordinates',()=>{
 const {json,bin:original}=parseGlb(fixture());
 const bin=Buffer.concat([original,Buffer.alloc(64)]);
 for(let i=152;i<216;i+=16){bin.writeFloatLE(1,i);bin.writeFloatLE(1,i+12);}
 json.bufferViews.push({buffer:0,byteOffset:152,byteLength:64});
 json.accessors.push({bufferView:4,componentType:5126,count:4,type:'VEC4'});
 const prim=json.meshes[0].primitives[0];prim.attributes.TANGENT=4;
 const local=Array.from({length:4},(_,i)=>[0,1,2].map(k=>bin.readFloatLE(i*12+k*4)));
 const scene=local.map(([x,y,z])=>[-z+5,y*2,x]);
 const a=surfaceDiagnostics(json,bin,prim,local).authoredTangentReference;
 const b=surfaceDiagnostics(json,bin,prim,scene).authoredTangentReference;
 for(const k of ['status','measuredVertices','ambiguousVertices','maxAngleRadians','handednessMismatches'])assert.equal(a[k],b[k]);
});
