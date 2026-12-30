import { describe, expect, it } from 'vitest';
import { servedPath, verifyServedFile, verifyServedBuild } from '../e2e/served-build.mjs';
import { sha256 } from '../e2e/runtime-evidence.mjs';
const origin = 'http://localhost:4173', body = new TextEncoder().encode('original'), hash = sha256(body);
const files = ['index.html', 'assets/main.js', 'assets/main.css'].map(path => ({ path, bytes: body.byteLength, sha256: hash }));
const build = { files, digest: hash };
const witness = () => ({ buildInventorySha256: hash, responses: files.map((file, i) => ({ ...file, status: 200, type: ['document', 'script', 'stylesheet'][i]! })) });
describe('served build gate', () => {
  it('maps only the canonical local document and resources', () => {
    expect(servedPath(origin + '/?debug&seed=2', origin, 'document')).toBe('index.html');
    expect(servedPath(origin + '/assets/main.js', origin, 'script')).toBe('assets/main.js');
    for (const url of ['https://other.invalid/main.js', origin + '/assets/main.js?alias', origin + '/assets/%6dain.js', origin + '/assets//main.js'])
      expect(() => servedPath(url, origin, 'script')).toThrow();
    expect(() => servedPath(origin + '/other', origin, 'document')).toThrow();
  });
  it('rejects altered, missing, redirected and partial bodies before delivery', () => {
    expect(() => verifyServedFile(files[1], 'assets/main.js', 200, body)).not.toThrow();
    expect(() => verifyServedFile(files[1], 'assets/main.js', 200, new TextEncoder().encode('modified'))).toThrow();
    for (const status of [206, 302, 404]) expect(() => verifyServedFile(files[1], 'assets/main.js', status, body)).toThrow();
    expect(() => verifyServedFile(undefined, 'assets/other.js', 200, body)).toThrow();
  });
  it('requires document, script, stylesheet and unchanged frozen build; permits repeated matching preloads', () => {
    const w = witness(); expect(verifyServedBuild(w, build).responseCount).toBe(3);
    w.responses.push(w.responses[1]!);
    expect(verifyServedBuild(w, build).responseCount).toBe(4);
    expect(() => verifyServedBuild({ ...w, responses: w.responses.filter(x => x.type !== 'script') }, build)).toThrow('module');
    expect(() => verifyServedBuild({ ...w, buildInventorySha256: 'f'.repeat(64) }, build)).toThrow('changed');
    w.responses[1]!.sha256 = 'f'.repeat(64);
    expect(() => verifyServedBuild(w, build)).toThrow('inventory');
  });
});
