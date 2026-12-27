import { BoxGeometry, CapsuleGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, Shape, SphereGeometry, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Point } from '../simulation/math';
import { FISH_LENGTH, FLOE_SHAPES, ICE_EDGE, type FloeModel } from '../simulation/shapes';
import type { ModelId } from './ids';

const paint = (color: number, roughness = 0.9) => new MeshStandardMaterial({ color, roughness, flatShading: true });

function part(geometry: BufferGeometry, material: MeshStandardMaterial, x: number, y: number, z: number, name = ''): Mesh<BufferGeometry, MeshStandardMaterial> {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = name;
  return mesh;
}

/** One mesh for parts of the same paint that never move apart: each mesh is drawn once per picture, and there are three. */
function joined(...parts: Mesh<BufferGeometry, MeshStandardMaterial>[]): Mesh {
  const geometries = parts.map((p) => { p.updateMatrix(); return p.geometry.applyMatrix4(p.matrix); });
  const whole = part(mergeGeometries(geometries), parts[0]!.material, 0, 0, 0);
  for (const geometry of geometries) geometry.dispose();
  return whole;
}

/** Vertical prism between two heights. */
function prism(outline: readonly Point[], bottom: number, top: number): BufferGeometry {
  const shape = new Shape();
  // Shape XY becomes world X and -Z once the extrusion is laid flat.
  outline.forEach((p, i) => (i ? shape.lineTo(p.x, -p.z) : shape.moveTo(p.x, -p.z)));
  return new ExtrudeGeometry(shape, { depth: top - bottom, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, bottom, 0);
}

function floe(model: FloeModel): Group {
  const group = new Group(), { outline, top } = FLOE_SHAPES[model];
  const edge = ICE_EDGE[model].map((r, i, all) => ({ x: (r + 0.1) * Math.cos((i / all.length) * 2 * Math.PI), z: (r + 0.1) * Math.sin((i / all.length) * 2 * Math.PI) }));
  // White: where the bear can stand. Blue: the ice lip and keel around it.
  const snow = prism(outline, top - 0.1, top);
  // Skip the hidden underside, which comes first: water reflections cut the ice at the waterline and would show it from inside.
  snow.setDrawRange((outline.length - 2) * 3, Infinity);
  group.add(part(snow, paint(0xf4f8fb), 0, 0, 0));
  group.add(part(prism(edge, -0.2, top - 0.08), paint(0x9fcfe0), 0, 0, 0));
  group.add(part(prism(edge.map((p) => ({ x: p.x * 0.8, z: p.z * 0.8 })), -1.2, -0.2), paint(0x5fa3bd), 0, 0, 0));
  return group;
}

function bear(): Group {
  const group = new Group(), body = new Group(), fur = paint(0xe9d6ae), dark = paint(0x2a2523);
  body.name = 'body';
  group.add(body);
  body.add(part(new CapsuleGeometry(0.2, 0.5, 4, 10).rotateX(Math.PI / 2), fur, 0, 0.48, -0.08));
  const head = new Group();
  head.name = 'head';
  head.position.set(0, 0.58, 0.36);
  const ear = (side: number) => part(new SphereGeometry(0.04, 6, 5), fur, side * 0.095, 0.155, 0.03);
  const eye = (side: number) => part(new SphereGeometry(0.016, 6, 5), dark, side * 0.06, 0.075, 0.195);
  head.add(joined(part(new SphereGeometry(0.135, 10, 8), fur, 0, 0.04, 0.08), part(new CapsuleGeometry(0.06, 0.08, 3, 8).rotateX(Math.PI / 2), fur, 0, 0, 0.21), ear(1), ear(-1)));
  head.add(joined(part(new SphereGeometry(0.028, 6, 5), dark, 0, 0.02, 0.31), eye(1), eye(-1)));
  body.add(head);
  for (const [name, x, z] of [['FL', 0.12, 0.2], ['FR', -0.12, 0.2], ['HL', 0.12, -0.34], ['HR', -0.12, -0.34]] as const) {
    const leg = new Group();
    leg.name = name;
    leg.position.set(x, 0.42, z);
    leg.add(joined(part(new BoxGeometry(0.13, 0.4, 0.15), fur, 0, -0.2, 0), part(new BoxGeometry(0.14, 0.07, 0.2), fur, 0, -0.385, 0.04)));
    body.add(leg);
  }
  return group;
}

function fish(): Group {
  const group = new Group(), skin = paint(0xe8743b, 0.4);
  const body = part(new SphereGeometry(0.5, 10, 8), skin, 0, 0, 0.03);
  body.scale.set(0.05, 0.085, 0.35);
  const tail = part(new ConeGeometry(0.075, 0.1, 4), skin, 0, 0, FISH_LENGTH * -0.5 + 0.03);
  tail.rotation.x = Math.PI / 2;
  tail.scale.x = 0.25;
  tail.name = 'tail';
  group.add(joined(body, part(new CylinderGeometry(0.004, 0.02, 0.07, 4), skin, 0, 0.06, 0.02)), tail);
  return group;
}

function iceberg(): Group {
  const group = new Group(), ice = paint(0xd5e8f0);
  const peaks = joined(...([[-2.6, -0.5, 7.4, 13.6], [5.2, 0.8, 6.2, 8.8], [-9, 1.2, 4.2, 5.8]] as const).map(([x, z, radius, height]) => {
    const peak = part(new IcosahedronGeometry(1, 1), ice, x, 0, z);
    peak.scale.set(radius, height, radius);
    return peak;
  }));
  peaks.castShadow = false;
  group.add(peaks);
  return group;
}

export function createPlaceholder(id: ModelId): Group {
  switch (id) {
    case 'polar-bear-cub': return bear();
    case 'arctic-fish': return fish();
    case 'iceberg': return iceberg();
    default: return floe(id);
  }
}
