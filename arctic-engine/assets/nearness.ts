/// <reference path="../creatures/meshopt.d.ts" />
/** Fewer triangles for a hard thing, as far as nobody can tell: each form keeps to the shape within so many metres, and is shown from where that is smaller than a point of the picture. */
import { BufferAttribute, BufferGeometry, LOD, Mesh, MeshBasicMaterial, type Camera, type MeshStandardMaterial, type Object3D } from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { FINE } from '../contracts/layers.ts';

/** From how far a form is shown, and how far it may lie from the true shape, both in metres. */
export interface Form { from: number; off: number }
/** Made for a picture 1080 points high that shows 50 degrees: there a point covers 0.9 mm for each metre of distance. */
export const FORMS: readonly Form[] = [{ from: 0, off: 0.002 }, { from: 13, off: 0.005 }, { from: 40, off: 0.015 }];
/** What throws the shadow, whose own points are centimetres wide. */
const SHADOW = 0.008;

/** What a wrong direction of the surface counts for, in metres for each whole turn of it. Shine shows a far smaller one than dull plastic. */
const BEND = { dull: 0.02, shiny: 0.2 }, shiny = (m: Mesh) => (m.material as MeshStandardMaterial).roughness < 0.4;
/** The same corners with fewer triangles between them, or the original shape when off is zero. Wait for `MeshoptSimplifier.ready` first. */
export function simpler(shape: BufferGeometry, off: number, bend = BEND.dull): BufferGeometry {
  // Zero error explicitly preserves every original triangle, including narrow seams.
  if (off === 0) return shape;
  const { position: p, normal: n, color: c } = shape.attributes, count = p!.count, at = new Float32Array(count * 3), look = new Float32Array(count * 4), g = new BufferGeometry();
  for (let i = 0; i < count; i++) { at.set([p!.getX(i), p!.getY(i), p!.getZ(i)], i * 3); look.set([n!.getX(i), n!.getY(i), n!.getZ(i), c ? c.getX(i) : 1], i * 4); }
  const [index] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(shape.index!.array), at, 3, look, 4, [bend, bend, bend, 0.02], null, 0, off, ['ErrorAbsolute']);
  for (const [name, a] of Object.entries(shape.attributes)) g.setAttribute(name, a);
  return g.setIndex(new BufferAttribute(count > 65535 ? index : Uint16Array.from(index), 1));
}

/** One shape of everything that throws a shadow. */
function shade(meshes: readonly Mesh[]): BufferGeometry {
  const at: number[] = [], index: number[] = [], g = new BufferGeometry();
  for (const { geometry, matrix } of meshes) {
    const s = simpler(geometry, SHADOW), p = s.attributes.position!.clone().applyMatrix4(matrix), to = new Map<number, number>();
    for (const i of s.index!.array) { let k = to.get(i); if (k === undefined) { k = at.length / 3; to.set(i, k); at.push(p.getX(i), p.getY(i), p.getZ(i)); } index.push(k); }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}

interface Made { forms: Map<Mesh['geometry'], BufferGeometry>[]; shadow: BufferGeometry }
const made = new WeakMap<Object3D, WeakMap<readonly Form[], Made>>(), dark = new MeshBasicMaterial();
/** Forms of a part, chosen by distance for each picture, and one plain shape for the shadow. Copies of the same `source` share their shapes. `dress` gives a mesh its looks and says whether it throws a shadow. */
export function nearness(source: Object3D, dress: (m: Mesh) => void, forms: readonly Form[] = FORMS): LOD {
  const lod = new LOD(), first = source.clone(true), casts: Mesh[] = []; first.updateMatrixWorld(true);
  const meshes = (o: Object3D) => { const all: Mesh[] = []; o.traverse((m) => { if (m instanceof Mesh) all.push(m); }); return all; };
  let profiles = made.get(source);
  if (!profiles) { profiles = new WeakMap(); made.set(source, profiles); }
  let kit = profiles.get(forms);
  if (!kit) {
    for (const m of meshes(first)) { dress(m); if (m.castShadow) { const c = new Mesh(m.geometry); c.matrix.copy(m.matrixWorld); casts.push(c); } }
    kit = { forms: forms.map(({ off }) => new Map(meshes(first).map((m) => [m.geometry, simpler(m.geometry, off, shiny(m) ? BEND.shiny : BEND.dull)]))), shadow: shade(casts) }; profiles.set(forms, kit);
  }
  const { shadow } = kit; kit.forms.forEach((shapes, k) => {
    const o = source.clone(true); for (const m of meshes(o)) { dress(m); m.geometry = shapes.get(m.geometry)!; m.castShadow = false; m.layers.set(FINE); } lod.addLevel(o, forms[k]!.from, 0.05);
  });
  // The cameras of a game see what is fine and so leave this one out; the sun does not.
  const s = new Mesh(shadow, dark); s.name = 'shadow'; s.castShadow = true; s.onBeforeRender = (_r, _s, camera: Camera) => { (s as Mesh & { count: number }).count = camera.layers.isEnabled(FINE) ? 0 : 1; }; lod.add(s);
  return lod;
}
