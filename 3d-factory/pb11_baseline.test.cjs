'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {approved,verifyRuntime,inventory}=require('./pb11_baseline.cjs');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const digest='a'.repeat(64), revision='b'.repeat(64);
const row=(h=digest,r=revision)=>'| `polar-bear-cub.glb` | `'+h+'` | `'+r+'` |';
test('exactly one well-formed approval row',()=>{
  assert.deepEqual(approved('heading\n'+row()+'\n'),{runtimeSha256:digest,revision});
  for(const s of ['',row()+'\n'+row(),row('bad'),row(digest,'bad')]) assert.throws(()=>approved(s));
});
test('runtime bytes must match the approval, not merely the filename',()=>{
  const bytes=Buffer.from('synthetic test bytes');
  assert.doesNotThrow(()=>verifyRuntime(bytes,{runtimeSha256:hash(bytes)}));
  assert.throws(()=>verifyRuntime(Buffer.from('different bytes'),{runtimeSha256:hash(bytes)}),/mismatch/);
});
test('inventory records actual names, counts, groom channels and embedded image hashes',()=>{
  const bin=Buffer.from([1,2,3,4,5]);
  const j={nodes:[{name:'root',children:[1]},{name:'joint'}],skins:[{joints:[1]}],
    materials:[{name:'coat'}],meshes:[{name:'body',primitives:[{material:0,attributes:{POSITION:0,TEXCOORD_1:1,TEXCOORD_2:1},indices:2}]}],
    accessors:[{count:4,type:'VEC3',componentType:5126},{count:4,type:'VEC2',componentType:5126},{count:6,type:'SCALAR',componentType:5123}],
    images:[{bufferView:0,mimeType:'image/png'}],bufferViews:[{buffer:0,byteOffset:1,byteLength:3}],
    animations:[{name:'idle',channels:[{target:{node:1,path:'rotation'}}]}]};
  const a=inventory(j,bin);
  assert.equal(a.skins[0].joints[0].name,'joint');
  assert.equal(a.meshes[0].primitives[0].attributes.TEXCOORD_2.count,4);
  assert.equal(a.images[0].sha256,hash(bin.subarray(1,4)));
  assert.equal(a.clips[0].channels[0].node,1);
  assert.throws(()=>inventory({...j,images:[{uri:'external.png'}]},bin),/embedded/);
  assert.throws(()=>inventory({...j,bufferViews:[{buffer:0,byteLength:20}]},bin),/embedded/);
});
