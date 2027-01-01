// Makes the small form of a runtime GLB and proves what it changed. The editable master and the GLB in the store stay as they are.
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { COMPRESSION, QUANTIZATION, inspectGlb } from '../src/glb.js';

const FLOAT = 5126, SHORT = 5122, BYTE = 5121, USHORT = 5123, UINT = 5125, VERTICES = 34962;
const NORMAL_BITS = 12, UV_EXPONENT = -12;
const TYPED = { [FLOAT]: Float32Array, [SHORT]: Int16Array, [BYTE]: Uint8Array, [USHORT]: Uint16Array, [UINT]: Uint32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
/** Parts wider than this many metres are land. */
const LAND = 200;

const jsonOf = (bytes, options) => inspectGlb(bytes, 'GLB', options);
const binary = bytes => { const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true); return bytes.subarray(28 + n); };

/**
 * The exponent of the grid that all positions of an asset are rounded to: 4 mm for land, 1/4 mm for objects. One grid for all files
 * of the asset, in the coordinates of the file, so a border that two tiles or two levels share is rounded to the same place in both.
 */
export function gridExponent(files) {
  let widest = 0;
  for (const bytes of files) {
    const json = jsonOf(bytes);
    for (const { primitives } of json.meshes) for (const { attributes } of primitives) {
      const { min, max } = json.accessors[attributes.POSITION];
      widest = Math.max(widest, ...max.map((v, i) => v - min[i]));
    }
  }
  return widest > LAND ? -8 : -12;
}

/** Floats on a grid of 2^exponent, in the form that the EXPONENTIAL filter of meshoptimizer turns back into floats. */
function onGrid(values, exponent, name) {
  const out = new Int32Array(values.length), scale = 2 ** -exponent;
  for (let i = 0; i < values.length; i++) {
    const n = Math.round(values[i] * scale);
    if (!(Math.abs(n) < 1 << 23)) throw new Error(`${name}: ${values[i]} does not fit the grid of 2^${exponent}`);
    out[i] = (exponent << 24) | (n & 0xffffff);
  }
  return new Uint8Array(out.buffer);
}

function read(json, body, index) {
  const a = json.accessors[index], v = json.bufferViews[a.bufferView], width = WIDTH[a.type], Type = TYPED[a.componentType];
  if ((v.byteStride ?? width * Type.BYTES_PER_ELEMENT) !== width * Type.BYTES_PER_ELEMENT || a.byteOffset || a.sparse) throw new Error('GLB is not laid out as the producer does');
  const from = body.byteOffset + (v.byteOffset ?? 0);
  return { accessor: a, width, data: new Type(body.buffer.slice(from, from + a.count * width * Type.BYTES_PER_ELEMENT)) };
}

/** Returns { bytes, report }. Throws if anything but the rounding differs from the source. */
export async function compactGlb(source, exponent) {
  await MeshoptEncoder.ready; await MeshoptDecoder.ready;
  const json = jsonOf(source), body = binary(source), chunks = [], bufferViews = [], accessors = [], checks = [];
  let packed = 0, unpacked = 0;
  const add = (data, count, stride, accessor, { target, filter } = {}) => {
    const mode = target === VERTICES ? 'ATTRIBUTES' : 'TRIANGLES', small = MeshoptEncoder.encodeGltfBuffer(data, count, stride, mode, 1), pad = -small.length & 3;
    bufferViews.push({ buffer: 1, byteOffset: unpacked, byteLength: count * stride, ...(target === VERTICES ? { byteStride: stride } : {}), target,
      extensions: { [COMPRESSION]: { buffer: 0, byteOffset: packed, byteLength: small.length, byteStride: stride, count, mode, ...(filter ? { filter } : {}) } } });
    chunks.push(small, new Uint8Array(pad)); packed += small.length + pad; unpacked += count * stride + (-(count * stride) & 3);
    accessors.push({ bufferView: bufferViews.length - 1, count, ...accessor });
    return accessors.length - 1;
  };
  const meshes = json.meshes.map(mesh => ({ ...mesh, primitives: mesh.primitives.map(primitive => {
    if ((primitive.mode ?? 4) !== 4 || primitive.targets) throw new Error(`${mesh.name}: only triangles`);
    const indices = Uint32Array.from(read(json, body, primitive.indices).data), original = indices.slice();
    const [remap, count] = MeshoptEncoder.reorderMesh(indices, true, true), attributes = {}, held = {};
    const sort = (data, width, wide = width) => {
      const out = new data.constructor(count * wide);
      for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) for (let c = 0; c < width; c++) out[remap[i] * wide + c] = data[i * width + c];
      return out;
    };
    for (const [name, index] of Object.entries(primitive.attributes)) {
      const { accessor, width, data } = read(json, body, index), { type } = accessor;
      held[name] = { data, width };
      if (name === 'NORMAL') {
        attributes[name] = add(MeshoptEncoder.encodeFilterOct(sort(data, 3, 4), count, 8, NORMAL_BITS), count, 8, { componentType: SHORT, normalized: true, type }, { target: VERTICES, filter: 'OCTAHEDRAL' });
      } else if (accessor.componentType === FLOAT) {
        const e = name === 'POSITION' ? exponent : UV_EXPONENT, range = {}, sorted = sort(data, width);
        if (name === 'POSITION') for (const [key, pick] of [['min', Math.min], ['max', Math.max]])
          range[key] = Array.from({ length: 3 }, (_, c) => { let m = sorted[c]; for (let i = c; i < sorted.length; i += 3) m = pick(m, sorted[i]); return Math.round(m * 2 ** -e) * 2 ** e; });
        attributes[name] = add(onGrid(sorted, e, `${mesh.name} ${name}`), count, width * 4, { componentType: FLOAT, type, ...range }, { target: VERTICES, filter: 'EXPONENTIAL' });
      } else {
        if (accessor.componentType !== BYTE || width !== 4) throw new Error(`${mesh.name}: unexpected ${name}`);
        attributes[name] = add(sort(data, 4), count, 4, { componentType: BYTE, normalized: accessor.normalized, type }, { target: VERTICES });
      }
    }
    const short = count < 65535, list = short ? Uint16Array.from(indices) : indices;
    const made = { ...primitive, attributes, indices: add(new Uint8Array(list.buffer), list.length, list.BYTES_PER_ELEMENT, { componentType: short ? USHORT : UINT, type: 'SCALAR' }, { target: 34963 }) };
    checks.push({ name: mesh.name, made, remap, original, held });
    return made;
  }) }));
  const extensions = [COMPRESSION, QUANTIZATION];
  const made = { ...json, extensionsUsed: extensions, extensionsRequired: extensions, meshes, accessors, bufferViews,
    buffers: [{ byteLength: packed }, { byteLength: unpacked, extensions: { [COMPRESSION]: { fallback: true } } }] };
  const text = Buffer.from(JSON.stringify(made)), head = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)]), start = Buffer.alloc(20), middle = Buffer.alloc(8);
  [0x46546c67, 2, 28 + head.length + packed, head.length, 0x4e4f534a].forEach((v, i) => start.writeUInt32LE(v, i * 4));
  middle.writeUInt32LE(packed, 0); middle.writeUInt32LE(0x004e4942, 4);
  const bytes = Buffer.concat([start, head, middle, ...chunks]);
  return { bytes, report: compare(bytes, checks) };
}

/** Reads the finished file back with the decoder that the games use and measures it against the source. */
function compare(bytes, checks) {
  const json = jsonOf(bytes, { delivered: true }), body = binary(bytes), report = { triangles: 0, vertices: 0, positionErrorMetres: 0, normalErrorDegrees: 0, uvError: 0, flattenedTriangles: 0 };
  const open = index => {
    const a = json.accessors[index], v = json.bufferViews[a.bufferView], c = v.extensions[COMPRESSION], out = new Uint8Array(c.count * c.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, c.count, c.byteStride, body.subarray(c.byteOffset, c.byteOffset + c.byteLength), c.mode, c.filter);
    const Type = TYPED[a.componentType];
    return { data: new Type(out.buffer), stride: c.byteStride / Type.BYTES_PER_ELEMENT };
  };
  const key = (a, b, c) => (a < b && a < c ? [a, b, c] : b < c ? [b, c, a] : [c, a, b]).join();
  for (const { name, made, remap, original, held } of checks) {
    const indices = open(made.indices).data, triangles = new Map();
    if (indices.length !== original.length) throw new Error(`${name}: lost triangles`);
    for (let t = 0; t < original.length; t += 3) { const k = key(remap[original[t]], remap[original[t + 1]], remap[original[t + 2]]); triangles.set(k, (triangles.get(k) ?? 0) + 1); }
    for (let t = 0; t < indices.length; t += 3) { const k = key(indices[t], indices[t + 1], indices[t + 2]), n = triangles.get(k); if (!n) throw new Error(`${name}: other triangles`); triangles.set(k, n - 1); }
    for (const [attribute, { data, width }] of Object.entries(held)) {
      const now = open(made.attributes[attribute]);
      for (let i = 0; i < remap.length; i++) {
        if (remap[i] === 0xffffffff) continue;
        const at = remap[i] * now.stride, from = i * width;
        if (attribute === 'NORMAL') {
          // The angle from the length of the difference: an arc cosine loses small angles.
          let sum = 0, n = 0; for (let c = 0; c < 3; c++) n += now.data[at + c] ** 2; n = Math.sqrt(n);
          for (let c = 0; c < 3; c++) sum += (now.data[at + c] / n - data[from + c]) ** 2;
          report.normalErrorDegrees = Math.max(report.normalErrorDegrees, 2 * Math.asin(Math.min(1, Math.sqrt(sum) / 2)) * 180 / Math.PI);
        } else if (data instanceof Float32Array) {
          let sum = 0; for (let c = 0; c < width; c++) sum += (now.data[at + c] - data[from + c]) ** 2;
          const field = attribute === 'POSITION' ? 'positionErrorMetres' : 'uvError'; report[field] = Math.max(report[field], Math.sqrt(sum));
        } else for (let c = 0; c < width; c++) if (now.data[at + c] !== data[from + c]) throw new Error(`${name}: ${attribute} changed`);
      }
    }
    // Triangles that rounding has laid flat or turned over.
    const { data: p } = open(made.attributes.POSITION), q = held.POSITION.data, face = (d, a, b, c) => {
      const u = [0, 1, 2].map(k => d[b * 3 + k] - d[a * 3 + k]), v = [0, 1, 2].map(k => d[c * 3 + k] - d[a * 3 + k]);
      return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    };
    for (let t = 0; t < original.length; t += 3) {
      const o = [0, 1, 2].map(k => original[t + k]), a = face(q, ...o), b = face(p, ...o.map(i => remap[i]));
      if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] <= 0) report.flattenedTriangles++;
    }
    report.triangles += original.length / 3; report.vertices += open(made.attributes.POSITION).data.length / 3;
  }
  return report;
}
