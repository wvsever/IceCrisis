'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseGlb,metadata,revision,inspectModel,hash}=require('./validate.cjs');
const spec=require('./manifest.json').assets[2];
const {glb,fixture}=require('./synthetic_model_fixture.cjs');
const minimal={asset:{version:'2.0'},buffers:[{byteLength:4}]};
function meta(){const m={schemaVersion:1,id:spec.id,author:'Procedural test fixture',license:'CC0-1.0',provenance:'Synthetic test only',exporter:'test',units:'metres',orientation:'right-handed Y-up +Z-forward',origin:'center',runtime:{path:'model.glb',sha256:hash('runtime')},source:{path:'source.blend',sha256:hash('source')},dependencies:[],collision:{type:'box',center:[0,0,0],size:[1,1,1]}};m.revision=revision(m);return m;}
test('valid container parsing',()=>assert.equal(parseGlb(glb(minimal)).bin.length,4));
test('malformed/truncated GLB',()=>{assert.throws(()=>parseGlb(Buffer.alloc(4)));assert.throws(()=>parseGlb(glb(minimal).subarray(0,-1)));});
test('external texture blocked',()=>assert.throws(()=>parseGlb(glb({...minimal,images:[{uri:'https://example.com/a.png'}]})),/External/));
test('unapproved compression blocked',()=>assert.throws(()=>parseGlb(glb({...minimal,extensionsUsed:['KHR_draco_mesh_compression']})),/Extensions/));
test('empty geometry rejected by real validator',async()=>assert.rejects(inspectModel(glb(minimal),spec,meta())));
test('manifest contract',()=>assert.doesNotThrow(()=>metadata(meta(),spec)));
test('checksum identity mismatch',()=>{const m=meta();m.source.sha256=hash('different');assert.throws(()=>metadata(m,spec),/digest/);});
test('invalid path, scale declaration, collider, dependency',()=>{for(const modify of [m=>m.source.path='../source.blend',m=>m.units='centimetres',m=>m.collision=null,m=>m.dependencies=[{id:m.id,revision:hash('x')}]] ){const m=meta();modify(m);m.revision=revision(m);assert.throws(()=>metadata(m,spec));}});

// Procedural tetrahedron for tests only; never committed as artwork.
test('real indexed test geometry accepted with measured bounds',async()=>{const r=await inspectModel(fixture(),spec,meta());assert.deepEqual(r.dimensions,[2,1,2]);assert.equal(r.triangles,4);});
test('world-space scale violation rejected',async()=>assert.rejects(inspectModel(fixture({scale:100}),spec,meta()),/envelope/));
test('zero-area triangle rejected',async()=>assert.rejects(inspectModel(fixture({degenerate:true}),spec,meta()),/Zero-area|Khronos/));
test('triangle budget rejected',async()=>assert.rejects(inspectModel(fixture(),{...spec,maxTriangles:1},meta()),/budget/));
test('broken skin joint, animation target, embedded texture rejected',async()=>{for(const opts of [{skin:true},{animation:true},{texture:true}])await assert.rejects(inspectModel(fixture(opts),spec,meta()),/Khronos/);});

test('closure rejects conflicting transitive revisions but allows independent alternatives',()=>{
  const {dependencyClosure}=require('./validate.cjs');
  const dep=(id,revision)=>({id,revision});
  const deps=new Map([
    ['root:r',[dep('left','l'),dep('right','r')]],
    ['left:l',[dep('leaf','a')]],['right:r',[dep('leaf','b')]],
    ['leaf:a',[]],['leaf:b',[]]
  ]);
  assert.throws(()=>dependencyClosure('root:r',deps),/Conflicting dependency revisions/);
  assert.equal(dependencyClosure('left:l',deps).get('leaf'),'a');
  assert.equal(dependencyClosure('right:r',deps).get('leaf'),'b');
  deps.set('right:r',[dep('leaf','a')]);
  assert.equal(dependencyClosure('root:r',deps).size,4);
  // An older revision of the root is a different key, but the same asset ID.
  deps.set('root:older',[]);
  deps.set('leaf:a',[dep('root','older')]);
  assert.throws(()=>dependencyClosure('root:r',deps),/Conflicting dependency revisions: root/);
  deps.set('leaf:a',[dep('root','r')]);
  assert.throws(()=>dependencyClosure('root:r',deps),/Dependency cycle/);
});
