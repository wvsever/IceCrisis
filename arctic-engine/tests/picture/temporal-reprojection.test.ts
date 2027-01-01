import { expect, test } from 'vitest';
import { Matrix4, PerspectiveCamera, Vector3, WebGPUCoordinateSystem } from 'three';
import { nativeClipMatrix, clipReprojection, reprojectStatic } from '../../picture/temporal-reprojection.ts';
import { jitteredProjection } from '../../picture/temporal-sequence.ts';

test('identity preserves static UV and depth, with zero velocity', () => {
  const r=reprojectStatic([0.25,0.75],0.5,new Matrix4())!;
  expect(r.previousUV).toEqual([0.25,0.75]);
  expect(r.velocity).toEqual([0,0]);
  expect(r.previousDepth).toBe(0.5);
});

test('native perspective camera reprojection matches independent world projection', () => {
  const current=new PerspectiveCamera(55,16/9,0.1,100), previous=current.clone();
  for(const camera of [current,previous]) {
    camera.coordinateSystem=WebGPUCoordinateSystem;
    camera.updateProjectionMatrix();
  }
  current.position.set(1,1,5); current.lookAt(0,0,0); current.updateMatrixWorld(true);
  previous.position.set(0,1.3,5); previous.lookAt(0,0,0); previous.updateMatrixWorld(true);
  const a=nativeClipMatrix(current)!, b=nativeClipMatrix(previous)!;
  const transform=clipReprojection(a,b)!;
  for(const point of [new Vector3(0,0,0),new Vector3(0.3,-0.4,-1)]) {
    const now=point.clone().project(current), before=point.clone().project(previous);
    const uv=[now.x*0.5+0.5,0.5-now.y*0.5] as const;
    const r=reprojectStatic(uv,now.z,transform)!;
    expect(r.previousUV[0]).toBeCloseTo(before.x*0.5+0.5,10);
    expect(r.previousUV[1]).toBeCloseTo(0.5-before.y*0.5,10);
    expect(r.previousDepth).toBeCloseTo(before.z,10);
    expect(uv[0]-r.velocity[0]).toBeCloseTo(r.previousUV[0],10);
    expect(uv[1]-r.velocity[1]).toBeCloseTo(r.previousUV[1],10);
  }
  expect(nativeClipMatrix(new PerspectiveCamera())).toBeNull();
});

test('jitter difference uses native pixel dimensions and top-left UV sign', () => {
  const a=new Matrix4(), b=jitteredProjection(a,[0.25,-0.25],100,200);
  const r=reprojectStatic([0.5,0.5],0.5,clipReprojection(a,b)!)!;
  expect(r.velocity[0]).toBeCloseTo(-0.25/100,12);
  expect(r.velocity[1]).toBeCloseTo(-0.25/200,12);
  expect(a.equals(new Matrix4())).toBe(true);
});

test('invalid current depth, out-of-bounds history and behind-camera candidates reject', () => {
  const identity=new Matrix4();
  expect(reprojectStatic([0.5,0.5],1,identity)).toBeNull();
  expect(reprojectStatic([0.5,0.5],-0.1,identity)).toBeNull();
  expect(reprojectStatic([1,0.5],0.5,identity)).toBeNull();
  expect(reprojectStatic([0.5,0.5],NaN,identity)).toBeNull();
  expect(reprojectStatic([0.5,0.5],0.5,new Matrix4().makeTranslation(2,0,0))).toBeNull();
  expect(reprojectStatic([0.5,0.5],0.5,new Matrix4().makeTranslation(0,0,1))).toBeNull();
  const behind=new Matrix4(); behind.elements[15]=-1;
  expect(reprojectStatic([0.5,0.5],0.5,behind)).toBeNull();
  const tiny=new Matrix4(); tiny.elements[15]=1e-8;
  expect(reprojectStatic([0.5,0.5],0.5,tiny)).toBeNull();
  const nonfinite=new Matrix4(); nonfinite.elements[0]=NaN;
  expect(clipReprojection(identity,nonfinite)).toBeNull();
  expect(clipReprojection(new Matrix4().makeScale(0,1,1),identity)).toBeNull();
});
