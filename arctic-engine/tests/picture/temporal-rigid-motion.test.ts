import { expect, test } from 'vitest';
import { Matrix4, PerspectiveCamera, Vector3, WebGPUCoordinateSystem } from 'three';
import { nativeClipMatrix, reprojectStatic } from '../../picture/temporal-reprojection.ts';
import { rigidClipReprojection, RigidMotionHistory } from '../../picture/temporal-rigid-motion.ts';
import { TemporalSequence } from '../../picture/temporal-sequence.ts';

const identity=()=>new Matrix4();
const translation=(x:number)=>new Matrix4().makeTranslation(x,0,0);

test('rigid reprojection combines changing camera and object transforms',()=>{
  const a=new PerspectiveCamera(55,1,0.1,100), b=a.clone();
  for(const c of [a,b]) { c.coordinateSystem=WebGPUCoordinateSystem; c.updateProjectionMatrix(); }
  a.position.set(1,1,5); a.lookAt(0,0,0); a.updateMatrixWorld(true);
  b.position.set(-1,1,6); b.lookAt(0,0,0); b.updateMatrixWorld(true);
  const current=new Matrix4().makeRotationY(0.5).setPosition(0.5,0,0);
  const previous=new Matrix4().makeRotationY(-0.2).setPosition(-0.5,0,0);
  const local=new Vector3(0.2,0.3,0.1);
  const now=local.clone().applyMatrix4(current).project(a), before=local.clone().applyMatrix4(previous).project(b);
  const transform=rigidClipReprojection(nativeClipMatrix(a)!,current,nativeClipMatrix(b)!,previous)!;
  const r=reprojectStatic([0.5+0.5*now.x,0.5-0.5*now.y],now.z,transform)!;
  expect(r.previousUV[0]).toBeCloseTo(0.5+0.5*before.x,10);
  expect(r.previousUV[1]).toBeCloseTo(0.5-0.5*before.y,10);
  expect(r.previousDepth).toBeCloseTo(before.z,10);
});

test('exact preceding committed snapshot is copied and used once',()=>{
  const sequence=new TemporalSequence(), history=new RigidMotionHistory(sequence);
  const a=sequence.begin(), previous=translation(-0.25);
  expect(history.stage(a,identity(),previous)).toBeNull();
  previous.makeTranslation(99,0,0);
  expect(sequence.complete(a)).toBe(true);
  const b=sequence.begin();
  const transform=history.stage(b,identity(),translation(0.25))!;
  expect(reprojectStatic([0.5,0.5],0.5,transform)?.previousUV).toEqual([0.25,0.5]);
  expect(()=>history.stage(b,identity(),identity())).toThrow('Duplicate');
  expect(history.stage({...b},identity(),identity())).toBeNull();
});

test('uncommitted, failed, reset and missing predecessors cannot seed history',()=>{
  const sequence=new TemporalSequence(), history=new RigidMotionHistory(sequence);
  const a=sequence.begin(), b=sequence.begin();
  expect(history.stage(a,identity(),identity())).toBeNull();
  expect(history.stage(b,identity(),identity())).toBeNull();
  sequence.complete(b);
  expect(history.stage(b,identity(),identity())).toBeNull();
  sequence.abort(a);
  expect(history.retainedSnapshots).toBe(0);
  expect(history.stage(a,identity(),identity())).toBeNull();
  const c=sequence.begin();
  expect(history.stage(c,identity(),identity())).toBeNull();
  sequence.complete(c);
  sequence.invalidate('camera-cut');
  const d=sequence.begin();
  expect(history.stage(d,identity(),identity())).toBeNull();
  sequence.complete(d);
  const omitted=sequence.begin(); sequence.complete(omitted);
  const e=sequence.begin();
  expect(history.stage(e,identity(),identity())).toBeNull();
});

test('singular matrices reject and sequential snapshot storage remains bounded',()=>{
  const sequence=new TemporalSequence(), history=new RigidMotionHistory(sequence);
  const first=sequence.begin();
  expect(history.stage(first,identity(),new Matrix4().makeScale(0,1,1))).toBeNull();
  sequence.complete(first);
  for(let i=0;i<32;i++) {
    const ticket=sequence.begin();
    const transform=history.stage(ticket,identity(),translation(i/100));
    expect(!!transform).toBe(i>0);
    sequence.complete(ticket);
    expect(history.retainedSnapshots).toBeLessThanOrEqual(2);
  }
  sequence.invalidate('disposed');
  expect(history.retainedSnapshots).toBe(0);
});
