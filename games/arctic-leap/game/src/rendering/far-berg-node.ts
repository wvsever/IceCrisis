import { Mesh, type BufferGeometry } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { attribute, cameraPosition, dFdx, dFdy, float, Fn, fwidth, If, mix, normalWorldGeometry, positionWorld, select, smoothstep, vec2, vec3 } from 'three/tsl';
import { DAYLIGHT, type LightProfile } from './light';
import { HORIZON_RISE } from './sky';
import { BERG_AIR } from './film';
import { atmosphericResponseNode, daylightHazeNode } from './webgpu-lighting';
import type { QualityName } from './quality';

/** The same hash and noise as the WebGL shader in scenery.ts, so that every crack and slab lies in the same place. */
const hash = Fn(([p]: [Node<'vec2'>]) => {
  const q = vec3(p.x, p.y, p.x).mul(0.1031).fract().toVar();
  q.addAssign(q.dot(q.yzx.add(33.33)));
  return q.x.add(q.y).mul(q.z).fract();
});
const noise = Fn(([p]: [Node<'vec2'>]) => {
  const i = p.floor().toVar(), f = p.fract().toVar(), u = f.mul(f).mul(vec2(3, 3).sub(f.mul(2))).toVar();
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), u.x),
    mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), u.x), u.y);
});
/** Ice breaks off in upright slabs: a lean for the slab at this place, and how close its edge is. */
const slab = Fn(([along, id]: [Node<'float'>, Node<'float'>]) => {
  const cell = along.floor().toVar(), at = along.sub(cell).toVar();
  const left = hash(vec2(cell, id)).mul(0.35).toVar(), right = hash(vec2(cell.add(1), id)).mul(0.35).add(1).toVar();
  If(at.lessThan(left), () => {
    cell.subAssign(1);
    right.assign(left);
    left.assign(hash(vec2(cell, id)).mul(0.35).sub(1));
  });
  return vec2(hash(vec2(cell, id.add(7))).mul(2).sub(1), at.sub(left).min(right.sub(at)));
});

/** The WebGPU counterpart of bergFragment in scenery.ts; change the two together.
 * No displacement, textures, new geometry, scene-global state or render pass.
 * The legacy material stays available to WebGLRenderer; this material is for
 * WebGPURenderer, including its WebGL backend. Aerial perspective is applied
 * exactly once here, rather than also through the scene's fogNode. */
export function createFarBergNodeMaterial(quality: QualityName = 'medium', light: LightProfile = DAYLIGHT) {
  const material = new MeshBasicNodeMaterial({ fog: false });
  const sunwards = vec3(light.sun.direction.x, light.sun.direction.y, light.sun.direction.z);
  const sunColor = vec3(light.sun.color.r, light.sun.color.g, light.sun.color.b);
  // Colours in the shade have to be dimmed at night, or they would glow.
  const fill = light.night?.fill ?? [1, 1, 1], dim = (r: number, g: number, b: number) => vec3(r * fill[0], g * fill[1], b * fill[2]);
  material.colorNode = Fn(() => {
    const local = attribute('aLocal', 'vec4'), world = positionWorld;
    const view = world.sub(cameraPosition).toVar(), distance = view.length().toVar(), smoothed = normalWorldGeometry.normalize().toVar();
    // Walls are broken faces, tops are rounded snow. The face looks to the same side as the smooth normal, also in the mirrored view of the water.
    const face = dFdx(world).cross(dFdy(world)).normalize().toVar();
    face.mulAssign(select(face.dot(smoothed).lessThan(0), float(-1), float(1)));
    // A ledge is level although the corners around it are not.
    const wall = smoothstep(0.35, 0.8, mix(smoothed.y, face.y, 0.6)).oneMinus().toVar(), id = local.z.mul(100).add(0.5).floor().mul(0.37).toVar();
    const n = mix(smoothed, face, wall.mul(0.85)).normalize().toVar(), facet = n.toVar();
    // Detail smaller than a pixel would shimmer.
    const pixel = fwidth(world).length().toVar(), fine = (quality === 'low' ? float(0) : smoothstep(0.15, 0.7, pixel).oneMinus()).toVar(), middle = smoothstep(0.6, 2.2, pixel).oneMinus().toVar();
    // Measured across the world and not along the outline, so no seam closes the circle. Cracks wander a little on their way down.
    const along = world.xz.dot(select(smoothed.x.abs().greaterThan(smoothed.z.abs()), vec2(0.35, 0.94), vec2(0.94, 0.35))).toVar(), up = local.y;
    const q = vec2(along.add(noise(vec2(along.mul(0.10), up.mul(0.16).add(id))).mul(3)).add(noise(vec2(along.mul(0.5).add(id), up.mul(0.8))).mul(0.5)), up).toVar();
    // Slabs have broken off at different heights: here a face is sharp, there it is worn smooth.
    const broken = smoothstep(0.30, 0.68, noise(vec2(along.mul(0.09).add(id.mul(3)), up.mul(0.17).add(id)))).toVar(), sharp = mix(float(0.25), float(1), broken).toVar();
    const big = slab(q.x.div(6.5), id).toVar(), small = slab(q.x.div(1.9), id.add(3)).toVar();
    const crack = sharp.mul(smoothstep(0, 0.05, big.y).oneMinus().mul(middle).max(smoothstep(0, 0.10, small.y).oneMinus().mul(fine).mul(0.6))).mul(wall).toVar();
    const side = vec3(n.z, 0, n.x.negate()).add(1e-4).normalize();
    n.assign(n.add(side.mul(wall).mul(sharp).mul(big.x.mul(middle).mul(0.70).add(small.x.mul(fine).mul(0.35)))).normalize());
    const p = world.xz.mul(0.35).toVar(), drift = noise(p).toVar();
    const rough = noise(q.mul(vec2(0.5, 0.8)).add(id)).mul(0.6).add(noise(q.mul(vec2(1.7, 2.3)).add(id)).mul(0.4)).toVar();
    n.assign(n.sub(vec3(noise(p.add(vec2(0.3, 0))).sub(drift), 0, noise(p.add(vec2(0, 0.3))).sub(drift)).mul(wall.oneMinus()).mul(0.5)).normalize());
    // Years of snow lie on the wall as faint level bands, and the newest layer is a white cap with a ragged lower edge.
    const layers = noise(vec2(q.x.mul(0.03).add(id), q.y.mul(1.1))).sub(0.5).toVar();
    const cap = smoothstep(0.80, 0.90, local.w.add(noise(vec2(q.x.mul(0.35), id)).sub(0.5).mul(0.10)).add(small.x.mul(0.05)));
    // Neither a leaning slab nor a narrow corner catches the sun on a side of the iceberg that is turned away from it: the wall around it is in the way.
    const sun = n.dot(sunwards).max(0).mul(smoothstep(-0.05, 0.20, facet.dot(sunwards))).mul(mix(float(1), smoothstep(0.10, 0.40, smoothed.xz.dot(sunwards.xz)), wall)), bare = wall.mul(cap.mul(0.85).oneMinus());
    const strata = q.y.mul(1.65).add(rough.mul(4)).add(layers.mul(0.65)).sin().mul(0.5).add(0.5);
    const ice = mix(vec3(0.24, 0.52, 0.76), vec3(0.70, 0.84, 0.93), rough.mul(0.7).add(0.12).add(layers.mul(0.7)).add(big.x.mul(broken).mul(0.16)).clamp(0, 1))
      .mul(smoothstep(0.65, 0.95, strata).mul(fine).mul(0.13).oneMinus());
    const exposed = bare.add(wall.oneMinus().mul(smoothstep(0.55, 0.8, drift)).mul(0.20)).clamp(0, 1);
    // Light from the sky is weaker on faces turned away from the sun, in the notch at the foot and beside a crack, so shaded walls keep their shape.
    const { x: sunX, z: sunZ } = light.sun.direction, turned = n.xz.dot(vec2(sunX, sunZ)).mul(0.36).add(n.xz.dot(vec2(-sunZ, sunX)).mul(0.32)).add(0.80);
    const open = mix(float(1), smoothstep(-0.05, 0.30, local.w).mul(0.45).add(0.55).mul(smoothstep(0, 0.22, big.y).oneMinus().mul(middle).mul(sharp).mul(0.30).oneMinus()), wall).toVar();
    const color = mix(vec3(0.86, 0.90, 0.94), ice, exposed)
      .mul(sunColor.mul(sun).mul(open).add(dim(0.24, 0.38, 0.58).mul(n.y.mul(0.35).add(0.65)).mul(mix(float(0.8), float(1), rough)).mul(turned).mul(open).mul(mix(vec3(1, 1, 1), vec3(0.72, 1, 1.18), exposed)))).toVar();
    // Cracks, veins and wet ice take a share of the light on the wall, so they stay darker than the wall in the shade and at night too.
    color.mulAssign(mix(vec3(1, 1, 1), vec3(0.22, 0.48, 0.66), crack.mul(0.75)));
    // Old meltwater has frozen into a few clear blue veins, which run down the wall.
    const vein = noise(vec2(q.x.mul(0.07).add(up.mul(0.03)), up.mul(0.012)).add(id.mul(5))).sub(0.5).abs();
    color.mulAssign(mix(vec3(1, 1, 1), vec3(0.35, 0.72, 0.95), smoothstep(0.004, 0.022, vein).oneMinus().mul(wall).mul(middle).mul(0.5)));
    // Washed smooth and wet by the sea.
    const wet = smoothstep(0.3, rough.mul(0.9).add(0.9), world.y).oneMinus();
    color.mulAssign(mix(vec3(1, 1, 1), vec3(0.28, 0.58, 0.68), wet.mul(0.75)));
    // Thinner air than over the water: the painted land behind keeps more of its contrast, and an iceberg must not look farther away than the land.
    const haze = mix(daylightHazeNode(distance.mul(BERG_AIR)), float(1), world.y.max(0).mul(-0.5).exp().mul(smoothstep(120, 400, distance)).mul(0.20));
    return mix(color, horizonNode(view, light), haze);
  })();
  return material;
}

/** What the sky shows just above the horizon in this direction: horizonRadiance of sky.ts, which the painted land fades to as well. */
function horizonNode(view: Node<'vec3'>, light: LightProfile): Node<'vec3'> {
  const { horizon, middle, zenith, glow } = light.sky, h = HORIZON_RISE, a = 1 - Math.exp(-h * 8), b = 1 - Math.exp(-h * 1.5);
  const clear = (i: 0 | 1 | 2) => (horizon[i] * (1 - a) + middle[i] * a) * (1 - b) + zenith[i] * b;
  const { x, y, z } = light.sun.direction, cosine = view.xz.normalize().dot(vec2(x, z)).add(h * y);
  const { molecular, aerosol } = atmosphericResponseNode(float(h), cosine);
  return vec3(clear(0), clear(1), clear(2)).mul(molecular).add(vec3(glow[0], glow[1], glow[2]).mul(aerosol));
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
