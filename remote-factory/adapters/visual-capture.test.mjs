import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { selectionFor, frostRegistration, dispatchInputs } from './visual-capture.mjs';
const main='a'.repeat(40), other='b'.repeat(40), revision='c'.repeat(64);
const request={operation:'visual.capture',baseCommit:main,parameters:{game:'arctic-leap',stage:'DEV',model:'frost',backend:'both',profile:'adult-dev-initial'}};
test('alias freezes trusted main and rejects stale alias',()=>{
  assert.deepEqual(selectionFor(request,main),{gameCommit:main,selectionCommit:main});
  assert.throws(()=>selectionFor(request,other),/stale alias/);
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
    backend:'both',build_run:'off',resource_report:false,commit:main,model_revision:revision,model_selection_commit:other});
  assert.throws(()=>dispatchInputs({...resolved,levelsSha256:''}),/incomplete/);
});
