import test from 'node:test';
import assert from 'node:assert/strict';
import { readBoundedRequest, main, MAX_REQUEST_BYTES } from './visual-capture-cli.mjs';
function chunks(bytes, size = 7) {
  let index = 0;
  return (buffer, offset, length) => {
    const n = Math.min(size, length, bytes.length-index);
    bytes.copy(buffer, offset, index, index+n);
    index += n;
    return n;
  };
}
test('reads fragmented UTF-8 bytes and bounded exact-size JSON', () => {
  const bytes = Buffer.from(JSON.stringify({value:'frost'}));
  assert.deepEqual(readBoundedRequest(chunks(bytes)), {value:'frost'});
  assert.equal(readBoundedRequest(chunks(Buffer.from('"'+ 'a'.repeat(MAX_REQUEST_BYTES-2)+'"'))).length, MAX_REQUEST_BYTES-2);
});
test('rejects oversize, invalid UTF-8 and invalid JSON', () => {
  for (const bytes of [Buffer.alloc(MAX_REQUEST_BYTES+1, 32), Buffer.from([0xff]), Buffer.from('{')]) {
    assert.throws(() => readBoundedRequest(chunks(bytes)));
  }
});
test('requires one immutable trusted main argument and forwards only parsed request', () => {
  const sha='a'.repeat(40), body={operation:'visual.capture'};
  const read=()=>chunks(Buffer.from(JSON.stringify(body)));
  for (const args of [[],['main'],[sha,sha],[sha+'\n']]) assert.throws(()=>main(args,read()));
  assert.deepEqual(main([sha],read(),(request,commit)=>({request,commit})),{request:body,commit:sha});
});
