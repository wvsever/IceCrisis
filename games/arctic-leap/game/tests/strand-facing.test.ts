import { Vector3 } from 'three';
import { expect,test } from 'vitest';
import { facingStrandPoint,facingStrandSide,STRAND_AXIS_FADE } from '../src/rendering/strand-facing';

test('view-facing width is perpendicular to view and chord, bounded across camera orbit',()=>{
  const chord=new Vector3(0,1,0);
  for(let i=0;i<360;i++){
    const t=i*Math.PI/180,eye=new Vector3(Math.cos(t),.4,Math.sin(t));
    const s=facingStrandSide(chord,eye);
    expect(s.length()).toBeCloseTo(1);
    expect(s.dot(chord)).toBeCloseTo(0);
    expect(s.dot(eye)).toBeCloseTo(0);
  }
  expect(facingStrandSide(chord,new Vector3(0,1,0)).length()).toBe(0);
  expect(facingStrandSide(chord,new Vector3(0,-1,0)).length()).toBe(0);
  expect(facingStrandSide(chord,new Vector3()).length()).toBe(0);
  expect(facingStrandSide(new Vector3(),new Vector3(1,0,0)).length()).toBe(0);
  const tiny=STRAND_AXIS_FADE/100;
  expect(facingStrandSide(chord,new Vector3(tiny,1,0)).length()).toBeCloseTo(.01,5);
});
test('both edges preserve the authored centerline and meet at the tapered tip',()=>{
  const root=new Vector3(.1,.2,.3),n=new Vector3(0,1,0),g=new Vector3(.03,.02,0);
  for(const eye of [new Vector3(1,0,0),new Vector3(0,0,1),new Vector3(-1,1,0)]){
    for(let i=0;i<=8;i++){
      const t=i/8,w=.00015;
      const a=facingStrandPoint(root,n,g,eye,t,-1,w),b=facingStrandPoint(root,n,g,eye,t,1,w);
      const expected=root.clone().addScaledVector(g,t).addScaledVector(n,g.length()*.5*t*(1-t));
      expect(a.clone().add(b).multiplyScalar(.5).distanceTo(expected)).toBeLessThan(1e-12);
      expect(a.distanceTo(b)).toBeLessThanOrEqual(2*w*(1-t)+1e-12);
      if(t===1)expect(a.distanceTo(b)).toBe(0);
    }
  }
});
