import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { wetClumpOffset, wetSpring, WET_FUR } from '../../creatures/fur-wet-response.ts';

type State = [number, number];
function advance(state: State, seconds: number, wet: number): State {
  const [a,b,c,d] = wetSpring(seconds, wet);
  return [a*state[0]+b*state[1], c*state[0]+d*state[1]];
}

test('dry transition retains the existing exact spring and zero time is identity', () => {
  const dt = 1/60, e = Math.exp(-5*dt), c = Math.cos(13*dt), s = Math.sin(13*dt);
  expect(wetSpring(dt,0)).toEqual([e*(c+5/13*s),e*s/13,-e*(13+25/13)*s,e*(c-5/13*s)]);
  for (const wet of [0,.5,1]) expect(advance([.2,-.4],0,wet)).toEqual([.2,-.4]);
});

test('constant-moisture transitions compose across render rates', () => {
  for (const wet of [0,.25,.5,1]) {
    const expected = advance([.3,-.6],.1,wet);
    let s: State = [.3,-.6];
    for(let i=0;i<6;i++) s=advance(s,1/60,wet);
    expect(s[0]).toBeCloseTo(expected[0],12);
    expect(s[1]).toBeCloseTo(expected[1],12);
  }
});

test('fixed moisture is dissipative and fully wet settles', () => {
  for (const wet of [0,.5,1]) {
    const w=13*(1-.28*wet), k=5+3*wet, energy=(s:State)=>s[1]**2+(w*w+k*k)*s[0]**2;
    let s: State=[.3,1];
    for(let i=0;i<300;i++) { const next=advance(s,1/60,wet); expect(energy(next)).toBeLessThanOrEqual(energy(s)+1e-12); s=next; }
    expect(energy(s)).toBeLessThan(1e-12);
  }
});

test('authored cohesion bounds tip attraction without changing the dry groom', () => {
  const dry=new Vector3(0,1,0), target=new Vector3(2,1,0);
  expect(wetClumpOffset(dry,target,0).length()).toBe(0);
  expect(wetClumpOffset(dry,target,.25).x).toBeCloseTo(.275);
  expect(wetClumpOffset(dry,target,1).length()).toBeCloseTo(WET_FUR.maxOffset);
  expect(dry.toArray()).toEqual([0,1,0]);
  expect(target.toArray()).toEqual([2,1,0]);
});
