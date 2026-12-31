import test from 'node:test';
import assert from 'node:assert/strict';
import { requiredProbes, inspectRequired } from './coverage-contract.mjs';
import { newDomainValue } from './domain-receipt-fixtures.mjs';
import './pb09-receipt-contract.check.mjs';

const head = 'a'.repeat(40), backend = 'webgpu';
const record = (name, value) => ({ name, body: JSON.stringify(value) });
const fixture = () => ({
  suite: 'tsl-fixtures', backend, head,
  tests: requiredProbes('tsl-fixtures', backend).map(r => ({
    name: r.file + ' > ' + r.title, outcome: 'expected',
    attempts: [{ status: 'passed', witnesses: r.witnesses.map(w =>
      record(w.name, w.array ? [{ actual: w.actual }] : { actual: w.actual, status: w.status })) }],
  })),
});
test('all mandatory TSL witnesses validate', () => assert.deepEqual(inspectRequired(fixture()), []));
test('missing test, duplicate test, skipped test, wrong backend and invalid JSON fail closed', () => {
  for (const mutate of [
    x => x.tests.pop(),
    x => x.tests.push(x.tests[0]),
    x => { x.tests[0].attempts[0].status = 'skipped'; },
    x => {
      // Derive the wrong backend from the selected witness, not inventory order.
      const witness = x.tests[0].attempts[0].witnesses[0];
      const value = JSON.parse(witness.body);
      value.actual = value.actual === 'webgpu' ? 'webgl2' : 'webgpu';
      witness.body = JSON.stringify(value);
    },
    x => { x.tests[0].attempts[0].witnesses[0].body = '{'; },
    x => { x.head = null; },
    x => { x.tests[0].attempts.push(x.tests[0].attempts[0]); },
  ]) {
    const input = fixture(); mutate(input);
    assert.ok(inspectRequired(input).length > 0);
  }
});
test('capability inventory includes both lifecycle probes and domain fixtures', () => {
  const rows = requiredProbes('capability', backend);
  assert.equal(rows.length, 27);
  assert.equal(requiredProbes('capability', 'webgl2').length, 23);
  for (const file of ['gpu10-playable-parity.spec.mjs', 'gpu01-playable.spec.mjs', 'gpu01-session.spec.mjs', 'ocean-wave.spec.mjs', 'brash-spatial.spec.mjs', 'ice-material.spec.mjs', 'node-composition.spec.mjs', 'effects-runtime.spec.mjs', 'far-berg-node.spec.mjs', 'daylight-lighting.spec.mjs', 'node-night-sky.spec.mjs', 'wg04-playable-night.spec.mjs', 'live-scene.spec.mjs', 'scenery-node.spec.mjs', 'pack-node.spec.mjs', 'pb09-registered.spec.mjs'])
    assert.ok(rows.some(r => r.file === file));
  assert.ok(inspectRequired({ suite: 'capability', backend, head, tests: [] }).length === rows.length);
});

test('ice and composition standalone receipts reject wrong head, backend and incomplete results', () => {
  const cases = [
    ['ice-material.json', { head, requested: backend, status: { actual: backend, status: 'ready' },
      measurements: [{ actual: backend }], navigations: 1, fixtureDelivery: 'prebuilt-static-preview', errors: [], external: [] }],
    ['node-composition.json', { head, requested: backend, result: { actual: backend, status: 'rendered',
      first: { stateUnchanged: true, draws: 1, triangles: 1, distinctColors: 17 },
      second: { stateUnchanged: true, draws: 1, triangles: 1, distinctColors: 17 }, errors: [] }, errors: [], external: [] }],
  ];
  for (const [name, value] of cases) {
    const row = requiredProbes('capability', backend).find(r => r.witnesses.some(w => w.name === name));
    const input = { suite: 'capability', backend, head,
      tests: [{ name: row.file + ' > ' + row.title, outcome: 'expected', attempts: [{ status: 'passed', witnesses: [] }] }],
      artifacts: [record(name, value)] };
    const accepted = () => !inspectRequired(input).some(m => m.title === row.title);
    assert.ok(accepted(), name);
    for (const change of [{ ...value, head: 'b'.repeat(40) }, { ...value, requested: 'webgl2' },
      { ...value, errors: ['validation error'] }, { ...value, external: ['unexpected request'] }]) {
      input.artifacts = [record(name, change)]; assert.equal(accepted(), false, name);
    }
    input.artifacts = [record(name, value), record(name, value)];
    assert.equal(accepted(), false);
  }
});

test('effects and iceberg receipt contracts reject invalid backend or draw evidence', () => {
  const effects = { head, requested: backend, status: { actual: backend, status: 'ready', seed: 123, passes: ['prints','foam','air','snowfall'] }, errors: [], external: [],
    frames: ['prints','foam','air','snowfall','all'].map(pass => ({ actual: backend, pass, time: 1.55, draws: 1, changed: 1, hash: 123, alive: { prints: 1, foam: 1, air: 1 } })) };
  const farBerg = { head, frames: ['low','medium','high','high','high'].map(quality => ({ requested: backend, actual: backend, quality, expectedTriangles: 2, submitted: 2, triangles: 2, draws: 1, distinctColors: 2 })) };
  for (const [name, value] of [['effects-runtime-witness', effects], ['far-berg-evidence', farBerg]]) {
    const row = requiredProbes('capability', backend).find(r => r.witnesses.some(w => w.name === name));
    const input = { suite: 'capability', backend, head, tests: [{ name: row.file + ' > ' + row.title, outcome: 'expected',
      attempts: [{ status: 'passed', witnesses: row.witnesses.map(w => record(w.name, w.name === name ? value : { actual: backend, status: 'ready' })) }] }] };
    const accepted = () => !inspectRequired(input).some(m => m.file === row.file);
    assert.ok(accepted(), name);
    const witness = input.tests[0].attempts[0].witnesses.find(w => w.name === name);
    for (const changed of [{ ...value, head: 'b'.repeat(40) }, { ...value, frames: [] },
      { ...value, frames: value.frames.map(f => ({ ...f, actual: 'webgl2' })) },
      { ...value, frames: value.frames.map(f => ({ ...f, draws: 0 })) }]) {
      witness.body = JSON.stringify(changed); assert.equal(accepted(), false, name);
    }
  }
});

test('playable receipt requires native compositing, qualified frames and exact head', () => {
  const row = requiredProbes('capability', backend).find(r => r.file === 'gpu01-playable.spec.mjs');
  const graphics = { backend, phase: 'ready', gpuFailure: null, gpuFramesCompleted: 1, nodePresentedFrames: 1 };
  const good = { head, requested: backend, status: 'playable-vertical-slice', actual: backend,
    compositor: { actual: backend, validation: null, loss: null, total: 4096, red: 4096 },
    before: graphics, finalGraphics: graphics, aimedTick: 10, airborneTick: 12, frozen: 15,
    report: { passes: { main: { calls: 1, triangles: 1 } } }, errors: [] };
  const accepted = value => !inspectRequired({ suite: 'capability', backend, head,
    tests: [{ name: row.file + ' > ' + row.title, outcome: 'expected',
      attempts: [{ status: 'passed', witnesses: [record('gpu01-playable', value)] }] }] }).some(m => m.file === row.file);
  assert.ok(accepted(good));
  for (const bad of [{ ...good, head: 'b'.repeat(40) }, { ...good, actual: 'webgl2' },
    { ...good, compositor: { ...good.compositor, red: 0 } },
    { ...good, compositor: { ...good.compositor, loss: 'destroyed' } },
    { ...good, before: { ...graphics, gpuFramesCompleted: 0 } },
    { ...good, finalGraphics: { ...graphics, nodePresentedFrames: 0 } }]) assert.equal(accepted(bad), false);
});

test('lighting, sky, scenery and pack receipts fail closed on missing or incorrect evidence', () => {
  for (const api of ['webgpu','webgl2']) for (const row of requiredProbes('capability',api)) {
    const w = row.witnesses.find(w => w.daylight || w.night || w.scenery || w.pack);
    if (!w) continue;
    const good = newDomainValue(w,head,api);
    const accepted = value => !inspectRequired({ suite:'capability', backend:api, head,
      tests:[{name:row.file+' > '+row.title,outcome:'expected',attempts:[{status:'passed',witnesses:row.witnesses.map(r =>
        record(r.name,r===w?value:{actual:api,status:'ready'}))}]}] }).some(m=>m.file===row.file);
    assert.ok(accepted(good), w.name);
    for(const bad of [{...good,head:'b'.repeat(40)}, {...good,frames:[]},
      {...good,frames:good.frames.map(f=>({...f,actual:api==='webgpu'?'webgl2':'webgpu'}))},
      {...good,frames:good.frames.map(f=>({...f,draws:0}))}]) assert.equal(accepted(bad),false,w.name);
    const invalid=structuredClone(good);
    if(w.daylight) invalid.samples[0].pixel[0]=0;
    if(w.night) invalid.changedChannels[0]=0;
    if(w.scenery) invalid.frames[3].digest=invalid.frames[2].digest;
    if(w.pack) invalid.frames[1].selected.near=2;
    assert.equal(accepted(invalid),false,w.name);
  }
});

test('playable replay is mandatory on the WebGPU lane and rejects malformed or divergent evidence', () => {
  const row = requiredProbes('capability', backend).find(r => r.file === 'gpu10-playable-parity.spec.mjs');
  const w = row.witnesses[0];
  const good = newDomainValue(w, head, backend);
  const input = value => ({ suite: 'capability', backend, head, tests: [{
    name: row.file + ' > ' + row.title, outcome: 'expected',
    attempts: [{ status: 'passed', witnesses: [record(w.name, value)] }],
  }] });
  const accepted = x => !inspectRequired(x).some(m => m.file === row.file);
  assert.ok(accepted(input(good)));
  assert.equal(accepted({ ...input(good), tests: [] }), false);
  const skipped = input(good); skipped.tests[0].attempts[0].status = 'skipped';
  assert.equal(accepted(skipped), false);
  const duplicate = input(good); duplicate.tests[0].attempts[0].witnesses.push(record(w.name, good));
  assert.equal(accepted(duplicate), false);
  for (const mutate of [
    x => { x.commit = 'b'.repeat(40); },
    x => { x.build.commit = 'b'.repeat(40); },
    x => { x.build.status = 'unbound'; },
    x => { x.build.files[0].bytes++; },
    x => { x.build.files.push(x.build.files[0]); },
    x => { x.webgpu.identity.canvasContext = 'webgl2'; },
    x => { x.webgpu.identity.light = 'aurora'; },
    x => { x.webgpu.identity.graphics.backend = 'webgl2'; },
    x => { x.webgpu.final.graphics.gpuFailure = 'validation'; },
    x => { x.webgpu.final.graphics.gpuFramesCompleted--; },
    x => { x.webgpu.trace.pop(); },
    x => { x.webgpu.trace[4].tick = 1; },
    x => { x.webgpu.trace[4].bear.x = 2; },
    x => { x.webgpu.controls[4].walk = false; },
    x => { x.webgpu.shots.pop(); },
    x => { x.webgpu.external.push('https://example.invalid'); },
    x => { x.webgl.errors.push('browser error'); },
    x => { x.webgpu.restarted.bear.x = 9; },
    x => { delete x.runtimeAssets; },
    x => { x.runtimeAssets.sessions.pop(); },
    x => { x.runtimeAssets.sessions.reverse(); },
    x => { x.runtimeAssets.sessions[0].digest = 'b'.repeat(64); },
    x => { x.runtimeAssets.sessions[1].files.pop(); },
    x => { x.webgl.assets.pop(); },
    x => { x.webgpu.assets[1] = x.webgpu.assets[0]; },
    x => { x.webgpu.assets[0].path = 'drafts/bear.glb'; },
    x => { x.webgl.assets[0].status = 304; },
    x => { x.webgpu.assets[0].error = 'response unavailable'; },
    x => { x.webgpu.assets[0].bytes++; },
    x => { x.webgl.assets[0].sha256 = 'b'.repeat(64); },
  ]) {
    const bad = structuredClone(good); mutate(bad);
    assert.equal(accepted(input(bad)), false, mutate.toString());
  }
});

test('core receipts require actual functional and security observations, not green labels', () => {
  const cases = {
    capability: [
      x => { delete x.checks; }, x => { x.secureContext=false; }, x => { x.error='failure'; },
      x => { x.checks.pixel=[0,0,0,255]; }, x => { delete x.browser; },
    ],
    'game-startup': [x=>{x.secureContext=false;},x=>{x.external=['https://example.invalid'];},
      x=>{x.errors=['page error'];},x=>{delete x.errors;},x=>{x.startupSelections.pop();},
      x=>{x.startupSelections[0].requested='webgl2';},x=>{x.status='fallback-observed-not-qualified';}],
    'negative-shader-paths': [x=>{x.invalidShaderRejected=false;},x=>{x.recovered=false;},x=>{delete x.recovered;}],
    'csp-negative-paths': [x=>{x.fetchBlocked=false;},x=>{x.scriptBlocked=false;},x=>{x.localOK=false;},
      x=>{x.externalExecuted=true;},x=>{x.attempts=['https://gpu-ci.invalid/connect'];},
      x=>{x.violations.pop();},x=>{x.violations[0].disposition='report';},
      x=>{x.violations[0].blocked='https://unrelated.invalid';}],
    'insecure-context': [x=>{x.secure=true;},x=>{x.gpuExposed=true;},x=>{x.protocol='https:';}],
  };
  for (const api of ['webgpu','webgl2']) for (const row of requiredProbes('capability',api)) {
    const w=row.witnesses.find(w=>w.core);
    if(!w) continue;
    const good=newDomainValue(w,head,api);
    const accepted=value=>!inspectRequired({suite:'capability',backend:api,head,
      tests:[{name:row.file+' > '+row.title,outcome:'expected',
        attempts:[{status:'passed',witnesses:[record(w.name,value)]}]}]}).some(m=>m.title===row.title);
    assert.ok(accepted(good),api+'/'+w.name);
    assert.equal(accepted({head,requested:api,actual:api,status:'verified'}),false,w.name);
    const extra=w.name==='capability'?(api==='webgpu'?[
      x=>{x.adapter={isFallbackAdapter:false,vendor:'hardware'};},x=>{x.checks.compute=41;},
      x=>{x.checks.compilation=[{type:'error',message:'WGSL failed'}];},x=>{x.checks.validation='invalid';},
      x=>{x.checks.uncaptured=['GPU error'];},x=>{x.checks.deviceLoss='unknown';},x=>{x.checks.reinitialize=false;}
    ]:[x=>{x.renderer='hardware';}]):w.name==='negative-shader-paths'?(api==='webgpu'?[
      x=>{x.rejected=false;},x=>{x.messages=[];},x=>{x.validation=null;},x=>{x.subsequentError='error';}
    ]:[x=>{x.log='';},x=>{x.error=1282;},x=>{x.pixel=[255,0,0,255];}]):
      w.name==='game-startup' && api==='webgpu'?[
      x=>{delete x.injectedFailure;},x=>{x.actual='webgl2';},x=>{x.startupSelections[0].reason='initialization-failed';},
      x=>{x.injectedFailure.automatic.fault.calls=[];},x=>{x.injectedFailure.automatic.actual='webgpu';},
      x=>{x.injectedFailure.automatic.graphics.startup.reason='explicit-webgl2';},
      x=>{x.injectedFailure.automatic.passes.main.calls=0;},x=>{x.injectedFailure.disposed.detached=false;},
      x=>{x.injectedFailure.forced.fault.installed=false;},x=>{x.injectedFailure.forced.canvasCount=1;},
      x=>{x.injectedFailure.forced.hasDebugView=true;},x=>{x.injectedFailure.forced.problem='unrelated';},
      x=>{x.injectedFailure.forced.startEnabled=false;}
    ]:[];
    for(const mutate of [...cases[w.name],...extra]){
      const bad=structuredClone(good);mutate(bad);
      assert.equal(accepted(bad),false,api+'/'+w.name+' '+mutate.toString());
    }
  }
});

test('playable loss receipt requires the actual device, frozen authoritative state and clean new session', () => {
  const row=requiredProbes('capability',backend).find(r=>r.file==='playable-device-loss.spec.mjs');
  const w=row.witnesses[0], good=newDomainValue(w,head,backend);
  const input=value=>({suite:'capability',backend,head,tests:[{name:row.file+' > '+row.title,
    outcome:'expected',attempts:[{status:'passed',witnesses:[record(w.name,value)]}]}]});
  const accepted=x=>!inspectRequired(x).some(m=>m.title===row.title);
  assert.ok(accepted(input(good)));
  assert.equal(accepted({...input(good),tests:[]}),false);
  const skipped=input(good);skipped.tests[0].attempts[0].status='skipped';
  assert.equal(accepted(skipped),false);
  for(const mutate of [
    x=>{x.head='b'.repeat(40);},x=>{x.before.actual='webgl2';},x=>{x.before.graphics.gpuFramesCompleted=0;},
    x=>{x.lossReason='unknown';},x=>{x.frozen.graphics.phase='ready';},x=>{x.frozen.graphics.gpuFailure=null;},
    x=>{x.afterInput.state.tick++;},x=>{x.replacementRejections=0;},x=>{x.controls.resume=1;},x=>{x.controls.restart=1;},x=>{x.controls.exit=0;},x=>{x.frozen.graphics.recovery.phase='recovering';},x=>{x.afterInput.graphics.recovery.phase='ready';},x=>{x.afterInput.paused=false;},
    x=>{x.disposed.phase='lost';},x=>{x.oldAfterFresh.state.tick++;},x=>{x.distinctDevice=false;},
    x=>{x.distinctCanvas=false;},x=>{x.distinctView=false;},x=>{x.fresh.actual='webgl2';},
    x=>{x.fresh.state.score.fish=1;},x=>{x.fresh.state.bear.floe=2;},x=>{x.freshFinal.graphics.gpuFramesCompleted=1;},
    x=>{x.freshDisposed.phase='ready';},x=>{x.freshLossReason='unknown';},
    x=>{x.errors.push('page error');},x=>{x.external.push('https://example.invalid');}
  ]) {
    const bad=structuredClone(good);mutate(bad);
    assert.equal(accepted(input(bad)),false,mutate.toString());
  }
});

test('native reflection witness is required only on WebGPU and rejects bad optical evidence', () => {
  const row = requiredProbes('capability', backend).find(r => r.witnesses.some(w => w.reflectionEdge));
  assert.ok(row);
  assert.ok(!requiredProbes('capability', 'webgl2').some(r => r.witnesses.some(w => w.reflectionEdge)));
  const good = { head, requested: backend, errors: [], result: { actual: backend, status: 'rendered', widths: [0.01,0.02], errors: [], samples: { outsideLeft:[0], leftEdge:[0], outsideRight:[0], outsideTop:[0], outsideBottom:[0], behind:[0], atEye:[0], leftInside:[255], center:[255], leftHalf:[128], rightHalf:[128], bottomHalf:[128], topHalf:[128], cornerHalf:[64] } } };
  const input = value => ({ suite:'capability', backend, head, tests:[{name:row.file+' > '+row.title,outcome:'expected',attempts:[{status:'passed',witnesses:[record('wg05-reflection-edge',value)]}]}] });
  const accepted = x => !inspectRequired(x).some(m => m.title === row.title);
  assert.ok(accepted(input(good)));
  assert.equal(accepted({...input(good),tests:[]}),false);
  const skipped = input(good); skipped.tests[0].attempts[0].status = 'skipped';
  assert.equal(accepted(skipped),false);
  for (const mutate of [x=>{x.head='b'.repeat(40);},x=>{x.result.actual='webgl2';},x=>{x.result.samples.outsideLeft=[255];},x=>{x.result.samples.cornerHalf=[128];},x=>{x.errors=['page error'];}]) {
    const bad=structuredClone(good); mutate(bad); assert.equal(accepted(input(bad)),false);
  }
});

test('live recovery receipt is mandatory on both lanes and rejects inconsistent observations', () => {
  for(const api of ['webgpu','webgl2']){
    const row=requiredProbes('capability',api).find(r=>r.witnesses.some(w=>w.liveRecovery));
    assert.ok(row);
    const good=newDomainValue(row.witnesses[0],head,api);
    const input=value=>({suite:'capability',backend:api,head,tests:[{name:row.file+' > '+row.title,
      outcome:'expected',attempts:[{status:'passed',witnesses:[record('wg02-live-recovery',value)]}]}]});
    const accepted=x=>!inspectRequired(x).some(m=>m.title===row.title);
    assert.ok(accepted(input(good)),api);
    assert.equal(accepted({...input(good),tests:[]}),false);
    const skipped=input(good);skipped.tests[0].attempts[0].status='skipped';
    assert.equal(accepted(skipped),false);
    for(const mutate of [
      x=>{x.head='b'.repeat(40);},x=>{x.before.identity.actual='unknown';},
      x=>{x.before.paused=false;},x=>{x.disposed.detached=false;},
      x=>{x.disposed.canvasCount=1;},x=>{x.external.push('https://example.invalid');},
      ...(api==='webgpu'?[
        x=>{delete x.after;},x=>{x.before.identity.requestedDevice=false;},
        x=>{x.after.identity.device=x.before.identity.device;},x=>{x.after.identity.canvas=x.before.identity.canvas;},
        x=>{x.after.identity.view=99;},x=>{x.after.state.tick++;},x=>{x.after.aim.yaw++;},
        x=>{x.after.camera.position[0]++;},x=>{x.after.graphics.recovery.generation=0;},
        x=>{x.after.graphics.nodePresentedFrames=0;},x=>{x.after.graphics.recoveryCleanupFailure='error';},
        x=>{x.oldDetached=false;},x=>{x.resumed.state.tick=x.before.state.tick;},
        x=>{x.resumed.graphics.gpuFramesCompleted=0;},x=>{x.resumed.paused=true;},x=>{x.disposed.deviceLoss=null;}
      ]:[x=>{x.before.identity.requestedDeviceCount=1;},x=>{x.before.graphics.recovery={phase:'recovered'};}])
    ]){
      const bad=structuredClone(good);mutate(bad);
      assert.equal(accepted(input(bad)),false,api+' '+mutate.toString());
    }
  }
});

test('playable polar-night receipts require exact backend, actual frames and frozen gameplay', () => {
  for (const api of ['webgpu', 'webgl2']) {
    const row = requiredProbes('capability', api).find(r => r.file === 'wg04-playable-night.spec.mjs');
    const graphics = { backend: api, phase: 'ready', gpuFailure: null, gpuFramesCompleted: 2 };
    const good = { head, requested: api, actual: api, status: 'playable-night', light: 'aurora', quality: 'low',
      seed: 123, before: graphics, after: graphics, draws: 2, triangles: 10, airborneTick: 12, frozenTick: 15,
      pausedTick: 15, canvasRemoved: true, errors: [], external: [] };
    const accepted = value => !inspectRequired({ suite: 'capability', backend: api, head,
      tests: [{ name: row.file + ' > ' + row.title, outcome: 'expected',
        attempts: [{ status: 'passed', witnesses: [record('wg04-playable-night', value)] }] }] }).some(m => m.title === row.title);
    assert.ok(accepted(good));
    for (const bad of [{ ...good, head: 'b'.repeat(40) }, { ...good, actual: api === 'webgpu' ? 'webgl2' : 'webgpu' },
      { ...good, light: 'daylight' }, { ...good, draws: 0 }, { ...good, pausedTick: 16 },
      { ...good, canvasRemoved: false }, { ...good, after: { ...graphics, phase: 'lost' } },
      { ...good, errors: ['GPU error'] }, { ...good, external: ['https://example.invalid'] }])
      assert.equal(accepted(bad), false);
    if (api === 'webgpu') assert.equal(accepted({ ...good, after: { ...graphics, gpuFramesCompleted: 0 } }), false);
  }
});

test('live scene receipts are mandatory on both lanes and judged by their measurements', () => {
  for (const api of ['webgpu', 'webgl2']) for (const scene of ['night', 'lights']) {
    const row = requiredProbes('capability', api).find(r => r.witnesses.some(w => w.liveScene === scene)), w = row.witnesses[0];
    const good = newDomainValue(w, head, api);
    const input = value => ({ suite: 'capability', backend: api, head, tests: [{ name: row.file + ' > ' + row.title,
      outcome: 'expected', attempts: [{ status: 'passed', witnesses: [record(w.name, value)] }] }] });
    const accepted = x => !inspectRequired(x).some(m => m.title === row.title);
    assert.ok(accepted(input(good)), api + ' ' + scene);
    assert.equal(accepted({ ...input(good), tests: [] }), false);
    const skipped = input(good); skipped.tests[0].attempts[0].status = 'skipped';
    assert.equal(accepted(skipped), false);
    const paint = (frame, grey) => { frame.blocks = frame.blocks.map(() => [grey, grey, grey]); };
    for (const mutate of [
      x => { x.head = 'b'.repeat(40); }, x => { x.requested = 'other'; }, x => { x.frames.pop(); }, x => { x.frames.reverse(); },
      x => { x.errors.push('page error'); }, x => { x.external.push('https://example.invalid'); },
      x => { x.frames[1].api = 'other'; }, x => { x.frames[1].phase = 'lost'; }, x => { x.frames[1].pictures = 1; },
      x => { x.frames[1].errors.push('validation'); }, x => { x.frames[1].blocks.pop(); }, x => { x.frames[1].blocks[0][0] = null; },
      ...(scene === 'night' ? [
        x => paint(x.frames[3], 80), x => { x.frames[5].blocks[7] = [90, 20, 20]; }, x => { x.frames[1].marks = 10; },
        x => { x.frames[1].around[0] += 20; }, x => { x.frames[1].around.pop(); }, x => { x.frames[5].quality = 'medium'; },
      ] : [
        x => paint(x.frames[4], 22), x => paint(x.frames[5], 130), x => paint(x.frames[2], 160), x => { x.frames[1].light = 'aurora'; },
      ]),
    ]) {
      const bad = structuredClone(good); mutate(bad);
      assert.equal(accepted(input(bad)), false, api + ' ' + scene + ' ' + mutate.toString());
    }
  }
});

test('AR-01 mandatory compute receipt requires real native results and fails closed', () => {
  const row=requiredProbes('capability',backend).find(r=>r.witnesses.some(w=>w.ar01));
  assert.ok(row);
  assert.ok(!requiredProbes('capability','webgl2').some(r=>r.witnesses.some(w=>w.ar01)));
  const w=row.witnesses[0],good=newDomainValue(w,head,backend);
  const input=value=>({suite:'capability',backend,head,tests:[{name:row.file+' > '+row.title,
    outcome:'expected',attempts:[{status:'passed',witnesses:[record(w.name,value)]}]}]});
  const accepted=x=>!inspectRequired(x).some(m=>m.title===row.title);
  assert.ok(accepted(input(good)));
  assert.equal(accepted({...input(good),tests:[]}),false);
  const skipped=input(good); skipped.tests[0].attempts[0].status='skipped'; assert.equal(accepted(skipped),false);
  const duplicate=input(good); duplicate.tests[0].attempts[0].witnesses.push(record(w.name,good)); assert.equal(accepted(duplicate),false);
  for(const mutate of [
    x=>{x.head='b'.repeat(40);},x=>{x.result.actual='webgl2';},x=>{x.result.identity.adapter={vendor:'hardware'};},
    x=>{x.result.resident.replay.values[0]=0;},x=>{x.result.resident.alternate.values=x.result.resident.first.values;},x=>{x.result.resident.first.cursor.activeIndex=0;},x=>{x.result.resident.first.beforeRead.reservedBytes++;},x=>{x.result.schedule.afterRuns.submissions=6;},x=>{x.result.schedule.value=0;},x=>{x.result.schedule.order.reverse();},x=>{x.result.schedule.timing.samples=0;},x=>{x.result.schedule.timing.skipped=0;},x=>{x.result.schedule.afterRuns.reservedBytes++;},x=>{x.result.scheduleDisposed.resourceCount=1;},x=>{x.result.native[0]=0;},x=>{x.result.tsl[0]=0;},x=>{x.result.draw.indexed=[0,0,0,255];},
    x=>{x.result.draw.zeroInstances=[255,0,0,255];},x=>{delete x.result.draw;},
    x=>{x.result.afterDraw.reservedBytes=20;},x=>{x.result.afterLoss.resourceCount=1;},
    x=>{x.result.replacementDevice=false;},x=>{x.result.staleRejected=false;},
    x=>{x.result.fallbackCompute=true;},x=>{x.result.validation='invalid';},
    x=>{x.result.compilation.push({type:'error',message:'invalid'});},x=>{x.errors.push('page error');}
  ]) {const bad=structuredClone(good);mutate(bad);assert.equal(accepted(input(bad)),false,mutate.toString());}
});
