import { BufferAttribute, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, Shape, SphereGeometry, BufferGeometry } from 'three';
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

/** A single closed torso surface, from rump to throat, in metres in the proxy's rest pose.
 * Each section gives z, bottom, top and half-width. A continuous longitudinal contour avoids
 * intersecting ellipsoids at the shoulder and neck. No skinning or collision changes.
 */
const TORSO = [
  [-0.465, 0.47, 0.47, 0],
  [-0.44, 0.395, 0.545, 0.070],
  [-0.39, 0.325, 0.605, 0.127],
  [-0.32, 0.294, 0.643, 0.160],
  [-0.24, 0.28, 0.663, 0.178],
  [-0.15, 0.274, 0.667, 0.183],
  [-0.06, 0.276, 0.662, 0.180],
  [0.03, 0.289, 0.665, 0.170],
  [0.11, 0.303, 0.677, 0.160],
  [0.19, 0.329, 0.684, 0.145],
  [0.25, 0.375, 0.685, 0.125],
  [0.31, 0.421, 0.699, 0.108],
  [0.37, 0.466, 0.704, 0.091],
  [0.42, 0.510, 0.676, 0.065],
  [0.45, 0.595, 0.595, 0],
] as const;

function torsoGeometry(): BufferGeometry {
  const segments = 16, positions: number[] = [], uv: number[] = [], indices: number[] = [];
  const point = (x: number, y: number, z: number, u: number, v: number) => {
    positions.push(x, y, z);
    uv.push(u, v);
  };
  point(0, TORSO[0][1], TORSO[0][0], 0.5, 0);
  for (let ring = 1; ring < TORSO.length - 1; ring++) {
    const [z, bottom, top, width] = TORSO[ring]!;
    for (let i = 0; i < segments; i++) {
      const angle = 2 * Math.PI * i / segments;
      point(width * Math.cos(angle), (bottom + top) / 2 + (top - bottom) / 2 * Math.sin(angle), z, i / segments, ring / (TORSO.length - 1));
    }
  }
  const last = TORSO[TORSO.length - 1]!, pole = positions.length / 3;
  point(0, last[1], last[0], 0.5, 1);
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    indices.push(0, 1 + next, 1 + i);
    for (let ring = 0; ring < TORSO.length - 3; ring++) {
      const a = 1 + ring * segments + i, b = 1 + ring * segments + next;
      indices.push(a, b, a + segments, b, b + segments, a + segments);
    }
    const a = pole - segments + i, b = pole - segments + next;
    indices.push(a, b, pole);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Unreviewed runtime proxy only: the accepted factory model remains the hero asset.
 * Rounded forms, pale dorsal coat and dark extremities read at the gameplay camera distance.
 * Keep the same independently posed groups and seven meshes; all colours are vertex colours or constants.
 */
function bear(): Group {
  const group = new Group(), body = new Group();
  const fur = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.88 });
  const dark = new MeshStandardMaterial({ color: 0x292522, roughness: 0.48 });
  const warm = new Color(0xd8c8a9), pale = new Color(0xf4efe4), tint = new Color();
  body.name = 'body';
  group.add(body);

  // Every ellipsoid uses the same indexed geometry layout, so stationary pieces can be batched.
  // Rest-height colour is continuous across the separate moving groups.
  function form(x: number, y: number, z: number, rx: number, ry: number, rz: number, offset = 0, pitch = 0, pigment?: number, small = false) {
    const geometry = new SphereGeometry(1, small ? 6 : 12, small ? 4 : 8).scale(rx, ry, rz).rotateX(pitch);
    return coloured(geometry, x, y, z, offset, pigment);
  }
  function coloured(geometry: BufferGeometry, x: number, y: number, z: number, offset = 0, pigment?: number) {
    const positions = geometry.attributes.position!, colours = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      const height = Math.max(0, Math.min(1, (positions.getY(i) + y + offset) / 0.7));
      if (pigment === undefined) tint.copy(warm).lerp(pale, height * (2 - height));
      else tint.setHex(pigment);
      colours.set([tint.r, tint.g, tint.b], i * 3);
    }
    geometry.setAttribute('color', new BufferAttribute(colours, 3));
    return part(geometry, fur, x, y, z);
  }
  // Full rump, deep chest, a rising shoulder and a thick, forward-sloping neck.
  body.add(joined(
    coloured(torsoGeometry(), 0, 0, 0),
    form(0, 0.48, -0.445, 0.055, 0.067, 0.045, 0, 0, undefined, true),
  ));

  const head = new Group();
  head.name = 'head';
  head.position.set(0, 0.58, 0.36);
  head.add(joined(
    form(0, 0.043, 0.055, 0.102, 0.122, 0.137, 0.58),
    form(0, -0.004, 0.17, 0.070, 0.068, 0.113, 0.58),
    form(0, -0.042, 0.162, 0.054, 0.032, 0.087, 0.58),
    ...[-1, 1].flatMap((side) => [
      form(side * 0.078, 0.150, 0.005, 0.038, 0.045, 0.027, 0.58, 0, undefined, true),
      form(side * 0.078, 0.151, 0.022, 0.025, 0.030, 0.013, 0.58, 0, 0xb8a797, true),
    ]),
  ));
  head.add(joined(
    part(new SphereGeometry(1, 8, 6).scale(0.030, 0.020, 0.017), dark, 0, 0.008, 0.278),
    ...[-1, 1].map((side) => part(new SphereGeometry(1, 6, 5).scale(0.014, 0.011, 0.014), dark, side * 0.078, 0.067, 0.145)),
  ));
  body.add(head);

  // Rounded upper legs, narrower wrists/hocks and wide, grounded plantigrade paws.
  for (const [name, x, z] of [['FL', 0.12, 0.2], ['FR', -0.12, 0.2], ['HL', 0.12, -0.34], ['HR', -0.12, -0.34]] as const) {
    const leg = new Group(), front = name.startsWith('F');
    leg.name = name;
    leg.position.set(x, 0.42, z);
    leg.add(joined(
      form(0, -0.065, front ? -0.018 : 0.018, front ? 0.082 : 0.093, 0.155, front ? 0.085 : 0.120, 0.42, front ? 0.16 : -0.32),
      form(0, -0.235, front ? -0.013 : -0.028, 0.052, 0.139, 0.061, 0.42, front ? -0.10 : 0.20),
      form(0, -0.382, 0.033, 0.077, 0.038, 0.105, 0.42),
      ...[-2, -1, 0, 1, 2].map((toe) => form(toe * 0.024, -0.399, 0.120 - Math.abs(toe) * 0.009, 0.007, 0.008, 0.021, 0.42, 0.20, 0x55463c, true)),
    ));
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
