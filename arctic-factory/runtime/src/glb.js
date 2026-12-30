// Structural GLB gate: core glTF 2.0, one embedded buffer, no extensions, no URIs.
import { PackageError } from './canonical.js';

export function inspectGlb(bytes, name = 'GLB') {
  const fail = m => { throw new PackageError('invalid-glb', `${name}: ${m}`); };
  if (bytes.byteLength < 20) fail('truncated');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67) fail('bad magic');
  if (view.getUint32(4, true) !== 2) fail('unsupported container version');
  if (view.getUint32(8, true) !== bytes.byteLength) fail('length mismatch');
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a || 20 + jsonLength > bytes.byteLength) fail('bad JSON chunk');
  let json;
  try { json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, 20 + jsonLength))); }
  catch (e) { fail(e.message); }
  if (json.asset?.version !== '2.0') fail('unsupported glTF version');
  if (json.extensionsUsed?.length || json.extensionsRequired?.length) fail('extensions are not qualified');
  if ((json.buffers?.length ?? 0) !== 1) fail('exactly one buffer expected');
  for (const item of [...json.buffers, ...(json.images ?? [])]) if (item.uri !== undefined) fail('URI reference refused');
  return json;
}
