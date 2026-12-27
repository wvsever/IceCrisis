const test=require('node:test');
const assert=require('node:assert/strict');
const zlib=require('node:zlib');
const {crc,png}=require('./nonmodel.cjs');
const {decode,compare}=require('./scene_compare_pixels.cjs');
function chunk(kind,body){
  const k=Buffer.from(kind),n=Buffer.alloc(4),c=Buffer.alloc(4);
  n.writeUInt32BE(body.length);c.writeUInt32BE(crc(Buffer.concat([k,body])));
  return Buffer.concat([n,k,body,c]);
}
function image(pixel,extra=[]){
  const h=Buffer.alloc(13);h.writeUInt32BE(1,0);h.writeUInt32BE(1,4);h[8]=8;h[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h),
    ...extra,chunk('IDAT',zlib.deflateSync(Buffer.from([0,...pixel]))),chunk('IEND',Buffer.alloc(0))]);
}
test('Blender EXIF ignored only in render comparison, not candidate validation',()=>{
  const exif=chunk('eXIf',Buffer.from([73,73,42,0,8,0,0,0]));
  const offset=chunk('oFFs',Buffer.alloc(9));
  const a=image([10,20,30],[exif,offset]),b=image([15,20,30]);
  assert.throws(()=>png(a),/Unsupported PNG chunk/);
  assert.deepEqual(compare(decode(a),decode(a)),{changedPixels:0,meanAbsoluteChannelDelta:0,maxChannelDelta:0,totalPixels:1});
  assert.deepEqual(compare(decode(a),decode(b)),{changedPixels:1,meanAbsoluteChannelDelta:5/3,maxChannelDelta:5,totalPixels:1});
  assert.throws(()=>decode(image([10,20,30],[exif,exif])),/EXIF/);
  assert.throws(()=>decode(image([10,20,30],[offset,offset])),/offset/);
  assert.throws(()=>decode(image([10,20,30],[chunk('oFFs',Buffer.alloc(8))])),/offset/);
  assert.throws(()=>decode(image([10,20,30],[chunk('oFFs',Buffer.from([0,0,0,0,0,0,0,0,2]))])),/offset/);
  const bad=Buffer.from(exif);bad[bad.length-1]^=1;
  assert.throws(()=>decode(image([10,20,30],[bad])),/CRC/);
  assert.throws(()=>decode(image([10,20,30],[chunk('ZZZZ',Buffer.alloc(0))])),/Unsupported PNG chunk/);
  assert.throws(()=>decode(Buffer.concat([a,Buffer.from([0])])),/structure/);
});
