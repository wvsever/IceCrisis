import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { selectionFor, frostRegistration, dispatchInputs } from './visual-capture.mjs';
const main='a'.repeat(40), other='b'.repeat(40), revision='c'.repeat(64);
const request={operation:'visual.capture',baseCommit:main,parameters:{game:'arctic-leap',stage:'DEV',model:'frost',backend:'both',profile:'adult-dev-initial'}};
test('without a selection the base commit decides, also when main has moved on',()=>{
  assert.deepEqual(selectionFor(request,main),{gameCommit:main,selectionCommit:main});
  assert.deepEqual(selectionFor(request,other),{gameCommit:main,selectionCommit:main});
  assert.throws(()=>selectionFor({...request,baseCommit:'main'},other),/immutable/);
});
test('exact explicit selection and wrong operation',()=>{
  const selection={gameCommit:other,selectionCommit:main,revision};
  assert.deepEqual(selectionFor({...request,parameters:{...request.parameters,selection}},main),selection);
  assert.throws(()=>selectionFor({...request,parameters:{...request.parameters,stage:'TST'}},main),/unsupported/);
  assert.throws(()=>selectionFor({...request,parameters:{...request.parameters,selection:{...selection,gameCommit:'main'}}},main),/invalid/);
});
test('only same-snapshot hash-bound Frost registration accepted',()=>{
  const path='games/arctic-leap/development/assets/polar-bear-cub/integration/x/registration-inputs.json';
  for(const variant of ['frost','legacy']){
    const bytes=Buffer.from(JSON.stringify({schemaVersion:1,variant}));
    const sha256=createHash('sha256').update(bytes).digest('hex');
    const record={runtime:{path:path.replace('registration-inputs.json','model.glb'),commit:main},dependencies:[{path,commit:main,sha256}]};
    if(variant==='frost') assert.doesNotThrow(()=>frostRegistration(record,()=>bytes));
    else assert.throws(()=>frostRegistration(record,()=>bytes),/not registered Frost/);
    assert.throws(()=>frostRegistration(record,()=>Buffer.from('bad')),/hash mismatch/);
    assert.throws(()=>frostRegistration({...record,dependencies:[]},()=>bytes),/missing/);
  }
});
test('registry-only dispatch mapping, no fallback or arbitrary workflow',()=>{
  const resolved={gameCommit:main,selectionCommit:other,revision,glbSha256:'d'.repeat(64),levelsSha256:'e'.repeat(64)};
  assert.deepEqual(dispatchInputs(resolved),{model_stage:'DEV',profile:'comprehensive',catalogue_slice:'adult-dev-initial',
    backend:'both',build_run:'staged-auto',resource_report:false,commit:main,model_revision:revision,model_selection_commit:other});
  assert.throws(()=>dispatchInputs({...resolved,levelsSha256:''}),/incomplete/);
});

test('successor requires hash-bound Frost assembly, exact source/runtime and prior DEV pointer',()=>{
  const directory='games/arctic-leap/development/assets/polar-bear-cub/integration/x';
  const registration={schemaVersion:1,assemblyCommit:other,registrationBase:main,
    previousStageRevision:revision,runtimeAcceptance:false,artisticAcceptance:false};
  const source={path:directory+'/master.blend',commit:main,sha256:'d'.repeat(64)};
  const runtime={path:directory+'/model.glb',commit:main,sha256:'e'.repeat(64)};
  const assembly={schemaVersion:1,variant:'frost',head:other,
    classification:'regenerated-review-only-dev-draft',approvedMaster:false,published:false,
    artisticAcceptance:false,files:{'master.blend':{sha256:source.sha256},'model.glb':{sha256:runtime.sha256}}};
  const pointer={schemaVersion:1,id:'polar-bear-cub',stage:'DEV',revision};
  function fixture(reg=registration, asm=assembly, prior=pointer) {
    const entries=new Map([[directory+'/registration-inputs.json',Buffer.from(JSON.stringify(reg))],
      [directory+'/assembly.json',Buffer.from(JSON.stringify(asm))]]);
    const dependencies=[...entries].map(([path,bytes])=>({path,commit:main,sha256:createHash('sha256').update(bytes).digest('hex')}));
    const read=(commit,path)=>{
      assert.equal(commit,main);
      if(path==='games/arctic-leap/development/assets/polar-bear-cub/manifest.json') return Buffer.from(JSON.stringify(prior));
      assert.ok(entries.has(path)); return entries.get(path);
    };
    return {record:{source,runtime,dependencies},read};
  }
  const good=fixture();
  assert.doesNotThrow(()=>frostRegistration(good.record,good.read));
  for (const bad of [
    fixture({...registration,variant:'legacy'}),
    fixture({...registration,previousStageRevision:undefined}),
    fixture(registration,{...assembly,variant:'legacy'}),
    fixture(registration,{...assembly,head:main}),
    fixture(registration,{...assembly,files:{...assembly.files,'model.glb':{sha256:revision}}}),
    fixture(registration,assembly,{...pointer,revision:'f'.repeat(64)}),
  ]) assert.throws(()=>frostRegistration(bad.record,bad.read));
  assert.throws(()=>frostRegistration({...good.record,dependencies:good.record.dependencies.slice(0,1)},good.read),/missing hash-bound Frost assembly/);
  assert.throws(()=>frostRegistration(good.record,(commit,path)=>path.endsWith('/assembly.json')?Buffer.from('bad'):good.read(commit,path)),/assembly hash mismatch/);
});
