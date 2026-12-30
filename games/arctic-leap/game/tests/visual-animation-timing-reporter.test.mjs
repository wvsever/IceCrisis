import { expect,test } from 'vitest';
import { stepBucket,recordApiStep } from '../e2e/visual-animation-timing-reporter.mjs';

test('classifies screenshot and browser calls without retaining argument contents',()=>{
  expect(stepBucket('page.screenshot')).toBe('screenshot');
  expect(stepBucket('page.evaluateHandle')).toBe('evaluate');
  expect(stepBucket('page.waitForFunction')).toBe('wait-for-function');
  expect(stepBucket('browserContext.close')).toBe('browser-lifecycle');
  expect(stepBucket('apiRequestContext.get')).toBe('http');
  expect(stepBucket('locator.click("#secret")')).toBe('other-api');
});
test('counts completed and failed API steps while ignoring nested assertion categories',()=>{
  const buckets={};
  recordApiStep(buckets,{category:'pw:api',title:'page.screenshot',duration:100});
  recordApiStep(buckets,{category:'pw:api',title:'page.screenshot',duration:250,error:{message:'failure'}});
  recordApiStep(buckets,{category:'expect',title:'expect',duration:1000});
  recordApiStep(buckets,{category:'pw:api',title:'page.evaluate',duration:-1});
  expect(buckets).toEqual({screenshot:{count:2,totalMs:350,maxMs:250,failed:1}});
});
