import { describe, expect, it } from 'vitest';
import { inventoryDigest, requireExactHead, sha256, verifyAssetReceipts } from '../e2e/runtime-evidence.mjs';

describe('runtime evidence identity', () => {
  const head = 'a'.repeat(40);
  it('rejects stale and malformed checkout claims', () => {
    expect(() => requireExactHead(head, head)).not.toThrow();
    expect(() => requireExactHead(head, 'b'.repeat(40))).toThrow();
    expect(() => requireExactHead('main', 'main')).toThrow();
  });
  it('binds exact bytes, file paths and sizes independently of enumeration order', () => {
    const a = { path: 'index.html', bytes: 1, sha256: sha256('a') };
    const b = { path: 'models/bear.glb', bytes: 1, sha256: sha256('b') };
    expect(sha256('a')).toBe('ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb');
    expect(inventoryDigest([a, b])).toBe(inventoryDigest([b, a]));
    expect(inventoryDigest([a, b])).not.toBe(inventoryDigest([a]));
    expect(inventoryDigest([a, b])).not.toBe(inventoryDigest([a, { ...b, path: 'other.glb' }]));
    expect(inventoryDigest([a, b])).not.toBe(inventoryDigest([a, { ...b, bytes: 2 }]));
    expect(inventoryDigest([a, b])).not.toBe(inventoryDigest([a, { ...b, sha256: sha256('c') }]));
  });
});

describe('runtime model response evidence', () => {
  const files = [
    { path: 'models/bear.glb', bytes: 1, sha256: sha256('a') },
    { path: 'models/bear.levels', bytes: 1, sha256: sha256('b') },
  ];
  const expected = files.map(f => f.path), receipts = files.map(f => ({ ...f, status: 200 }));
  it('requires complete matching response bytes independently of arrival order', () => {
    const result = verifyAssetReceipts(expected, receipts, files);
    expect(result.count).toBe(2);
    expect(result.digest).toBe(inventoryDigest(files));
    expect(verifyAssetReceipts(expected, [...receipts].reverse(), files)).toEqual(result);
  });
  it('rejects missing, duplicate, unexpected, unreadable and stale asset responses', () => {
    expect(() => verifyAssetReceipts(expected, receipts.slice(1), files)).toThrow('Missing');
    expect(() => verifyAssetReceipts(expected, [...receipts, receipts[0]!], files)).toThrow('Duplicate');
    expect(() => verifyAssetReceipts(expected, [{ ...receipts[0]!, path: 'drafts/bear.glb' }, receipts[1]!], files)).toThrow('Unexpected');
    expect(() => verifyAssetReceipts(expected, [{ ...receipts[0]!, status: 304 }, receipts[1]!], files)).toThrow('Invalid');
    expect(() => verifyAssetReceipts(expected, [{ ...receipts[0]!, error: 'body unavailable' }, receipts[1]!], files)).toThrow('Invalid');
    expect(() => verifyAssetReceipts(expected, [{ ...receipts[0]!, bytes: 2 }, receipts[1]!], files)).toThrow('differs');
    expect(() => verifyAssetReceipts(expected, [{ ...receipts[0]!, sha256: sha256('c') }, receipts[1]!], files)).toThrow('differs');
    expect(() => verifyAssetReceipts(expected, receipts, files.slice(1))).toThrow('differs');
  });
});
