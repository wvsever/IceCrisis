'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseGlb,metadata,revision,inspectModel,hash}=require('./validate.cjs');
const spec=require('./manifest.json').assets[2];
function glb(j,bin=Buffer.alloc(4)){
 const json=Buffer.from(JSON.stringify(j));const pad=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
 const h=Buffer.alloc(20);h.write('glTF');h.writeUInt32LE(2,4);h.writeUInt32LE(28+pad.length+bin.length,8);h.writeUInt32LE(pad.length,12);h.writeUInt32LE(0x4e4f534a,16);
 const b=Buffer.alloc(8);b.writeUInt32LE(bin.length);b.writeUInt32LE(0x004e4942,4);
 return Buffer.concat([h,pad,b,bin]);
}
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
