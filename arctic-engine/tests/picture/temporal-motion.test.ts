import { expect, test } from 'vitest';
import { Matrix4, OrthographicCamera, PerspectiveCamera, Vector3, Vector4, WebGPUCoordinateSystem } from 'three';
import { MAX_TEMPORAL_SURFACE_ID, rasterMotion, temporalSurfaceMatch } from '../../picture/temporal-motion.ts';

const coverage = {surfaceId:7,tracked:1,reactive:0.25};
function cameraProjection(camera: PerspectiveCamera | OrthographicCamera) {
  camera.coordinateSystem=WebGPUCoordinateSystem;
  camera.updateProjectionMatrix();
  return camera;
}

test('motion includes arbitrary previous vertex deformation and camera projection in native UV',()=>{
  const camera=cameraProjection(new PerspectiveCamera(55,1.5,0.1,100));
  const previous=new Vector3(-0.2,0.1,-3);
  const clip=new Vector4(previous.x,previous.y,previous.z,1).applyMatrix4(camera.projectionMatrix);
  const projected=previous.clone().project(camera);
  const r=rasterMotion([0.6,0.4],[clip.x,clip.y,clip.z,clip.w],camera.projectionMatrixInverse,coverage);
  expect(r.valid).toBe(1);
  expect(r.previousUV[0]).toBeCloseTo(projected.x*0.5+0.5,12);
  expect(r.previousUV[1]).toBeCloseTo(0.5-projected.y*0.5,12);
  expect(r.velocity[0]).toBeCloseTo(0.6-r.previousUV[0],12);
  expect(r.velocity[1]).toBeCloseTo(0.4-r.previousUV[1],12);
  expect(r.expectedPreviousDepth).toBeCloseTo(3,10);
  expect(r.surfaceId).toBe(7);
  expect(r.reactive).toBe(0.25);
});

test('orthographic depth is reconstructed in metres, not device depth or clip w',()=>{
  const camera=cameraProjection(new OrthographicCamera(-1,1,1,-1,1,5));
  const r=rasterMotion([0.5,0.5],[0,0,0.5,1],camera.projectionMatrixInverse,coverage);
  expect(r.expectedPreviousDepth).toBeCloseTo(3);
  expect(r.velocity).toEqual([0,0]);
});

test('unknown, new, offscreen and invalid coverage reject with fully reactive defaults',()=>{
  const camera=cameraProjection(new OrthographicCamera(-1,1,1,-1,1,5));
  const inv=camera.projectionMatrixInverse;
  const reject={previousUV:[0,0],velocity:[0,0],expectedPreviousDepth:0,valid:0,surfaceId:0,reactive:1};
  for(const c of [{...coverage,tracked:0},{...coverage,surfaceId:0},{...coverage,surfaceId:1.5},
    {...coverage,surfaceId:MAX_TEMPORAL_SURFACE_ID+1},{...coverage,reactive:NaN}])
    expect(rasterMotion([0.5,0.5],[0,0,0.5,1],inv,c)).toEqual(reject);
  for(const clip of [[2,0,0.5,1],[0,0,1,1],[0,0,0.5,-1],[0,0,0.5,0],[NaN,0,0.5,1]] as const)
    expect(rasterMotion([0.5,0.5],clip,inv,coverage)).toEqual(reject);
  expect(rasterMotion([0.5,0.5],[0,0,0.5,1],new Matrix4().makeScale(1,1,0),coverage)).toEqual(reject);
});

test('only exact nonzero float32 identities match; depth similarity is not identity',()=>{
  expect(temporalSurfaceMatch(42,42)).toBe(1);
  expect(temporalSurfaceMatch(MAX_TEMPORAL_SURFACE_ID,MAX_TEMPORAL_SURFACE_ID)).toBe(1);
  for(const [a,b] of [[0,0],[42,43],[1.5,1.5],[NaN,NaN],[MAX_TEMPORAL_SURFACE_ID+1,MAX_TEMPORAL_SURFACE_ID+1]] as const)
    expect(temporalSurfaceMatch(a,b)).toBe(0);
});
