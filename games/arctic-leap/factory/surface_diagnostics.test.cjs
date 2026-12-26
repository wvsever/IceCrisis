'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {uvTriangle,surfaceDiagnostics}=require('./surface_diagnostics.cjs');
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
  assert.equal(d.uv.collapsedUVTriangles,4);assert.equal(d.basis.maxAbsoluteNormalTangentDot,1);
  json.accessors[2].sparse={};
  assert.equal(surfaceDiagnostics(json,bin,prim,points).uv.status,'not-measured-unsupported-accessor');
});
