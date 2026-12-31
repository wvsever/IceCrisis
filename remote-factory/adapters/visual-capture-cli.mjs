// Trusted-process bridge for REF-02. This is not a request admission endpoint.
import { readSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolveCapture } from './visual-capture.mjs';

export const MAX_REQUEST_BYTES = 8192;
export function readBoundedRequest(read = (buffer, offset, length) => readSync(0, buffer, offset, length, null)) {
  const buffer = Buffer.alloc(MAX_REQUEST_BYTES + 1);
  let length = 0;
  while (length < buffer.length) {
    const n = read(buffer, length, buffer.length - length);
    if (!Number.isInteger(n) || n < 0 || n > buffer.length - length) throw Error('invalid request read');
    if (!n) break;
    length += n;
  }
  if (length > MAX_REQUEST_BYTES) throw Error('validated request exceeds byte limit');
  return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(buffer.subarray(0,length)));
}

export function main(args, read, resolve = resolveCapture) {
  if (args.length !== 1 || !/^[0-9a-f]{40}$/.test(args[0])) throw Error('one pinned trusted main SHA required');
  // Caller MUST run REF-01 validate_request on raw bytes before this subprocess.
  // Never run this bridge directly on an untrusted request branch.
  const request = readBoundedRequest(read);
  return resolve(request, args[0]);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    process.stdout.write(JSON.stringify(main(process.argv.slice(2))) + '\n');
  } catch (error) {
    // git errors can include internal paths and large stderr; keep failures bounded.
    process.stderr.write(JSON.stringify({code:'FROST_RESOLUTION_FAILED',message:String(error.message).slice(0,512)}) + '\n');
    process.exitCode = 1;
  }
}
