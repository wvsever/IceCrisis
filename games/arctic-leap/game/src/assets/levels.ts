import { BufferAttribute, BufferGeometry, type Mesh, type Object3D } from 'three';
import type { Level } from '../rendering/lod';

/** One simpler version in the file: where its corners start, counted in indices, and how many there are. */
interface Stored { start: number; count: number; error: number }
interface Part { vertices: number; levels: Stored[]; fur: Stored[] }

/** The surfaces of a model, each once, in an order that depends only on its file. */
function surfaces(model: Object3D): BufferGeometry[] {
  const found = new Set<BufferGeometry>();
  model.traverse((o) => { const { geometry } = o as Partial<Mesh>; if (geometry?.index) found.add(geometry); });
  return [...found];
}

/** The simpler versions of a model as a file: a build may not make them, because its content policy refuses WebAssembly. They share the vertices of the model, so only their triangles are kept. */
export function packLevels(model: Object3D): Uint8Array<ArrayBuffer> {
  const indices: number[] = [];
  const store = (geometry: BufferGeometry, error: number): Stored => {
    const start = indices.length, { array, count } = geometry.index!;
    for (let i = 0; i < count; i++) indices.push(array[i]!);
    return { start, count, error };
  };
  const parts = surfaces(model).map((geometry): Part => ({
    vertices: geometry.attributes.position!.count,
    levels: ((geometry.userData.levels as Level[] | undefined) ?? []).slice(1).map((l) => store(l.geometry, l.error)),
    fur: ((geometry.userData.fur as BufferGeometry[] | undefined) ?? []).map((g) => store(g, 0)),
  }));
  // Padded, so that the numbers after it start at a multiple of four.
  const text = JSON.stringify(parts), header = new TextEncoder().encode(text.padEnd(Math.ceil(text.length / 4) * 4));
  const file = new Uint8Array(4 + header.length + indices.length * 4);
  new DataView(file.buffer).setUint32(0, header.length, true);
  file.set(header, 4);
  new Uint32Array(file.buffer, 4 + header.length).set(indices);
  return file;
}

/** Gives a freshly loaded model the simpler versions from its file, just as if they had been made here. */
export function unpackLevels(model: Object3D, file: ArrayBuffer): void {
  const length = new DataView(file).getUint32(0, true), parts = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as Part[];
  const found = surfaces(model), indices = new Uint32Array(file, 4 + length);
  if (found.length !== parts.length || parts.some((p, i) => p.vertices !== found[i]!.attributes.position!.count)) throw new Error('The simpler versions belong to another model');
  parts.forEach(({ vertices, levels, fur }, i) => {
    const source = found[i]!;
    const make = ({ start, count }: Stored) => {
      const geometry = new BufferGeometry(), triangles = indices.slice(start, start + count);
      for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
      return geometry.setIndex(new BufferAttribute(vertices > 65535 ? triangles : Uint16Array.from(triangles), 1));
    };
    if (levels.length) {
      source.computeBoundingSphere();
      source.userData.levels = [{ geometry: source, error: 0 }, ...levels.map((l): Level => {
        const geometry = make(l);
        geometry.boundingBox = source.boundingBox;
        geometry.boundingSphere = source.boundingSphere;
        return { geometry, error: l.error };
      })];
    }
    if (fur.length) source.userData.fur = fur.map(make);
  });
}
