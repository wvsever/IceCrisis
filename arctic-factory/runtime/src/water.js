// Calm fjord water: planar reflection, Fresnel, depth tint, restrained shore and floe foam.
//
// three's reflector() builds its oblique near plane for a conventional depth range and does not handle
// reversedDepthBuffer, which this runtime needs for the 14 km view. The mirror pass below is therefore
// done here, with the oblique plane expressed for both depth conventions.
import {
  Color, DoubleSide, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, OrthographicCamera,
  PerspectiveCamera, Plane, PlaneGeometry, RenderTarget, Vector2, Vector3, Vector4, WebGPUCoordinateSystem,
} from 'three/webgpu';
import {
  Fn, attribute, cameraPosition, cameraViewMatrix, float, frontFacing, max, mix, normalize, positionWorld, pow, reflect, screenSize, screenUV, smoothstep, texture, textureSize, uniform, vec2, vec3, vec4,
} from 'three/tsl';

import { absorptionExpression } from '../../../arctic-engine/tsl/absorption.mjs';
import { WATER_IOR, WATER_PROFILES, validateWaterOpticalProfile, waterOpticalPathNode, submergedIceRadianceNode } from './water-optics.js';

import { shoreFoamCoverage, validateShoreFoamProfile } from './shore-foam.js';

import { reflectionAxisConfidence } from '../../../arctic-engine/water/reflection-confidence.mjs';
import { validateReflectionProfile } from './water-reflection.js';

import { getSeaState, seaWhitecapCoverage } from './sea-state.js';

// Red carries metres: where nothing was drawn the sea is deep and open.
const SEABED_CLEAR = new Color(-200, 0, 0);
/** Draw over what the target already holds. */
const KEEP = Symbol('keep');

/** Third row of a projection whose near plane is replaced by a view-space plane (Lengyel). */
export function obliqueProjection(projection, plane, { reversedDepth = false, zeroToOne = true } = {}) {
  const m = projection.elements;
  const q = new Vector4((Math.sign(plane.x) + m[8]) / m[0], (Math.sign(plane.y) + m[9]) / m[5], -1, 0);
  // Far corner opposite the plane, taken at infinity: independent of the depth convention.
  const c = plane.clone().multiplyScalar(1 / (plane.x * q.x + plane.y * q.y + plane.z * q.z));
  const out = projection.clone(), o = out.elements;
  if (reversedDepth) { o[2] = -c.x; o[6] = -c.y; o[10] = -1 - c.z; o[14] = -c.w; }
  else if (zeroToOne) { o[2] = c.x; o[6] = c.y; o[10] = c.z; o[14] = c.w; }
  else { o[2] = 2 * c.x; o[6] = 2 * c.y; o[10] = 2 * c.z + 1; o[14] = 2 * c.w; }
  return out;
}

export function createWater(atmosphere, noise, waves, { reflectionScale = 0.5, extent = 60000, opticalProfile = 'legacy', shoreFoamProfile = 'legacy', reflectionProfile = 'legacy', seaState = 'legacy' } = {}) {
  const sea = getSeaState(seaState);
  validateReflectionProfile(reflectionProfile);
  validateShoreFoamProfile(shoreFoamProfile);
  validateWaterOpticalProfile(opticalProfile);
  const reflection = new RenderTarget(16, 16, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  // Top-down height of everything solid: a wide map for depth tint, a fine one around the camera for contact.
  const bake = () => new RenderTarget(2048, 2048, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  const wide = { target: bake(), window: uniform(new Vector4(0, 0, 16000, 0)) }, fine = { target: bake(), window: uniform(new Vector4(0, 0, 900, 0)) };
  const projectionScale = uniform(1), phase = uniform(0);
  const u = atmosphere.uniforms;

  const material = new MeshStandardNodeMaterial({ name: 'af-water', metalness: 0 });
  material.envNode = vec3(0); // sky light is added explicitly below, reflections come from the mirror pass
  const mapUv = m => positionWorld.xz.sub(m.window.xy).div(m.window.z).add(0.5);
  const inside = uv => { const d = uv.sub(0.5).abs(); return smoothstep(0.5, 0.46, max(d.x, d.y)); };

  const distance = positionWorld.sub(cameraPosition).length().toVar();
  const view = normalize(cameraPosition.sub(positionWorld)).toVar();
  // Several wave scales; mip mapping averages out what a pixel cannot resolve.
  const layer = (metres, sx, sy, weight, blur) => {
    const t = texture(waves, positionWorld.xz.div(metres).add(vec2(sx, sy).mul(phase.mul(sea.speed))));
    return (blur ? t.bias(blur) : t).rg.mul(2).sub(1).mul(weight);
  };
  // Broad wind lanes contain smaller patches of capillary chop; retain sheltered mirror patches.
  const lanes = texture(noise, positionWorld.xz.div(vec2(1900, 900)).add(0.13)).r;
  const patches = texture(noise, positionWorld.xz.div(vec2(115, 48)).add(vec2(0.37, 0.81))).g;
  const wind = mix(sea.windMin, sea.windMax, smoothstep(0.22, 0.78, mix(lanes, patches, 0.45))).toVar();
  const slope = layer(0.83, 0.11, 0.07, 0.022).add(layer(2.3, 0.05, 0.09, 0.036)).add(layer(7.3, 0.021, 0.034, 0.055)).add(layer(29, -0.008, 0.017, 0.05)).add(layer(131, 0.003, 0.006, 0.035)).mul(wind).toVar();
  // Mirror images break up on the short waves. Long ones alone would draw them out into marbled curls.
  const ripple = layer(0.83, 0.11, 0.07, 0.072, 0.2).add(layer(2.3, 0.05, 0.09, 0.064, 0.4)).add(layer(7.3, 0.021, 0.034, 0.03, 1)).add(layer(29, -0.008, 0.017, 0.015, 1)).add(layer(131, 0.003, 0.006, 0.012, 0.5)).mul(wind).toVar();
  const lost = smoothstep(80, 3500, distance).mul(wind).toVar(); // slope variance hidden below the pixel scale
  const normal = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();

  const nearUv = mapUv(fine), wideUv = mapUv(wide), useNear = inside(nearUv).toVar();
  const seabed = mix(mix(float(-60), texture(wide.target.texture, wideUv).r, inside(wideUv)), texture(fine.target.texture, nearUv).r, useNear);
  const depth = max(seabed.negate(), 0);
  // Blurred solidity gives a proximity value next to shores and floes.
  const contact = texture(fine.target.texture, nearUv).level(2.4).g.mul(0.6).add(texture(fine.target.texture, nearUv).level(4.2).g.mul(0.4)).mul(useNear);

  const facing = max(view.dot(normal), 0);
  const grazing = max(facing, lost.mul(0.05).add(0.012));
  const fresnel = float(0.02).add(float(0.98).mul(pow(grazing.oneMinus(), 5))).toVar();

  const reflected = Fn(() => {
    // Where a ray off the ripple meets the mirrored view, if all it can hit is far away. At a flat angle a wave moves the
    // image up and down a lot and hardly sideways: that is why reflections on water break into level dashes.
    const off = reflect(view.negate(), normalize(vec3(ripple.x.negate(), 1, ripple.y.negate()))).toVar();
    const seen = way => { const v = cameraViewMatrix.transformDirection(way); return v.xy.div(v.z.negate().max(0.05)).mul(vec2(projectionScale.div(screenSize.x.div(screenSize.y)), projectionScale.negate())).mul(0.5); };
    const moved = seen(vec3(off.x, off.y.abs().negate(), off.z)).sub(seen(view.negate())).toVar();
    // Far away only facets leaning towards the viewer are seen, and nothing may sample across the waterline.
    const down = mix(moved.y, moved.y.mul(moved.y).add(2.5e-5).sqrt(), /* rounded: a crease here would draw contours */ smoothstep(40, 400, distance));
    const uv = vec2(screenUV.x.oneMinus(), screenUV.y).add(vec2(moved.x.negate(), down)).toVar();
    // A ripple steep enough to fold the mirror image over itself draws a bright contour around every dark shape. Real
    // eyes and pixels average across such folds, so the image is filtered over the spread of the slopes themselves.
    const spread = projectionScale.mul(wind).mul(0.012).mul(smoothstep(0, 60, distance).mul(0.45).add(0.55)).toVar();
    // Where neighbouring pixels see distant parts of the image, the mip level has to cover the gap.
    const texels = vec2(textureSize(texture(reflection.texture), 0)), step = max(uv.dFdx().mul(texels).length(), uv.dFdy().mul(texels).length());
    const level = max(lost.mul(1.4).add(0.8), step.max(1).log2().add(0.6)).min(5).toVar();
    // Blurred samples also reach past the waterline into empty mirror sky: step away by their footprint.
    uv.y.addAssign(level.mul(0.0055).add(0.0035));
    // Unresolved waves stretch reflections towards the viewer, not sideways.
    const smear = lost.mul(0.02).add(spread.mul(0.5));
    // The taps slide with the finest ripples, which hides their spacing.
    const slide = moved.x.mul(0.15), jitter = texture(noise, positionWorld.xz.div(vec2(5.3, 2.1))).a.mul(0.7);
    const TAPS = [[0, 0.16], [0.6, 0.19], [1.2, 0.18], [1.9, 0.15], [2.7, 0.12], [3.5, 0.09], [4.4, 0.07], [5.4, 0.04]];
    const tapUv = (o, i) => vec2(uv.x.add(slide.mul(i % 2 ? 1 : -1)), uv.y.add(smear.mul(jitter.add(o))));
    if (reflectionProfile === 'legacy') {
      return TAPS.map(([o, w], i) => texture(reflection.texture, tapUv(o, i).clamp(0.002, 0.998)).level(level).rgb.mul(w)).reduce((x, y) => x.add(y));
    }
    // Per-tap confidence comes from the actual unclamped coordinate and mip footprint.
    // Always read the texture at a bounded coordinate; do not extend edge radiance.
    const footprint = vec2(pow(float(2), level).mul(2)).div(texels.max(vec2(1))).toVar();
    const taps = TAPS.map(([o, w], i) => {
      const at = tapUv(o, i).toVar();
      const confidence = reflectionAxisConfidence(at.x, footprint.x).mul(reflectionAxisConfidence(at.y, footprint.y)).toVar();
      const colour = texture(reflection.texture, at.clamp(0, 1)).level(level).rgb;
      return vec4(colour.mul(confidence), confidence).mul(w);
    }).reduce((x, y) => x.add(y)).toVar();
    // One directional projected-sky evaluation for the missing weighted coverage.
    // Sky below the geometric horizon is approximated by the horizon radiance.
    const dir = normalize(vec3(off.x, off.y.max(0.001), off.z)).toVar();
    const fallback = atmosphere.skyRadiance(dir);
    return taps.rgb.add(fallback.mul(taps.a.clamp(0, 1).oneMinus()));
  })();

  const deep = vec3(0.0065, 0.021, 0.027), shallow = vec3(0.030, 0.066, 0.066);
  // Experimental DEV body optics: attenuate the shallow contribution channel by channel.
  // Use the flat interface for the optical path; the existing surface normals still drive reflection.
  // Deep colour approximates in-scattering; no measured seabed radiance or raycast is implied.
  const bed = opticalProfile === 'legacy' ? mix(deep, shallow, float(depth).div(-7).exp()) :
    deep.add(shallow.sub(deep).mul(absorptionExpression(vec3(...WATER_PROFILES[opticalProfile]),
      waterOpticalPathNode(depth, view.y), vec3(0, 0, 0))));
  // The foot of floes and bergs glows through the water. The refracted sight line is followed down in short steps over
  // the baked depth of ice. Light crosses the water twice and scatters on the way, so deep ice fades into the sea.
  const sight = view.xz.negate().div(float(1.77).sub(view.xz.dot(view.xz)).sqrt()).add(slope.mul(1.2)).toVar();
  const legacySunken = Fn(() => {
    const lit = vec4(0).toVar();
    for (const [d, blur] of [[1.5, 3.4], [1.1, 3], [0.78, 2.7], [0.5, 2.3], [0.28, 1.7], [0.1, 0.8]]) { // the shallowest hit covers those below; murk blurs deep ones, which also hides the steps
      const at = texture(fine.target.texture, nearUv.add(sight.mul(d).div(fine.window.z))).level(blur).b.toVar();
      const hit = smoothstep(-0.36, 0.12, at.sub(1 - d / 3));
      lit.assign(mix(lit, vec4(vec3(0.70, 0.20, 0.17).mul(-2 * d).exp().mul(vec3(0.17, 0.32, 0.34)), 0.85 * Math.exp(-0.55 * d)), hit));
    }
    return lit.mul(useNear);
  })().toVar();
  // The experimental profiles use the same six baked ice sections and the same refraction
  // convention as the bed optics. Composite each hit over water in linear light.
  // Unlike the legacy RGBA accumulator, this fades to the undisturbed body at map edges.
  const body = (opticalProfile === 'legacy' ? mix(bed, legacySunken.rgb, legacySunken.a) : Fn(() => {
    const refractedSight = view.xz.negate().div(float(WATER_IOR ** 2).sub(view.xz.dot(view.xz).min(1)).sqrt()).toVar();
    const pathPerMetre = waterOpticalPathNode(float(1), view.y).toVar();
    const extinction = vec3(...WATER_PROFILES[opticalProfile]);
    // Representative diffuse ice contribution, not a measured ice BRDF.
    const ice = vec3(0.12, 0.16, 0.18);
    const lit = vec3(bed).toVar();
    for (const [d, blur] of [[1.5, 3.4], [1.1, 3], [0.78, 2.7], [0.5, 2.3], [0.28, 1.7], [0.1, 0.8]]) {
      const uv = nearUv.add(refractedSight.mul(d).div(fine.window.z)).toVar();
      const at = texture(fine.target.texture, uv.clamp(0, 1)).level(blur).b;
      // Preserve the baked ice mask; reject displaced samples outside its valid extent.
      const hit = smoothstep(-0.36, 0.12, at.sub(1 - d / 3)).mul(inside(uv)).mul(0.85);
      const transmission = absorptionExpression(extinction, pathPerMetre.mul(d), vec3(0, 0, 0));
      lit.assign(mix(lit, submergedIceRadianceNode(bed, ice, transmission), hit));
    }
    return mix(bed, lit, useNear);
  })()).toVar();
  // Broken slush next to ice and rock: contact only sets how likely it is, two noises decide where.
  const froth = texture(noise, positionWorld.xz.div(17).add(slope.mul(0.4))).b.mul(0.55).add(texture(noise, positionWorld.xz.div(3.1).add(slope)).g.mul(0.45));
  const seam = texture(fine.target.texture, nearUv).level(1.3).toVar();
  const legacyFoam = smoothstep(0, 0.16, froth.add(contact.mul(0.42)).sub(0.80)).mul(smoothstep(0.04, 0.4, contact)).mul(0.5)
    // A hand-wide seam of slush and wet rime where the water touches ice; on rock only traces of it, or it reads as a drawn line.
    .max(smoothstep(0.10, 0.42, seam.g).mul(useNear).mul(smoothstep(0.46, 0.66, froth)).mul(smoothstep(0, 0.25, seam.b).mul(0.25).add(0.15))).toVar();
  // Independent DEV candidate: two drifting, cross-oriented noise fields break the
  // shoreline into patches, modulated by shallow depth and local wind. Keep ice rime.
  const contactFoam = (shoreFoamProfile === 'legacy' ? legacyFoam : (() => {
    const p = positionWorld.xz;
    const old = texture(noise, p.div(vec2(8, 3)).add(phase.mul(vec2(0.012, 0.007)))).b;
    const young = texture(noise, vec2(p.y, p.x.negate()).div(vec2(2.4, 1.1)).add(phase.mul(vec2(-0.016, 0.013)))).g;
    const lace = old.mul(0.55).add(young.mul(0.45));
    const rockFoam = shoreFoamCoverage(contact, depth, seam.b, wind, lace, useNear, smoothstep);
    // Existing ice rime, distinct from shallow rock wash. Retain the localized ice edge.
    const iceFoam = legacyFoam.mul(smoothstep(0.03, 0.22, seam.b));
    return rockFoam.max(iceFoam);
  })()).toVar();
  // Open-water whitecaps are a bounded visual coverage approximation, not breaking geometry.
  const foam = (sea.whitecapMax === 0 ? contactFoam : contactFoam.max(
    seaWhitecapCoverage(wind, froth, contact, depth, sea.whitecapMax, smoothstep))).toVar();
  // Under the lip little sky or sun arrives: the last hand's breadth of water before the ice is dark, which seats it.
  const nook = smoothstep(0.04, 0.55, seam.g).mul(smoothstep(0.05, 0.3, seam.b)).mul(useNear).mul(0.6).oneMinus().toVar();

  const albedo = mix(body, vec3(0.62, 0.66, 0.68), foam);
  // Light entering water spreads sideways before it returns: a cast shadow dims the body only in part.
  material.colorNode = mix(body.mul(0.45), albedo, foam).mul(nook);
  // Local wind also broadens highlights where short slopes are averaged by mip filtering.
  material.roughnessNode = mix(lost.mul(0.17).add(wind.mul(0.045)).add(0.065).min(1), 0.7, foam);
  material.normalNode = normalize(cameraViewMatrix.transformDirection(normal));
  material.emissiveNode = reflected.mul(fresnel).mul(foam.oneMinus()).add(albedo.mul(vec3(u.ambient)).div(Math.PI)).mul(nook);

  // Multisampled shoreline pixels are shaded at their centre, which can lie under the mountain. Terrain is an open
  // sheet, so such a point may see the sun; test the shadow on the ground above it instead.
  material.receivedShadowPositionNode = positionWorld.add(vec3(0, 1, 0).mul(max(seabed, 0).mul(1.02)));

  const surface = new Mesh(waterGrid(extent), material);
  surface.name = 'water'; surface.receiveShadow = true; surface.frustumCulled = false;

  const heightMaterial = new MeshBasicNodeMaterial({ name: 'af-water-bake', fog: false });
  // Red: height, green: solid at the waterline, blue: ice, 1 at the surface to 0 at 3 m down. Mask A, the light path, tells it from rock.
  // The foot of a floe is no shoal, so red has the open sea there; its outline would be drawn hard. `sunken` shows it, from blue.
  const icy = smoothstep(0.1, 0.2, attribute('_afmask', 'vec4').w);
  heightMaterial.fragmentNode = vec4(mix(positionWorld.y, float(SEABED_CLEAR.r), icy.mul(smoothstep(0, -0.1, positionWorld.y))), smoothstep(-0.25, 0.05, positionWorld.y), icy.mul(positionWorld.y.div(3).add(1).saturate()), 1);
  // Ice afloat is a closed shell, cut at sea level by the camera's near plane. Where the cut shows a back face the water
  // meets ice; a front face is ice below. From full height, an overhanging lip would pass for ice at the waterline.
  const floatMaterial = new MeshBasicNodeMaterial({ name: 'af-water-bake-afloat', fog: false, side: DoubleSide });
  floatMaterial.fragmentNode = frontFacing.select(heightMaterial.fragmentNode, vec4(SEABED_CLEAR.r, 1, 1, 1));

  const mirror = new PerspectiveCamera();
  const hidden = (scene, renderer, target, camera, clear, changes) => {
    const saved = { background: scene.backgroundNode, override: scene.overrideMaterial, target: renderer.getRenderTarget(), alpha: renderer.getClearAlpha(), visible: surface.visible, clears: renderer.autoClearColor };
    const color = renderer.getClearColor(new Color());
    surface.visible = false;
    Object.assign(scene, changes);
    if (clear === KEEP) renderer.autoClearColor = false;
    try {
      if (clear && clear !== KEEP) renderer.setClearColor(clear.color, clear.alpha);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(saved.target); renderer.setClearColor(color, saved.alpha); renderer.autoClearColor = saved.clears;
      scene.backgroundNode = saved.background; scene.overrideMaterial = saved.override; surface.visible = saved.visible;
    }
  };

  return {
    surface, reflectionTarget: reflection,
    setTime(seconds) { phase.value = seconds; },
    /** Bakes solid heights: once for the landscape, and again near each new camera. */
    bakeHeights(renderer, scene, camera, bounds, { structures = [], afloat = [], solid = [] } = {}) {
      // Seen from above, a deck, a boom or a hull would pass for a shore and draw surf under its whole outline.
      const show = (list, visible) => { for (const o of list) o.visible = visible; };
      show(structures, false);
      const size = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z, 100) * 1.02;
      wide.window.value.set((bounds.min.x + bounds.max.x) / 2, (bounds.min.z + bounds.max.z) / 2, size, 0);
      const ahead = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize();
      const span = 260 + 6 * Math.min(140, Math.max(0, camera.position.y));
      fine.window.value.set(camera.position.x + ahead.x * span * 0.42, camera.position.z + ahead.z * span * 0.42, span, 0);
      for (const { target, window } of [wide, fine]) {
        const w = window.value, half = w.z / 2, top = bounds.max.y + 10;
        const above = y => {
          const ortho = new OrthographicCamera(-half, half, half, -half, 1, y - bounds.min.y + 20);
          ortho.position.set(w.x, y, w.y); ortho.up.set(0, 0, -1); ortho.lookAt(w.x, 0, w.y); ortho.updateMatrixWorld();
          return ortho;
        };
        const fog = scene.fogNode; scene.fogNode = null;
        show(afloat, false);
        hidden(scene, renderer, target, above(top), { color: SEABED_CLEAR, alpha: 1 }, { backgroundNode: null, overrideMaterial: heightMaterial });
        show(afloat, true);
        if (afloat.length) { show(solid, false); hidden(scene, renderer, target, above(1), KEEP, { backgroundNode: null, overrideMaterial: floatMaterial }); show(solid, true); }
        scene.fogNode = fog;
      }
      show(structures, true);
    },
    /** Renders the scene mirrored at sea level, clipped to what lies above the water. */
    renderReflection(renderer, scene, camera) {
      surface.position.set(camera.position.x, 0, camera.position.z); surface.updateMatrixWorld();
      const size = renderer.getDrawingBufferSize(new Vector2());
      reflection.setSize(Math.max(16, Math.round(size.x * reflectionScale)), Math.max(16, Math.round(size.y * reflectionScale)));
      projectionScale.value = 1 / Math.tan(camera.fov * Math.PI / 360);
      if (camera.position.y <= 0) throw new Error('Water needs the camera above sea level');
      camera.updateMatrixWorld();
      const eye = camera.position, forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion), up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      mirror.position.set(eye.x, -eye.y, eye.z);
      // Negated mirrored up keeps the winding; the image comes out flipped left to right only.
      mirror.up.set(up.x, -up.y, up.z);
      mirror.lookAt(eye.x + forward.x, -eye.y - forward.y, eye.z + forward.z);
      mirror.coordinateSystem = camera.coordinateSystem; mirror._reversedDepth = camera.reversedDepth;
      mirror.fov = camera.fov; mirror.aspect = camera.aspect; mirror.near = camera.near; mirror.far = camera.far;
      mirror.updateProjectionMatrix(); mirror.updateMatrixWorld();
      const plane = new Plane(new Vector3(0, 1, 0), -0.02).applyMatrix4(mirror.matrixWorldInverse);
      // The inverse stays that of the plain frustum: shadow cascades are fitted from it.
      mirror.projectionMatrix.copy(obliqueProjection(mirror.projectionMatrix, new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant),
        { reversedDepth: camera.reversedDepth, zeroToOne: camera.coordinateSystem === WebGPUCoordinateSystem }));
      hidden(scene, renderer, reflection, mirror, null, {});
    },
    dispose() { surface.geometry.dispose(); material.dispose(); heightMaterial.dispose(); floatMaterial.dispose(); for (const t of [reflection, wide.target, fine.target]) t.dispose(); },
  };
}

/** Cells grow with distance from the centre, so no triangle near the viewer is kilometres long. */
function waterGrid(extent, n = 64, first = 8) {
  const g = new PlaneGeometry(2, 2, 2 * n, 2 * n).rotateX(-Math.PI / 2), p = g.attributes.position, k = Math.log(extent / 2 / first + 1);
  const map = t => Math.sign(t) * first * (Math.exp(Math.abs(t) * k) - 1);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, map(p.getX(i)), 0, map(p.getZ(i)));
  return g;
}
