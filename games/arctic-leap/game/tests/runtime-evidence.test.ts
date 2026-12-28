import { describe, expect, it } from 'vitest';
import { inventoryDigest, requireExactHead, sha256 } from '../e2e/runtime-evidence.mjs';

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
