import { Mesh, type BufferGeometry } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { attribute, cameraPosition, float, mix, normalWorldGeometry, positionWorld, smoothstep, vec2, vec3 } from 'three/tsl';
import { DAYLIGHT, type LightProfile } from './light';
import { daylightHazeNode } from './webgpu-lighting';
import type { QualityName } from './quality';

const hash = (p: Node<'vec2'>) => p.dot(vec2(127.1, 311.7)).sin().mul(43758.5453).fract();
const noise = (p: Node<'vec2'>) => {
  const i = p.floor(), f = p.fract();
  const u = f.mul(f).mul(vec2(3, 3).sub(f.mul(2)));
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), u.x),
    mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), u.x), u.y);
};

/** Shader-only migration for the existing farBergGeometry contract.
 * No displacement, textures, new geometry, scene-global state or render pass.
 * The legacy material stays available to WebGLRenderer; this material is for
 * WebGPURenderer, including its WebGL backend. Aerial perspective is applied
 * exactly once here, rather than also through the scene's fogNode. */
export function createFarBergNodeMaterial(quality: QualityName = 'medium', light: LightProfile = DAYLIGHT) {
  const material = new MeshBasicNodeMaterial({ fog: false });
  const local = attribute('aLocal', 'vec4'), n = normalWorldGeometry.normalize();
  const view = positionWorld.sub(cameraPosition), distance = view.length();
  const along = positionWorld.xz.dot(vec2(0.83, 0.56));
  const id = local.z.mul(37).add(0.7);
  const wall = smoothstep(0.35, 0.8, n.y).oneMinus();
  const broad = noise(vec2(along.mul(0.12).add(id), local.y.mul(0.10)));
  const q = vec2(along.add(broad.mul(1.5)), local.y);
  const cell = q.x.div(6.5).add(id);
  const slab = hash(vec2(cell.floor(), id));
  const crack = smoothstep(0.01, 0.055, cell.fract().sub(0.5).abs()).oneMinus().mul(wall);
  const middle = smoothstep(220, 550, distance).oneMinus();
  const fine = smoothstep(140, 320, distance).oneMinus();
  // World projection deliberately avoids the duplicated perimeter UV seam.
  const drift = noise(positionWorld.xz.mul(0.35));
  const cap = smoothstep(0.8, 0.9, local.w.add(drift.sub(0.5).mul(0.10)));
  const rough = noise(q.mul(vec2(0.5, 0.8)).add(id));
  const ice = mix(vec3(0.42, 0.65, 0.78), vec3(0.76, 0.86, 0.91),
    rough.mul(0.6).add(slab.mul(0.22)).add(0.15).clamp(0, 1));
  const exposed = wall.mul(cap.mul(0.85).oneMinus())
    .add(wall.oneMinus().mul(smoothstep(0.55, 0.8, drift)).mul(0.20)).clamp(0, 1);
  let body: Node<'vec3'> = mix(vec3(0.86, 0.90, 0.94), ice, exposed);
  if (quality !== 'low') {
    const strata = q.y.mul(1.65).add(rough.mul(4)).sin().mul(0.5).add(0.5);
    body = body.mul(smoothstep(0.65, 0.95, strata).mul(wall).mul(fine).mul(0.13).oneMinus());
  }
  if (quality === 'high') {
    const fineCell = q.x.div(1.9).add(id);
    const fineCrack = smoothstep(0.01, 0.1, fineCell.fract().sub(0.5).abs()).oneMinus();
    body = mix(body, vec3(0.24, 0.43, 0.54), fineCrack.mul(wall).mul(fine).mul(0.3));
  }
  const sun = n.dot(vec3(light.sun.direction.x, light.sun.direction.y, light.sun.direction.z)).max(0);
  const direct = vec3(light.sun.color.r, light.sun.color.g, light.sun.color.b).mul(sun).mul(light.sun.intensity / 5.2);
  // The same cool light from the sky as in the WebGL game, dimmed at night. The colour of the horizon would turn a berg brown at golden hour.
  const fill = light.night?.fill ?? [1, 1, 1];
  const ambient = vec3(0.24 * fill[0], 0.38 * fill[1], 0.58 * fill[2]).mul(n.y.mul(0.35).add(0.65));
  const lit = body.mul(direct.add(ambient));
  const fractured = mix(lit, lit.mul(vec3(0.45, 0.65, 0.76)), crack.mul(middle).mul(0.6));
  const wet = smoothstep(0.3, rough.mul(0.9).add(0.9), positionWorld.y).oneMinus();
  const waterline = mix(fractured, fractured.mul(vec3(0.38, 0.65, 0.75)), wet.mul(0.6));
  const haze = mix(daylightHazeNode(distance), float(1),
    positionWorld.y.max(0).mul(-0.5).exp().mul(smoothstep(120, 400, distance)).mul(0.45));
  material.colorNode = mix(waterline, vec3(light.haze.r, light.haze.g, light.haze.b), haze);
  return material;
}

/** Borrow existing geometry. The returned mesh owns only its new material.
 * Caller must dispose the geometry through its original owner. */
export function createFarBergNodeMesh(geometry: BufferGeometry, quality: QualityName = 'medium', light: LightProfile = DAYLIGHT) {
  const position = geometry.getAttribute('position'), local = geometry.getAttribute('aLocal'), normal = geometry.getAttribute('normal');
  if (!position || position.itemSize !== 3 || !normal || normal.itemSize !== 3 || normal.count !== position.count ||
      !local || local.itemSize !== 4 || local.count !== position.count || !geometry.index) {
    throw Error('Invalid distant iceberg geometry contract');
  }
  const material = createFarBergNodeMaterial(quality, light);
  const mesh = new Mesh(geometry, material);
  return { mesh, dispose() { mesh.removeFromParent(); material.dispose(); } };
}
