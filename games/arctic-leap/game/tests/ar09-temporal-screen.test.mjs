import { describe, expect, test } from 'vitest';
import { deflateSync } from 'node:zlib';
import { decodeScreenshot, pairMetrics, reversalMetrics } from '../e2e/ar09-temporal-screen.mjs';

function chunk(type,data) {
  const head=Buffer.alloc(8); head.writeUInt32BE(data.length); head.write(type,4);
  // Valid CRC-32, even though the original SHA-256 is the source identity.
  let crc=0xffffffff;
  for(const byte of Buffer.concat([head.subarray(4),data])) {
    crc^=byte; for(let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  const tail=Buffer.alloc(4); tail.writeUInt32BE((crc^0xffffffff)>>>0);
  return Buffer.concat([head,data,tail]);
}
function png(rows,type=2,w=2,h=2) {
  const header=Buffer.alloc(13); header.writeUInt32BE(w); header.writeUInt32BE(h,4);
  header[8]=8; header[9]=type;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(Buffer.from(rows))),chunk('IEND',Buffer.alloc(0))]);
}
const pixel=(n)=>({width:1,height:1,rgb:Uint8Array.of(n,n,n)});
describe('AR-09 original screenshot screening',()=>{
  test.each([
    [0,[4,5,6,7,8,9]],
    [1,[4,5,6,3,3,3]],
    [2,[3,3,3,3,3,3]],
    [3,[4,4,5,3,3,3]],
    [4,[3,3,3,3,3,3]],
  ])('decodes PNG filter %i',(filter,row)=>{
    const frame=decodeScreenshot(png([0,1,2,3,4,5,6,filter,...row]));
    const expected=[4,5,6,7,8,9];
    expect([...frame.rgb]).toEqual([1,2,3,4,5,6,...expected]);
  });
  test('accepts opaque RGBA and rejects transparency',()=>{
    expect([...decodeScreenshot(png([0,9,8,7,255],6,1,1)).rgb]).toEqual([9,8,7]);
    expect(()=>decodeScreenshot(png([0,9,8,7,254],6,1,1))).toThrow('nonopaque');
  });
  test('rejects truncated or oversized captures',()=>{
    const valid=png([0,9,8,7],2,1,1);
    expect(()=>decodeScreenshot(valid.subarray(0,-1))).toThrow();
    expect(()=>decodeScreenshot(png([0],2,100000,100000))).toThrow('unsupported');
  });
  test('identical images have zero variation',()=>{
    expect(pairMetrics(pixel(9),pixel(9))).toEqual({meanAbsoluteRgb:0,changedPixelFraction:0});
    expect(reversalMetrics(pixel(9),pixel(9),pixel(9)).meanReversalRgb).toBe(0);
  });
  test('reversal distinguishes monotonic and alternating signal',()=>{
    expect(pairMetrics(pixel(0),pixel(255))).toEqual({meanAbsoluteRgb:1,changedPixelFraction:1});
    expect(reversalMetrics(pixel(0),pixel(255),pixel(0)).meanReversalRgb).toBe(1);
    expect(reversalMetrics(pixel(0),pixel(50),pixel(100)).meanReversalRgb).toBe(0);
    expect(reversalMetrics(pixel(0),pixel(100),pixel(50)).meanReversalRgb).toBeCloseTo(50/255);
  });
  test('rejects dimensions that do not match',()=>{
    expect(()=>pairMetrics(pixel(0),{width:2,height:1,rgb:new Uint8Array(6)})).toThrow('dimensions');
  });
});
