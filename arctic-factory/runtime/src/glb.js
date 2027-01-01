// Structural GLB gate: core glTF 2.0, one embedded buffer, no URIs. The store holds no extensions; the small form that
// tools/optimize.mjs makes for delivery holds exactly the two named here.
import { PackageError } from './canonical.js';

export const COMPRESSION = 'KHR_meshopt_compression', QUANTIZATION = 'KHR_mesh_quantization';
const MODES = ['ATTRIBUTES', 'TRIANGLES'], FILTERS = [undefined, 'OCTAHEDRAL', 'EXPONENTIAL'];

export function inspectGlb(bytes, name = 'GLB', { delivered = false } = {}) {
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
  const wanted = delivered ? `${COMPRESSION},${QUANTIZATION}` : '';
  if ([json.extensionsUsed, json.extensionsRequired].some(list => (list ?? []).join() !== wanted)) fail('extensions are not qualified');
  if ((json.buffers?.length ?? 0) !== (delivered ? 2 : 1)) fail(delivered ? 'one buffer and its unpacked size expected' : 'exactly one buffer expected');
  for (const item of [...json.buffers, ...(json.images ?? [])]) if (item.uri !== undefined) fail('URI reference refused');
  if (delivered) {
    // Everything is packed in the one real buffer. The second only says how large the unpacked data are.
    if (json.buffers[1].extensions?.[COMPRESSION]?.fallback !== true) fail('second buffer is not the unpacked size');
    for (const v of json.bufferViews ?? []) {
      const c = v.extensions?.[COMPRESSION];
      if (v.buffer !== 1 || c?.buffer !== 0 || !MODES.includes(c.mode) || !FILTERS.includes(c.filter) || ![c.byteOffset, c.byteLength, c.count, c.byteStride].every(Number.isSafeInteger) ||
        c.byteOffset < 0 || c.byteLength <= 0 || c.byteOffset + c.byteLength > json.buffers[0].byteLength || c.count * c.byteStride !== v.byteLength) fail('bad compressed view');
    }
  }
  return json;
}
