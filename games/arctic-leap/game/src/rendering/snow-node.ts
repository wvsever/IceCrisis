import { MeshStandardMaterial, Vector2, Vector4, type Mesh, type Object3D } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  abs, bumpMap, cameraPosition, dot, float, materialAO, materialColor, materialNormal, materialRoughness, max, min, mix,
  normalWorldGeometry, positionLocal, positionWorld, smoothstep, texture, uniform, vec2, vec3,
} from 'three/tsl';
import { oceanSurfaceHeightNode } from './ocean-surface-node';
import { absorptionTransmission, fresnelSchlick } from './shaders/optics';
import type { Contact } from './contact';
import { reliefTexture, snowPatterns, type SnowPattern } from './snow-pattern';

/** Static feature switches for controlled comparisons; default enables the qualified quality profile. */
export interface SnowNodeFeatures {
  readonly iceOptics?: boolean;
  readonly crystalDetail?: boolean;
  readonly contactCompression?: boolean;
  readonly floeHistory?: boolean;
  readonly waterlineWetness?: boolean;
}

/**
 * GPU-05 opt-in material owner for the shared WebGPU renderer. No scene/backend
 * selection here. Inputs are existing GLB materials, cosmetic seed and Contact.
 * Surface relief is shading only; no vertex displacement or additional passes.
 */
export class SnowNodeMaterials {
  private readonly relief = reliefTexture();
  private readonly owned: { mesh: Mesh; original: MeshStandardMaterial; material: MeshStandardNodeMaterial }[] = [];
  private readonly contacts;
  private readonly water = { time: uniform(0), origin: uniform(new Vector2()), active: uniform(0) };
  private readonly wetnessEnabled: boolean;

  constructor(
    floes: readonly Object3D[], seed: number, private readonly contact: Contact, detail: 'low' | 'medium' | 'high', features: SnowNodeFeatures = {},
  ) {
    this.wetnessEnabled = features.waterlineWetness !== false;
    // Reuse the world-space contact positions and heading, rather than invent a
    // separate paw tracker. Scalar depths are synchronized after Contact.update.
    this.contacts = {
      positions: contact.uniforms.uContact.value.map((v) => uniform(v)),
      depths: contact.uniforms.uContactDepth.value.map((v) => uniform(v)),
      turn: uniform(contact.uniforms.uContactTurn.value),
      soles: contact.uniforms.uContactSole.value.map((v) => uniform(v)),
    };
    const patterns = snowPatterns(seed, floes.length);
    for (const [i, floe] of floes.entries()) {
      floe.traverse((object) => {
        const mesh = object as Mesh, original = mesh.material;
        // Match the existing textured-floe scope. Preserve placeholders, arrays,
        // transparency and physical/custom materials rather than silently converting.
        if (!mesh.isMesh || !(original instanceof MeshStandardMaterial) ||
            original.type !== 'MeshStandardMaterial' || !original.map ||
            original.transparent || original.alphaTest > 0) return;
        const material = this.make(original, patterns[i]!, detail, features);
        mesh.material = material;
        this.owned.push({ mesh, original, material });
      });
    }
  }

  private make(source: MeshStandardMaterial, pattern: SnowPattern, detail: 'low' | 'medium' | 'high', features: SnowNodeFeatures) {
    const m = new MeshStandardNodeMaterial();
    // Standard material state (maps, transforms, colors, side, fog, depth etc.)
    // is copied without cloning shared GLB textures. Node graphs are set below.
    MeshStandardMaterial.prototype.copy.call(m, source);
    const place = uniform(pattern.place), seam = uniform(pattern.seam);
    // Same deterministic history as the legacy material. The zero control
    // retains identical graph topology and consumes no extra random stream.
    const past = uniform(features.floeHistory === false ? new Vector4() : pattern.past);
    const p = positionLocal.xz;
    const wind = vec2(p.x.mul(place.w).sub(p.y.mul(place.z)), p.x.mul(place.z).add(p.y.mul(place.w)));
    const sample = (x: number, y: number) => texture(this.relief, wind.mul(vec2(x, y)).add(place.xy)).b;
    const broad = sample(0.10, 0.17), drift = sample(0.62, 0.17);
    const base = materialColor.rgb;
    const up = smoothstep(0.55, 0.85, normalWorldGeometry.y);
    const originalSnow = smoothstep(0.42, 0.68, min(base.r, base.g)).mul(up);
    // Snow-filled cracks are restricted to upward-facing interior surfaces.
    // No height change, and the rim remains readable.
    const interior = smoothstep(0.02, 0.16, positionLocal.y)
      .mul(float(1).sub(smoothstep(1.75, 2.15, p.length()))).mul(up);
    const bridge = interior.mul(smoothstep(-0.06, 0.06, seam.w.sub(broad)));
    const coverage = max(originalSnow, bridge);
    // Wind scours elongated lanes, not isolated dark holes. One additional
    // sample of the existing mipmapped relief supplies the anisotropic mask.
    const lane = sample(0.40, 0.055);
    const swept = mix(-0.60, 0.65, past.x)
      .sub(lane.mul(0.72).add(broad.mul(0.28)))
      .sub(drift.sub(0.5).mul(0.24))
      .sub(smoothstep(1.9, 2.4, p.length()).mul(0.07));
    const bare = coverage.mul(smoothstep(-0.02, 0.04, swept)).mul(0.88);
    const snow = coverage.mul(bare.oneMinus());
    const fill = bridge.mul(float(1).sub(originalSnow)).mul(bare.oneMinus());
    // Washed slush occupies uneven outer tongues; leave a visible rim and
    // retain coverage/geometry rather than suggesting a new open water gap.
    const rimDistance = p.length().add(broad.sub(0.5).mul(0.9)).add(past.z.mul(0.25));
    const wet = snow.mul(past.z).mul(smoothstep(2.05, 2.45, rimDistance));
    const dirt = snow.mul(past.y).mul(smoothstep(0.30, 0.70, lane))
      .mul(smoothstep(0.30, 0.75, drift));
    const glaze = snow.mul(smoothstep(0.55, 0.68, float(1.12).sub(broad.mul(0.7)).sub(drift.mul(0.3))));
    // Soft, narrow refrozen seam. Its width is cosmetic, never a new crevasse.
    const direction = vec2(seam.x.cos(), seam.x.sin());
    const across = abs(dot(p, direction).sub(seam.y).sub(broad.sub(0.5).mul(0.7)));
    const crack = snow.mul(float(1).sub(bridge)).mul(float(1).sub(smoothstep(seam.z, seam.z.add(0.025), across)));
    // A bounded absorption-inspired tint on bare, steep ice. Not actual
    // transmission or measured ice thickness; the water renderer owns refraction.
    const wall = float(1).sub(smoothstep(0.2, 0.75, abs(normalWorldGeometry.y))).mul(float(1).sub(snow));
    // Same cosmetic wave height and origin as the ocean surface. Limit this
    // response to a thin steep-face band, not the playable snowy top or deep
    // submerged surfaces (the ocean owns submerged extinction/refraction).
    const relative = positionWorld.y.sub(oceanSurfaceHeightNode(positionWorld.xz,
      this.water.time, this.water.origin)).toVar();
    const waterWet = wall.mul(smoothstep(-0.20, -0.05, relative))
      .mul(smoothstep(0.01, 0.12, relative).oneMinus())
      .mul(drift.mul(0.35).add(0.65)).mul(this.water.active);
    const depth = positionWorld.y.negate().max(0).min(1.5);
    const path = depth.mul(0.55).add(0.18);
    // Air/ice normal incidence reflectance ~0.018. A bounded slab proxy
    // lengthens the interior optical path at grazing angles. It is not a
    // measurement of mesh thickness or actual transmission of scene color.
    const toEye = cameraPosition.sub(positionWorld);
    const distance = toEye.length();
    const facing = normalWorldGeometry.dot(toEye.div(distance.max(0.001))).abs().clamp(0, 1);
    const optics = features.iceOptics !== false;
    const opticalPath = optics ? path.div(facing.max(0.35)).min(2.5) : path;
    const absorption = absorptionTransmission(vec3(0.95, 0.28, 0.12), opticalPath);
    const absorbed = mix(base, base.mul(absorption), wall.mul(0.65));
    // Bounded in-scattering tint for internal frost/bubbles. The standard
    // BRDF still owns direct specular reflection; do not add a second lobe.
    const fresnel = fresnelSchlick(facing, float(0.018));
    const scatter = opticalPath.mul(-0.52).exp().oneMinus()
      .mul(fresnel.oneMinus()).mul(broad.mul(0.4).add(0.6));
    const interiorIce = optics ? mix(absorbed, vec3(0.46, 0.67, 0.77), wall.mul(scatter).mul(0.38)) : absorbed;
    // Irregular horizontal strata suggest refrozen layers and trapped frost.
    // They follow the floe, not the camera or world XZ position.
    const bandPhase = positionLocal.y.mul(19).add(broad.mul(2.5)).add(place.x.mul(6.28));
    const bands = smoothstep(0.68, 0.98, bandPhase.sin());
    const fissure = float(1).sub(smoothstep(0.025, 0.08, across));
    const layered = mix(interiorIce, vec3(0.52, 0.68, 0.74), wall.mul(bands).mul(0.18));
    const ice = mix(layered, vec3(0.27, 0.46, 0.57), wall.mul(fissure).mul(0.16));
    const powder = mix(vec3(0.86, 0.90, 0.94), vec3(0.98, 0.99, 1.0), drift);
    const snowy = mix(mix(ice, powder, snow.mul(0.45)), powder, fill.mul(0.75));
    const glazed = mix(snowy, vec3(0.56, 0.76, 0.86), glaze.mul(0.55));
    const iceHue = mix(vec3(0.25, 0.53, 0.68), vec3(0.36, 0.57, 0.65), past.w);
    const exposed = mix(glazed, iceHue.mul(drift.mul(0.3).add(0.85)), bare.mul(0.9));
    const washed = mix(exposed, vec3(0.46, 0.65, 0.74), wet.mul(0.7));
    const soiled = mix(washed, washed.mul(vec3(0.50, 0.40, 0.28)), dirt.mul(0.8));
    const dryColor = mix(soiled, vec3(0.51, 0.73, 0.84), crack.mul(0.65));
    const snowColor = mix(dryColor, dryColor.mul(vec3(0.67, 0.81, 0.89)), waterWet.mul(0.8));
    const dryRoughness = mix(mix(materialRoughness, 0.88, snow.mul(0.55)), 0.36, max(glaze, crack).mul(0.75));
    const historyRoughness = mix(dryRoughness, 0.27, max(bare.mul(0.75), wet.mul(0.85)));
    const baseRoughness = mix(historyRoughness, 0.22, waterWet.mul(0.85));
    // A single mipmapped fine sample is shared by relief and crystal roughness.
    // Roughness variation creates real light-dependent highlights, not emissive
    // sparkles. Fade entirely by 10 m; no time-dependent noise or extra pass.
    const fine = detail === 'high' ? sample(2.9, 1.7) : null;
    const crystalFade = smoothstep(3, 10, distance).oneMinus();
    // Use the same graph for the enabled and disabled high-quality controls.
    // A uniform avoids different compiler constant-folding of the base BRDF
    // when the distance fade is exactly zero.
    const crystalEnabled = uniform(features.crystalDetail !== false ? 1 : 0);
    const crystals = fine
      ? smoothstep(0.48, 0.68, fine).mul(snow).mul(glaze.oneMinus()).mul(crystalFade).mul(crystalEnabled)
      : float(0);
    // Four paw contacts create temporary compacted snow and a shallow raised
    // rim. Belly/chest retain ambient occlusion but cannot compress snow.
    // The sole gate is in world metres: it prevents a paw on one level from
    // imprinting an unrelated surface below or above it.
    const compressionEnabled = uniform(features.contactCompression !== false ? 1 : 0);
    let compact = float(0).mul(1), rim = float(0).mul(1);
    let shade = float(1).mul(1);
    for (const [i, center] of this.contacts.positions.entries()) {
      const delta = positionWorld.xz.sub(center.xy);
      const turn = this.contacts.turn;
      const ellipse = vec2(delta.x.mul(turn.y).sub(delta.y.mul(turn.x)), delta.x.mul(turn.x).add(delta.y.mul(turn.y))).div(center.zw);
      const radius = ellipse.length();
      const weight = float(1).sub(smoothstep(0.2, 1, radius));
      const depth = this.contacts.depths[i]!.clamp(0, 1);
      shade = shade.mul(float(1).sub(depth.mul(weight)));
      if (i < 4) {
        const heightGate = smoothstep(0.06, 0.14, abs(positionWorld.y.sub(this.contacts.soles[i]!))).oneMinus();
        const pressure = depth.mul(heightGate).mul(compressionEnabled);
        const ring = smoothstep(0.55, 0.82, radius).mul(smoothstep(0.82, 1.22, radius).oneMinus());
        compact = max(compact, pressure.mul(weight));
        rim = max(rim, pressure.mul(ring));
      }
    }
    const packed = compact.mul(snow);
    const raisedRim = rim.mul(snow);
    // Compression changes diffuse albedo and roughness, not gameplay height.
    // No persistent footprints here: VQ-09 owns their event-driven lifetime.
    m.colorNode = mix(snowColor, snowColor.mul(vec3(0.79, 0.85, 0.91)), packed.mul(0.65));
    m.roughnessNode = mix(mix(baseRoughness, 0.27, crystals.mul(0.58)), 0.48, packed.mul(0.8));
    // Low retains authored normal maps; medium/high reuse their existing bump
    // evaluation. The relief signal models a recessed centre and raised rim
    // without modifying positions, silhouette, support or collision.
    if (detail !== 'low') {
      const relief = fine ? drift.mul(0.75).add(fine.mul(0.25)) : drift;
      const compressedRelief = relief.mul(snow).mul(max(bare, wet).mul(0.75).oneMinus()).mul(packed.mul(0.65).oneMinus())
        .sub(packed.mul(0.45)).add(raisedRim.mul(0.25));
      m.normalNode = bumpMap(compressedRelief, float(0.035), materialNormal);
    }
    m.aoNode = materialAO.mul(mix(1, shade, up));
    return m;
  }

  /** Call after Contact.update, before rendering any view of the same frame. */
  updateContact() {
    this.contacts.depths.forEach((node, i) => { node.value = this.contact.uniforms.uContactDepth.value[i]!; });
    this.contacts.soles.forEach((node, i) => { node.value = this.contact.uniforms.uContactSole.value[i]!; });
  }

  /** Same fixed presentation time and world origin as the node ocean.
   * Before the first update the moving waterline contribution is zero. */
  updateWaterline(time: number, originX: number, originZ: number) {
    if (![time, originX, originZ].every(Number.isFinite)) throw new Error('Invalid waterline inputs');
    this.water.time.value = time;
    this.water.origin.value.set(originX, originZ);
    this.water.active.value = this.wetnessEnabled ? 1 : 0;
  }

  /** Restore borrowed materials if still attached; never dispose borrowed maps. */
  dispose() {
    for (const { mesh, original, material } of this.owned) {
      if (mesh.material === material) mesh.material = original;
      material.dispose();
    }
    this.owned.length = 0;
    this.relief.dispose();
  }
}
