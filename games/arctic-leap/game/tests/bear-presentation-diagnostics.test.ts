import { describe, expect, test } from 'vitest';
import { reviewComponents, REVIEW_ABLATIONS, reviewPatchStatistics } from '../src/rendering/bear-presentation-diagnostics';

describe('PB-10 controlled lighting diagnostics', () => {
  test('isolates each light input', () => {
    expect(reviewComponents('dry')).toEqual({ direct:true, sky:true, bounce:true });
    expect(REVIEW_ABLATIONS.map(reviewComponents)).toEqual([
      {direct:false, sky:true, bounce:true}, {direct:true, sky:false, bounce:true},
      {direct:true, sky:false, bounce:false}, {direct:false, sky:true, bounce:false},
      {direct:false, sky:false, bounce:true},
    ]);
    expect(reviewComponents('no-bounce')).toEqual({direct:true, sky:true, bounce:false});
  });
  test('summarizes only the declared patches of complete display frames', () => {
    const pixels = new Uint8Array(640 * 360 * 4);
    for(let i=0;i<pixels.length;i+=4) { pixels[i]=100; pixels[i+1]=150; pixels[i+2]=200; pixels[i+3]=255; }
    const result = reviewPatchStatistics(pixels,640,360);
    expect(result.map(p => p.sampleCount)).toEqual([300,1440]);
    for(const p of result) {
      expect(p.rgbMean).toEqual([100,150,200]);
      expect(p.lumaMean).toBeCloseTo(142.98, 8);
      expect(p.lumaP10).toBeCloseTo(p.lumaP90, 8);
      expect(p.whiteEndpoint).toBe(0);
    }
    pixels[(133*640+245)*4]=255;
    expect(reviewPatchStatistics(pixels,640,360).map(p=>p.whiteEndpoint)).toEqual([1,0]);
    expect(()=>reviewPatchStatistics(pixels.subarray(0,20),640,360)).toThrow('dimensions');
  });
});
