// Stands in for a module such as games/ice-race/src/view/harbour-objects.ts: the same things at the same places, but as Factory objects.
import { BufferAttribute, Color, DoubleSide, Group, LoadingManager, LOD, Matrix4, Mesh, NodeMaterial, Vector3 } from 'three/webgpu';
import { uniform, attribute, cameraPosition, cameraViewMatrix, context, float, mix, modelWorldMatrixInverse, normalize, normalWorldGeometry, positionWorld, smoothstep, texture, vec3, vec4 } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createNoiseTexture } from '../../runtime/src/noise.js';
import { createStructureMaterial, createSurfaceTextures, normalizeSurfaces, STRUCTURE_MATERIAL } from '../../runtime/src/structure.js';
import { parseLodNode, projectedErrorPixels } from '../../runtime/src/lod.js';
import { LEFT_OUT, SCREENS } from './parts.js';

/** Window light in cd/m2 times this gives light in the game, whose sun is not measured in lux. */
const LAMPS = 1 / 420;
/** Numbers of surfaces, and the least light behind glass at dusk, of 255: a bridge has its instruments, an empty room the light from the corridor. */
const GLASS = 9, SNOW = 10, ICE = 11, FAINT = 28;
const AT_REST = new Matrix4();
/** Two programs give a corner exactly the same place on the screen only when both ask for that. */
const EXACT = context({ invariant: true });
const HALF_TURN = new Matrix4().makeRotationY(Math.PI);

/** What the Factory's landscape gives its structures, here made from the noise alone so that the snow has the colour of the game's. What `sails` takes its patterns along. */
function shared(noise, sails) {
  const mask = attribute('_afmask', 'vec4'), N = normalWorldGeometry, turned = v => modelWorldMatrixInverse.mul(v).xyz.toVar(), P = sails ? turned(vec4(positionWorld, 1)) : positionWorld, away = positionWorld.sub(cameraPosition).length();
  const w = (a => a.div(a.x.add(a.y).add(a.z)).toVar())((sails ? turned(vec4(N, 0)) : N).abs().pow(5)), fields = new Map();
  const macro = (metres, channel) => {
    const size = metres < 70 ? 36 : 140;
    if (!fields.has(size)) { const p = P.div(size); fields.set(size, texture(noise, p.zy).mul(w.x).add(texture(noise, p.xz.add(0.37)).mul(w.y)).add(texture(noise, p.xy.add(0.71)).mul(w.z)).toVar()); }
    return fields.get(size)[channel];
  };
  const snowSurface = () => {
    const near = smoothstep(60, 8, away), at = p => texture(noise, P.xz.div(p)), a = at(5.3), b = at(1.1);
    const lean = vec3(a.r.sub(0.5), 0, a.g.sub(0.5)).mul(0.5).add(vec3(b.b.sub(0.5), 0, b.a.sub(0.5)).mul(0.35).mul(near));
    return { color: mix(vec3(0.68, 0.76, 0.85), vec3(0.8, 0.85, 0.9), a.b.mul(0.6).add(macro(36, 'r').mul(0.5))), roughness: float(0.9), bump: lean };
  };
  const snowCover = (breakup = 0.6, { edge = float(0), relief = float(0) } = {}) => {
    const ragged = macro(140, 'r').mul(0.5).add(macro(36, 'b').mul(0.5)).sub(0.5).toVar(), crumbs = macro(36, 'g').sub(0.5).add(edge).toVar();
    const amount = mask.r.sub(0.5).add(ragged.mul(breakup)).add(crumbs.mul(0.4)), lie = N.y.add(relief).sub(0.4).add(ragged.mul(0.4)).add(crumbs.mul(0.2)), soft = 0.025;
    return smoothstep(-soft, soft, amount).mul(smoothstep(-soft, soft, lie)).mul(mask.b.mul(1.4).oneMinus().saturate()).toVar();
  };
  const finish = (m, { color, roughness, bump, ao, normal = N }) => {
    m.colorNode = color; m.roughnessNode = roughness.clamp(0.06, 1); m.aoNode = ao; m.shadowSide = DoubleSide;
    m.normalNode = normalize(cameraViewMatrix.transformDirection(normalize(normal.add(bump)))); return m;
  };
  return { mask, macro, snowSurface, snowCover, finish, place: P };
}

/** Gets a shape ready for dusk: no window is quite dark, and every point has its colour in linear light, as the mirror in the water reads it. Windows count for much more than paint. */
function dusk(g, lamps) {
  const tint = g.attributes._aftint, mask = g.attributes._afmask, colour = new Float32Array(tint.count * 3), c = new Color(), own = tint.clone();
  for (let n = 0; n < tint.count; n++) {
    const surface = Math.round(mask.getW(n) * 255); c.setRGB(tint.getX(n), tint.getY(n), tint.getZ(n), 'srgb');
    if (surface === GLASS) { const light = Math.max(FAINT / 255, tint.getW(n)); own.setW(n, light); c.multiplyScalar(light * lamps * 2.5); }
    else if (surface === SNOW || surface === ICE || (mask.getX(n) > 0.6 && g.attributes.normal.getY(n) > 0.6)) c.setRGB(0.62, 0.7, 0.8);
    c.toArray(colour, n * 3);
  }
  return g.clone().setAttribute('_aftint', own).setAttribute('color', new BufferAttribute(colour, 3));
}

/** The same shape without the triangles that parts.js leaves out. */
function without(geometry, matrix, { under, boxes }) {
  const at = geometry.attributes.position, index = geometry.index, kept = [], p = [new Vector3(), new Vector3(), new Vector3()];
  for (let t = 0; t < index.count; t += 3) {
    p.forEach((v, n) => v.fromBufferAttribute(at, index.getX(t + n)).applyMatrix4(matrix));
    if (!(p.some(v => v.y < under) && boxes.some(([x0, x1, z0, z1]) => p.every(v => v.x > x0 && v.x < x1 && v.z > z0 && v.z < z1)))) kept.push(index.getX(t), index.getX(t + 1), index.getX(t + 2));
  }
  const g = geometry.clone(); g.setIndex(kept); return g;
}

const read = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };

/** `source`: where the files of this landscape are. `PARTS`: which part stands for each thing, see parts.js. `lamps`: how many times as strong the light behind the windows is, for a landscape at dusk. `sails`: things that move. */
export async function open(source, PARTS, { lamps = 0, sails = [] } = {}) {
  const manager = new LoadingManager(); manager.setURLModifier(url => { throw new Error(`An object tried to load ${url}`); });
  const loader = new GLTFLoader(manager), parts = new Map(), wanted = new Set(Object.values(PARTS).flat());
  const [scenes, images] = await Promise.all([
    Promise.all(source.models.map(async url => (await loader.parseAsync((await read(url)).buffer, '')).scene)),
    Promise.all(Object.entries(source.images).map(async ([path, url]) => [path, await read(url)])).then(list => new Map(list)),
  ]);
  // A ship that moves a little looks up its shadow where it lay when that was drawn; see `Ship` in the game's slalom.ts. A landscape with things that sail does without: its surfaces already hand over as much from corner to pixel as a graphics card takes.
  const rest = uniform(new Matrix4()).onObjectUpdate(({ object }) => object.userData.rest ?? AT_REST);
  const surfaces = await createSurfaceTextures(normalizeSurfaces(source.surfaces), path => images.get(path), 8), noise = createNoiseTexture();
  const [material, afloat] = [false, true].map(own => { if (own && !sails.length) return null; const m = createStructureMaterial(surfaces, shared(noise, own)); m.userData.exposure.value = LAMPS * (lamps || 1); m.contextNode = EXACT; if (!sails.length) m.receivedShadowPositionNode = rest.mul(vec4(positionWorld, 1)).xyz; return m; });
  // Only how far away it is. Drawn before all else, it keeps the card from working out what stands behind it: the beams of a platform or the decks of a ship hide many others, and water.
  const screen = new NodeMaterial(); screen.name = 'screen'; screen.colorWrite = false; screen.fog = screen.lights = false; screen.contextNode = EXACT;
  for (const scene of scenes) {
    scene.updateMatrixWorld(true);
    scene.traverse(node => {
      const found = parseLodNode(node.userData.name); if (!found) return;
      const { part, lod } = found; if (!wanted.has(part)) return;
      const levels = parts.get(part) ?? []; parts.set(part, levels); levels[lod] = [];
      node.traverse(o => { if (!o.isMesh) return; if (o.material.name !== STRUCTURE_MATERIAL) throw new Error(`${part}: unknown material ${o.material.name}`); const own = new Matrix4().multiplyMatrices(HALF_TURN, o.matrixWorld), shape = LEFT_OUT[part] ? without(o.geometry, own, LEFT_OUT[part]) : o.geometry; levels[lod].push([lamps ? dusk(shape, lamps) : shape, own]); });
    });
  }
  for (const part of wanted) if (parts.get(part)?.length !== 3) throw new Error(`${part} does not have three levels of detail`);

  const placed = [], here = new Vector3();
  return {
    /** Every object is on its own, so that those out of sight are not drawn. `place` counts on, so a pair of things gets different colours. */
    place(thing, at) {
      const root = new Group();
      at.forEach((matrix, n) => {
        const part = PARTS[thing][n % PARTS[thing].length], lod = new LOD(); lod.autoUpdate = false;
        parts.get(part).forEach((meshes, level) => {
          const g = new Group(); g.visible = level === 0;
          for (const [geometry, own] of meshes) { const m = new Mesh(geometry, sails.includes(thing) ? afloat : material); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.matrix.copy(own); g.add(m);
            if (SCREENS.has(part)) { const first = new Mesh(geometry, screen); first.renderOrder = -1; first.userData.mirrored = false; first.matrixAutoUpdate = false; first.matrix.copy(own); g.add(first); }
          }
          lod.levels.push({ object: g, distance: 0, hysteresis: 0 }); lod.add(g);
        });
        matrix.decompose(lod.position, lod.quaternion, lod.scale); root.add(lod);
        const box = parts.get(part)[0][0][0]; box.computeBoundingSphere(); placed.push({ lod, errors: source.errors[part], reach: box.boundingSphere.radius, level: 0 });
      });
      return root;
    },
    /** The simplest level that is nowhere a pixel off. It goes back a little later than it came, so it does not flicker. */
    update(eye, tall) {
      for (const p of placed) {
        const far = Math.max(1, p.lod.getWorldPosition(here).distanceTo(eye) - p.reach);
        let level = 0; p.errors.forEach((error, n) => { if (projectedErrorPixels(error, far, 53.13, tall) <= (n > p.level ? 0.9 : 1)) level = n; });
        if (level !== p.level) { p.level = level; p.lod.children.forEach((c, n) => { c.visible = n === level; }); }
      }
    },
  };
}
