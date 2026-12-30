import { createHash } from 'node:crypto';
const digest = value => createHash('sha256').update(value).digest('hex');
const check = (condition, message) => { if (!condition) throw Error('VPT served build: ' + message); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

export function servedPath(raw, origin, type) {
  const url = new URL(raw);
  check(url.origin === origin && !url.username && !url.password && !url.hash, 'external or invalid URL');
  if (type === 'document') {
    check(url.pathname === '/', 'unexpected document navigation');
    return 'index.html';
  }
  check(!url.search && /^\/[a-zA-Z0-9_.\/-]+$/.test(url.pathname) &&
    url.pathname.slice(1).split('/').every(part => part && part !== '.' && part !== '..'), 'noncanonical resource URL');
  return url.pathname.slice(1);
}
export function verifyServedFile(file, path, status, bytes) {
  check(file && file.path === path && status === 200 && bytes.byteLength === file.bytes &&
    hex(file.sha256) && digest(bytes) === file.sha256, 'wrong or missing response bytes: ' + path);
}
export function verifyServedBuild(witness, build) {
  check(witness && hex(witness.buildInventorySha256) && witness.buildInventorySha256 === build.digest,
    'build inventory changed during capture');
  const files = new Map(build.files.map(file => [file.path, file]));
  check(Array.isArray(witness.responses) && witness.responses.length > 0 && witness.responses.length <= 512,
    'missing or excessive response ledger');
  const responses = witness.responses.map(row => {
    const file = files.get(row.path);
    check(file && row.status === 200 && row.bytes === file.bytes && hex(row.sha256) &&
      row.sha256 === file.sha256 && typeof row.type === 'string' && row.type.length > 0,
      'response not in verified inventory: ' + row.path);
    return { path: row.path, type: row.type, status: row.status, bytes: row.bytes, sha256: row.sha256 };
  }).sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : a.type < b.type ? -1 : a.type > b.type ? 1 : 0);
  check(responses.filter(row => row.type === 'document').length === 1 &&
    responses.some(row => row.path === 'index.html' && row.type === 'document'), 'missing or repeated main document');
  check(responses.some(row => row.type === 'script' && /\.m?js$/.test(row.path)), 'missing executable module response');
  check(responses.some(row => row.type === 'stylesheet' && /\.css$/.test(row.path)), 'missing stylesheet response');
  return { schemaVersion: 1, status: 'verified-before-delivery', buildInventorySha256: build.digest,
    responseCount: responses.length, responses, responseLedgerSha256: digest(JSON.stringify(responses)) };
}
