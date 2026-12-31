'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {accessor,compare}=require('./pb11_compatibility.cjs');
function fixture(){
  return {jointOrder:['root'],joints:{root:{parent:null,translation:[0,0,0]}},
    primitives:{'Bear body/bear-coat':{attributes:['POSITION','TEXCOORD_1','TEXCOORD_2'],vertices:3,
      position:'p',indices:'i',uv:'uv',normal:'n',tangent:'t',frame:{},ancestors:[],
      groom:{TEXCOORD_1:'a',TEXCOORD_2:'b'},weights:'w',jointIndices:'j'}},
    clips:{idle:{'root/rotation':{interpolation:'LINEAR',start:0,end:1,time:'a',values:'b'}}}};
}
test('identical interfaces do not grant any acceptance',()=>{
  const result=compare(fixture(),fixture());
  assert.equal(result.status,'unchanged-interfaces');
  assert.equal(result.publicationAuthorized,false);
  assert.equal(result.structuralAcceptance,false);
});
test('rig, attachment, missing groom and clip changes block composition',()=>{
  const a=fixture(), b=fixture(), p=b.primitives['Bear body/bear-coat'];
  b.joints.root.translation[0]=1;
  p.frame={translation:[1,0,0]};
  delete p.groom.TEXCOORD_2;
  b.clips.idle={};
  const r=compare(a,b);
  assert.equal(r.status,'incompatible');
  for(const name of ['Rest/bind','Mesh attachment','Vertex/groom','Animation channel'])
    assert.ok(r.blockers.some(x=>x.startsWith(name)));
});
test('topology, groom, skin and animation data changes require review',()=>{
  const a=fixture(), b=fixture(), p=b.primitives['Bear body/bear-coat'];
  p.indices='new';p.groom.TEXCOORD_2='new';p.weights='new';b.clips.idle['root/rotation'].values='new';
  const r=compare(a,b);
  assert.equal(r.status,'review-required');
  assert.equal(r.review.length,4);
  assert.equal(r.blockers.length,0);
});
test('strided accessors hash logical bytes, reject overrun and nonfinite values',()=>{
  const bin=Buffer.alloc(24);
  bin.writeFloatLE(1,0);bin.writeFloatLE(2,4);bin.writeFloatLE(3,12);bin.writeFloatLE(4,16);
  const j={accessors:[{bufferView:0,componentType:5126,type:'VEC2',count:2}],
    bufferViews:[{buffer:0,byteLength:24,byteStride:12}]};
  const a=accessor(j,bin,0,'VEC2',[5126]);
  assert.deepEqual(a.rows,[[1,2],[3,4]]);
  bin.writeUInt32LE(1234,8);
  assert.equal(accessor(j,bin,0,'VEC2',[5126]).digest,a.digest);
  j.bufferViews[0].byteLength=19;
  assert.throws(()=>accessor(j,bin,0,'VEC2',[5126]),/range/);
  j.bufferViews[0].byteLength=24;bin.writeFloatLE(Infinity,0);
  assert.throws(()=>accessor(j,bin,0,'VEC2',[5126]),/Nonfinite/);
});
