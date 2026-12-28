import { readFileSync, writeFileSync } from 'node:fs';

const at = (file) => new URL(`../public/models/${file}`, import.meta.url);

export const read = (file) => Uint8Array.from(readFileSync(at(file)));
export const write = (file, bytes) => writeFileSync(at(file), bytes);

/** A model without its materials: Node has no pictures to read them with. */
export function readShape(file) {
  const bytes = readFileSync(at(file)), size = bytes.readUInt32LE(12), json = JSON.parse(bytes.toString('utf8', 20, 20 + size));
  for (const key of ['images', 'textures', 'samplers', 'materials']) delete json[key];
  for (const mesh of json.meshes) for (const primitive of mesh.primitives) delete primitive.material;
  let header = Buffer.from(JSON.stringify(json));
  header = Buffer.concat([header, Buffer.alloc((4 - (header.length % 4)) % 4, ' ')]);
  const start = Buffer.from(bytes.subarray(0, 20)), rest = bytes.subarray(20 + size);
  start.writeUInt32LE(20 + header.length + rest.length, 8);
  start.writeUInt32LE(header.length, 12);
  return Uint8Array.from(Buffer.concat([start, header, rest]));
}
