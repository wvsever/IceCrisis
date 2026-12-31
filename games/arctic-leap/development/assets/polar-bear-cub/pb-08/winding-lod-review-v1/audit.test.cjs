'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {alignment}=require('./audit.cjs');
const a=[0,0,0],b=[1,0,0],c=[0,1,0],n=[0,0,1];
test('outward and inverted indices',()=>{
  assert.equal(alignment(a,b,c,n,n,n),1);
  assert.equal(alignment(a,c,b,n,n,n),-1);
});
test('reject degenerate or tangent orientation',()=>{
  assert.throws(()=>alignment(a,a,c,n,n,n),/Degenerate/);
  assert.throws(()=>alignment(a,b,c,[1,0,0],[1,0,0],[1,0,0]),/Ambiguous/);
});
