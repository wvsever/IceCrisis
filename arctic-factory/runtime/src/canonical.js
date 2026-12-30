// Canonical JSON and SHA-256 per contracts/INTERFACES.md (contract version 1).
export class PackageError extends Error {
  constructor(code, message) { super(`${code}: ${message}`); this.name = 'PackageError'; this.code = code; }
}

/** JSON.parse that also rejects duplicate keys and a byte order mark. */
export function parseStrictJson(text) {
  const fail = m => { throw new PackageError('invalid-json', m); };
  if (text.charCodeAt(0) === 0xfeff) fail('byte order mark');
  let value;
  try { value = JSON.parse(text); } catch (e) { fail(e.message); }
  // The text is valid JSON from here on, so a token walk is enough to find duplicates.
  const stack = [];
  const token = /"(?:[^"\\]|\\.)*"|[{}[\],:]/g;
  for (let m; (m = token.exec(text));) {
    const t = m[0], top = stack[stack.length - 1];
    if (t === '{') stack.push({ keys: new Set(), key: true });
    else if (t === '[') stack.push({ keys: null, key: false });
    else if (t === '}' || t === ']') stack.pop();
    else if (t === ',') { if (top.keys) top.key = true; }
    else if (t === ':') top.key = false;
    else if (top?.keys && top.key) {
      const k = JSON.parse(t);
      if (top.keys.has(k)) fail(`duplicate key ${t}`);
      top.keys.add(k);
    }
  }
  return value;
}

const byCodePoint = (a, b) => {
  const x = Array.from(a), y = Array.from(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++)
    if (x[i] !== y[i]) return x[i].codePointAt(0) - y[i].codePointAt(0);
  return x.length - y.length;
};

const MAX_DEPTH = 100;
export function canonicalJson(value, depth = 0) {
  if (depth > MAX_DEPTH) throw new PackageError('invalid-value', `nested deeper than ${MAX_DEPTH}`);
  if (value === null || typeof value === 'boolean') return String(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))
      throw new PackageError('invalid-number', String(value));
    return JSON.stringify(value);
  }
  if (typeof value === 'string') {
    if (/\p{Surrogate}/u.test(value)) throw new PackageError('invalid-string', 'lone surrogate');
    if (value.normalize('NFC') !== value) throw new PackageError('invalid-string', 'string is not NFC');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(v => canonicalJson(v, depth + 1)).join(',')}]`;
  if (typeof value !== 'object') throw new PackageError('invalid-value', typeof value);
  return `{${Object.keys(value).sort(byCodePoint).map(k => `${canonicalJson(k)}:${canonicalJson(value[k], depth + 1)}`).join(',')}}`;
}

export async function sha256Hex(bytes) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

/** Content digest and revision: `revision`, `stage` and `stageReceipt` do not take part. */
export async function descriptorIdentity(descriptor) {
  const { revision: _r, stage: _s, stageReceipt: _t, ...content } = descriptor;
  const contentSha256 = await sha256Hex(new TextEncoder().encode(canonicalJson(content)));
  return { contentSha256, revision: `r-${contentSha256.slice(0, 32)}` };
}
