import { expect,test } from 'vitest';
import { animationSeed,buildAnimationPlan } from '../e2e/visual-capture-animation-plan';
import { selectAnimationProfile,QUALIFICATION_TICKS } from '../e2e/visual-capture-animation-profile';
import { generateCourse } from '../src/world/generate';

const full=()=>buildAnimationPlan(generateCourse(animationSeed('locomotion')),'locomotion');

test('both side-on profiles use the unchanged bounded replay and separate view identities',()=>{
  const plan=full();
  const witness=selectAnimationProfile(plan,'locomotion','locomotion-qualification');
  for(const [profile,view] of [['locomotion-side-left','left'],['locomotion-side-right','right']] as const){
    const side=selectAnimationProfile(plan,'locomotion',profile);
    expect(side).toMatchObject({profile,diagnosticView:view,cases:witness.cases,checkpoints:witness.checkpoints,tape:witness.tape,groups:witness.groups});
    expect(side.cases.map(c=>c.tick)).toEqual([...QUALIFICATION_TICKS]);
    expect(side.tape).toHaveLength(64);
  }
  expect(selectAnimationProfile(plan,'locomotion','full')).toEqual({...plan,profile:'full'});
});
test('rejects unknown profiles, wrong scenario and missing bounded checkpoints',()=>{
  const plan=full();
  expect(()=>selectAnimationProfile(plan,'locomotion','side')).toThrow('Unsupported');
  expect(()=>selectAnimationProfile({...plan,scenario:'catch'},'catch','locomotion-side-left')).toThrow('requires locomotion');
  expect(()=>selectAnimationProfile({...plan,cases:plan.cases.filter(c=>c.tick!==61)},'locomotion','locomotion-side-left')).toThrow('Missing');
});
