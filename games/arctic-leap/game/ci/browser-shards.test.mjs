import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,verify,selector} from './browser-shards.mjs';
const t=(file,title,project='')=>({file:'e2e/'+file+'.spec.ts',listFile:file+'.spec.ts',project,titles:Array.isArray(title)?title:[title]});
const prefix='crosses all ten floes, catches fish and falls in once, with ';
const fixtures=[
  t('playthrough',prefix+'the models of the game'),t('playthrough',prefix+'temporary shapes'),
  t('game','a jump and a splash with every effect stay within the drawing budget'),
  t('game','jump, miss, swim, climb out and jump again'),
  t('game','new game test'),t('new',['serial group','first']),t('new',['serial group','second']),
  t('other','new test'),t('third','new test')
];
test('deterministic partition covers every discovered test exactly once',()=>{
  const p=plan(fixtures);
  assert.deepEqual(p,plan([...fixtures].reverse()));
  const all=[...p.fixedCrossings,...p.regular.flat()];
  assert.equal(all.length,fixtures.length);
  assert.deepEqual(new Set(all.map(selector)),new Set(fixtures.map(selector)));
  assert.equal(p.fixedCrossings[0].titles[0],prefix+'the models of the game');
  assert.equal(p.fixedCrossings[1].titles[0],prefix+'temporary shapes');
  assert.ok(p.regular[1].some(t=>t.titles[0].startsWith('a jump and a splash')));
  assert.ok(p.regular.some(s=>s.filter(t=>t.file==='e2e/new.spec.ts').length===2));
});
test('selection verification rejects lost, extra and duplicated tests',()=>{
  const p=plan(fixtures);
  verify(p,[...p.regular[0]].reverse(),1);
  assert.throws(()=>verify(p,p.regular[0].slice(1),1));
  assert.throws(()=>verify(p,[...p.regular[0],p.regular[1][0]],1));
  assert.throws(()=>verify(p,[...p.regular[0],p.regular[0][0]],1));
});
test('invalid inventories fail closed',()=>{
  assert.throws(()=>plan(fixtures.slice(1)));
  assert.throws(()=>plan([...fixtures,fixtures[0]]));
  assert.throws(()=>selector(t('game','ambiguous › title')));
  assert.equal(selector(t('other',['suite','test'],'chromium')),'[chromium] › other.spec.ts › suite › test');
});

test('selectors use the Playwright root, not the invocation directory',()=>{
  const item=t('game','test');
  assert.equal(selector(item),'game.spec.ts › test');
  assert.equal(selector({...item,listFile:'e2e/game.spec.ts'}),'e2e/game.spec.ts › test');
  assert.throws(()=>selector({...item,listFile:'../game.spec.ts'}));
  assert.throws(()=>selector({...item,listFile:'other.spec.ts'}));
});
