import { expect, test } from 'vitest';
import { Object3D } from 'three';
import { sampleAnimationFrame } from '../src/rendering/animation-evidence';
import { dryCoat } from '../../../../arctic-engine/creatures/fur-weather.ts';
import { requireAnimationFrame, summarizeAnimationFrames } from '../e2e/visual-capture-animation-observations';
import type { BearAnimationSnapshot } from '../src/rendering/animation';

function sample() {
  const model=new Object3D(), paw=new Object3D();
  paw.name='pawL'; paw.position.set(1,2,3); model.add(paw);
  const animation: BearAnimationSnapshot = { mode:'ice',flight:0,landed:Infinity,snap:Infinity,bitten:false,bites:false,
    stride:0,catchTime:0,sampledTime:0,arrival:Infinity,clips:{clips:
      ['idle','walk','run','crouch','launch','airborne','catch','land','swim','climb'].map(name=>({name,duration:1,time:0,weight:name==='idle'?1:0}))}};
  const frame=sampleAnimationFrame(model,animation,0,0,0,{...dryCoat(),wet:0.5},
    {id:0,pose:{x:1,z:2,yaw:0,cos:1,sin:0}});
  return {frame,paw,animation};
}
test('observes resolved rig coordinates and explicit missing landmarks without retaining live objects',()=>{
  const {frame,paw,animation}=sample();
  const observed=frame.joints.find(j=>j.name==='paw.L')!;
  expect(observed.world).toEqual([1,2,3]);
  expect(observed.floeLocal).toEqual({x:0,z:1});
  paw.position.set(9,9,9); animation.clips.clips[0]!.weight=0;
  expect(observed.world).toEqual([1,2,3]);
  expect(requireAnimationFrame(frame,0,'ice')).toBe(frame);
  expect(summarizeAnimationFrames([frame])).toMatchObject({observedClips:['idle'],shakeTicks:[],maxObservedWetness:0.5});
  expect(summarizeAnimationFrames([frame]).missingLandmarks).toContain('paw.R');
});
test('rejects missing, stale or invalid observed animation and reports actual shake phase',()=>{
  const {frame}=sample();
  expect(()=>requireAnimationFrame(null,0,'ice')).toThrow('Missing');
  expect(()=>requireAnimationFrame(frame,1,'ice')).toThrow('Missing');
  const invalid=structuredClone(frame); invalid.clips[0]!.weight=0.1;
  expect(()=>requireAnimationFrame(invalid,0,'ice')).toThrow('clip blend');
  const active={...frame,shakePhase:0.2};
  expect(summarizeAnimationFrames([active]).shakeTicks).toEqual([0]);
});
