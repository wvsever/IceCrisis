import { BoxGeometry, CapsuleGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, Shape, SphereGeometry, type BufferGeometry } from 'three';
import type { Point } from '../simulation/math';
import { FISH_LENGTH, FLOE_SHAPES, type FloeModel } from '../simulation/shapes';
import type { ModelId } from './loader';

const paint = (color: number, roughness = 0.9) => new MeshStandardMaterial({ color, roughness, flatShading: true });

function part(geometry: BufferGeometry, material: MeshStandardMaterial, x: number, y: number, z: number, name = ''): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = name;
  return mesh;
}

/** Vertical prism between two heights. */
function prism(outline: readonly Point[], bottom: number, top: number): BufferGeometry {
  const shape = new Shape();
  // Shape XY becomes world X and -Z once the extrusion is laid flat.
  outline.forEach((p, i) => (i ? shape.lineTo(p.x, -p.z) : shape.moveTo(p.x, -p.z)));
  return new ExtrudeGeometry(shape, { depth: top - bottom, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, bottom, 0);
}

/** Distance from the centre to the real ice edge, every 22.5 degrees from +X towards +Z, measured on the factory shape. */
const ICE_EDGE: Record<FloeModel, number[]> = {
  'ice-floe-a': [2.71, 2.77, 2.55, 2.57, 2.54, 2.52, 2.59, 2.91, 2.79, 2.66, 2.67, 2.38, 2.58, 2.59, 2.87, 2.82],
  'ice-floe-b': [2.27, 2.24, 2.59, 2.57, 2.76, 3.01, 2.5, 2.17, 2.45, 2.22, 2.49, 2.64, 2.94, 2.79, 2.31, 2.36],
};

function floe(model: FloeModel): Group {
  const group = new Group(), { outline, top } = FLOE_SHAPES[model];
  const edge = ICE_EDGE[model].map((r, i) => ({ x: r * Math.cos((i * Math.PI) / 8), z: r * Math.sin((i * Math.PI) / 8) }));
  // White: where the bear can stand. Blue: the ice lip and keel around it.
  group.add(part(prism(outline, top - 0.1, top), paint(0xf4f8fb), 0, 0, 0));
  group.add(part(prism(edge, -0.2, top - 0.08), paint(0x9fcfe0), 0, 0, 0));
  group.add(part(prism(edge.map((p) => ({ x: p.x * 0.8, z: p.z * 0.8 })), -1.2, -0.2), paint(0x5fa3bd), 0, 0, 0));
  return group;
}

function bear(): Group {
  const group = new Group(), body = new Group(), fur = paint(0xf3ead6), dark = paint(0x2a2523);
  body.name = 'body';
  group.add(body);
  body.add(part(new CapsuleGeometry(0.2, 0.5, 4, 10).rotateX(Math.PI / 2), fur, 0, 0.48, -0.08));
  const head = new Group();
  head.name = 'head';
  head.position.set(0, 0.58, 0.36);
  head.add(part(new SphereGeometry(0.135, 10, 8), fur, 0, 0.04, 0.08));
  head.add(part(new CapsuleGeometry(0.06, 0.08, 3, 8).rotateX(Math.PI / 2), fur, 0, 0, 0.21));
  head.add(part(new SphereGeometry(0.028, 6, 5), dark, 0, 0.02, 0.31));
  for (const side of [1, -1]) {
    head.add(part(new SphereGeometry(0.04, 6, 5), fur, side * 0.095, 0.155, 0.03));
    head.add(part(new SphereGeometry(0.016, 6, 5), dark, side * 0.06, 0.075, 0.195));
  }
  body.add(head);
  for (const [name, x, z] of [['FL', 0.12, 0.2], ['FR', -0.12, 0.2], ['HL', 0.12, -0.34], ['HR', -0.12, -0.34]] as const) {
    const leg = new Group();
    leg.name = name;
    leg.position.set(x, 0.42, z);
    leg.add(part(new BoxGeometry(0.13, 0.4, 0.15), fur, 0, -0.2, 0));
    leg.add(part(new BoxGeometry(0.14, 0.07, 0.2), fur, 0, -0.385, 0.04));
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
  group.add(body, tail, part(new CylinderGeometry(0.004, 0.02, 0.07, 4), skin, 0, 0.06, 0.02));
  return group;
}

function iceberg(): Group {
  const group = new Group(), ice = paint(0xd5e8f0);
  for (const [x, z, radius, height] of [[-2.6, -0.5, 7.4, 13.6], [5.2, 0.8, 6.2, 8.8], [-9, 1.2, 4.2, 5.8]] as const) {
    const peak = part(new IcosahedronGeometry(1, 1), ice, x, 0, z);
    peak.scale.set(radius, height, radius);
    peak.castShadow = false;
    group.add(peak);
  }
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
