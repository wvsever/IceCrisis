import { describe, expect, it } from 'vitest';
import { analyzeCapturedMotion, type MotionCapture } from '../e2e/visual-capture-motion';
import { DT } from '../src/simulation/constants';
import { floePose, toWorld, type Course } from '../src/simulation/course';
import type { BearPoseFrame } from '../src/rendering/diagnostic-bear-pose';
import type { AnimationFrame } from '../src/rendering/animation-evidence';
import type { CameraFrame } from '../src/camera/evidence';

const course:Course={seed:1,fish:[],floes:[{id:0,model:'ice-floe-a',anchor:{x:1,z:2},heading:0.3,
  driftX:{amplitude:2,rate:2,phase:0},driftZ:{amplitude:1,rate:3,phase:0},turn:{amplitude:0.8,rate:1,phase:0}}]};
const projection={ndc:[0,0,0] as [number,number,number],inFrustum:true,depth:1};
function frame(tick:number, slide=0):MotionCapture {
  const time=tick*DT,p=toWorld(floePose(course.floes[0]!,time),slide,0.2);
  const pose:BearPoseFrame={mode:'metrics',overlaySegments:0,
    joints:[{name:'root',parent:null,world:[p.x,1,p.z],local:[0,0,0],rotation:[0,0,0,1],projection}],
    limbs:['fore-L','fore-R','hind-L','hind-R'].map(id=>({id,jointNames:['root'],upperMetres:0.3,lowerMetres:0.2,flexionDegrees:20,pawDegrees:90})),
    clips:[{name:'idle',duration:1,time,weight:1},{name:'walk',duration:1,time,weight:0}],
    pawContacts:['fingers.L','fingers.R','toes.L','toes.R'].map(joint=>({joint,supported:true,x:p.x,z:p.z,soleY:0.5,supportY:0.5,clearanceMetres:0,shade:0.6}))};
  const animation={tick,time,mode:'ice',supportFloe:0} as AnimationFrame;
  const camera={tick,mode:'ice',diagnostic:{pose}} as CameraFrame;
  return {id:'tick-'+tick,tick,sha256:String(tick%10).repeat(64),frame:{camera,animation}};
}
describe('consecutive motion screening',()=>{
  it('does not count drifting and rotating ice as sliding and handles quaternion sign',()=>{
    const a=frame(1),b=frame(2);
    b.frame.camera!.diagnostic!.pose!.joints[0]!.rotation=[0,0,0,-1];
    const report=analyzeCapturedMotion([a,b],course);
    expect(report.indicators).toMatchObject({slidingCandidates:0,comparableContactPairs:4,jointDiscontinuities:0,segmentChanges:0});
    expect(report.pairs[0]!.pawContacts[0]!.slideMetres).toBeCloseTo(0,9);
    expect(report.pairs[0]!.from.sha256).toBe(a.sha256);
    expect(report).toEqual(analyzeCapturedMotion([a,b],course));
  });
  it('screens actual relative slip, length change, local joint jump and blend transition',()=>{
    const a=frame(1),b=frame(2,0.04),pose=b.frame.camera!.diagnostic!.pose!;
    pose.joints[0]!.local=[0.1,0,0]; pose.limbs[0]!.upperMetres=0.35;
    pose.clips[0]!.weight=0.4;pose.clips[1]!.weight=0.6;
    const report=analyzeCapturedMotion([a,b],course);
    expect(report.indicators).toMatchObject({slidingCandidates:4,segmentChanges:1,jointDiscontinuities:1,blendChanges:1});
  });
  it('skips sparse and irregular render time, and rejects conflicting duplicates',()=>{
    expect(analyzeCapturedMotion([frame(1),frame(3)],course).status).toBe('insufficient-consecutive-evidence');
    const a=frame(1),b=frame(2);b.frame.animation!.time=DT;
    expect(analyzeCapturedMotion([a,b],course).skipped[0]!.reason).toBe('render-time-gap');
    const duplicate=structuredClone(a);duplicate.id='second';
    expect(analyzeCapturedMotion([a,duplicate],course).duplicateTicks).toHaveLength(1);
    duplicate.frame.camera!.diagnostic!.pose!.joints[0]!.local[0]=1;
    expect(()=>analyzeCapturedMotion([a,duplicate],course)).toThrow('Conflicting same-tick');
  });
  it('groups different camera projections without duplicating motion or accepting altered measurements',()=>{
    const a=frame(1), b=frame(2);
    a.frame.camera!.diagnostic!.view='front';
    const side=structuredClone(a); side.id='side'; side.sha256='f'.repeat(64);
    side.frame.camera!.diagnostic!.view='left';
    side.frame.camera!.diagnostic!.pose!.joints[0]!.projection.ndc=[0.1,0,0];
    const report=analyzeCapturedMotion([a,side,b],course);
    expect(report.distinctTicks).toBe(2);
    expect(report.pairs).toHaveLength(1);
    expect(report.duplicateTicks[0]).toMatchObject({id:'side',sha256:side.sha256,retainedSha256:a.sha256});
    const repeated=structuredClone(side);repeated.id='repeat';
    repeated.frame.camera!.diagnostic!.pose!.joints[0]!.projection.ndc=[0.2,0,0];
    expect(()=>analyzeCapturedMotion([a,side,repeated,b],course)).toThrow('Conflicting same-tick');
    side.frame.camera!.diagnostic!.pose!.pawContacts[0]!.shade=0.1;
    expect(()=>analyzeCapturedMotion([a,side,b],course)).toThrow('Conflicting same-tick');
  });
  it('does not screen swing or unsupported contact',()=>{
    const a=frame(1),b=frame(2,0.1);
    for(const paw of b.frame.camera!.diagnostic!.pose!.pawContacts) paw.clearanceMetres=0.1;
    expect(analyzeCapturedMotion([a,b],course).indicators.comparableContactPairs).toBe(0);
  });
});
