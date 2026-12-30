import { expect,test } from 'vitest';
import type { AnimationFrame } from '../src/rendering/animation-evidence';
import { movementIntervals } from '../e2e/visual-capture-animation-metrics';

function frame(tick:number,x:number,local:number,support:number|null=0):AnimationFrame {
  return {schema:1,tick,time:tick/60,mode:support===null?'swim':'ice',
    clips:[{name:'idle',duration:1,time:0,weight:1}],stride:0,sampledTime:tick/60,shakePhase:0,
    coat:{time:tick/60,mode:'ice',wet:0,line:0,snow:0,coatSnow:0},supportFloe:support,
    joints:[{name:'paw.L',world:[x,0,0],floeLocal:support===null?null:{x:local,z:0}},
      {name:'upperarm.L',world:[x,2,0],floeLocal:null},{name:'forearm.L',world:[x,1,0],floeLocal:null}]};
}
function pair(a:AnimationFrame,b:AnimationFrame){
  return movementIntervals([{id:'a',frame:a},{id:'b',frame:b}],[{id:'g',frames:['a','b']}])[0]!.intervals[0]!;
}
test('drifting floe movement is not paw-origin sliding relative to ice',()=>{
  const result=pair(frame(1,0,0),frame(2,0.1,0));
  expect(result.consecutive).toBe(true);
  expect(result.pawMotion[0]!.floeRelativeHorizontalM).toBe(0);
  expect(result.joints[0]!.worldSpeedMps).toBeCloseTo(6);
  expect(result.articulation[0]!.fromRad).toBeCloseTo(Math.PI);
  expect(result.articulation[0]!.deltaRad).toBeCloseTo(0);
  expect(result.pawMotion[1]!.floeRelativeHorizontalM).toBeNull();
});
test('reports relative movement but suppresses instantaneous rates for sampled gaps',()=>{
  const result=pair(frame(1,0,0),frame(5,0.2,0.1));
  expect(result.consecutive).toBe(false);
  expect(result.pawMotion[0]!.floeRelativeHorizontalM).toBeCloseTo(0.1);
  expect(result.pawMotion[0]!.floeRelativeSpeedMps).toBeNull();
  expect(result.articulation[0]!.angularSpeedRadPerSec).toBeNull();
});
test('does not compare paw sliding across support changes or water',()=>{
  expect(pair(frame(1,0,0),frame(2,1,1,1)).pawMotion[0]!.floeRelativeHorizontalM).toBeNull();
  expect(pair(frame(1,0,0),frame(2,1,1,null)).pawMotion[0]!.floeRelativeHorizontalM).toBeNull();
});
test('reports actual bend and clip blend changes and rejects incomplete groups',()=>{
  const a=frame(1,0,0),b=frame(2,0,0);
  b.joints[0]!.world=[1,1,0];
  b.clips=[{name:'walk',duration:1,time:0,weight:1}];
  const result=pair(a,b);
  expect(result.articulation[0]!.toRad).toBeCloseTo(Math.PI/2);
  expect(result.clipBlendL1).toBe(2);
  expect(()=>movementIntervals([{id:'a',frame:a}],[{id:'g',frames:['missing']}])).toThrow('Unknown');
});
