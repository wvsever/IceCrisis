import { Data3DTexture, DoubleSide, LinearFilter, MeshStandardMaterial, RepeatWrapping, RGBAFormat, type BufferGeometry } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, dot, float, fwidth, materialAO, materialColor, materialRoughness, mix, normalGeometry, normalLocal, positionGeometry, positionLocal, smoothstep, texture3D, uniform, varying, vec3 } from 'three/tsl';
import type { Weathering } from '../../../../../arctic-engine/creatures/fur-weather.ts';
import { STRAND_TILE, strandField } from '../../../../../arctic-engine/creatures/strands.ts';

/** First GPU-03 slice: the skinned base coat, not shell coverage or a replacement for Fur.
 * The caller must select a qualified node renderer before installing this material.
 * Authored groom vectors are in undeformed model space, in metres (uv1.xy, uv2.x).
 */
export function hasNodeGroom(geometry: BufferGeometry): boolean {
  const { position, normal, uv1, uv2 } = geometry.attributes;
  return !!position && !!normal && !!uv1 && !!uv2 &&
    normal.itemSize === 3 && uv1.itemSize === 2 && uv2.itemSize === 2 &&
    normal.count === position.count && uv1.count === position.count && uv2.count === position.count;
}

const unit = (value: number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** A small deterministic root-detail volume (128 KiB RGBA8, no mip chain).
 * It is separate from shell reach: no additional draw, geometry or canonical asset.
 */
function rootDetailTexture(): Data3DTexture {
  const size = 32;
  const texture = new Data3DTexture(strandField(size, 10, 5), size, size, size);
  texture.format = RGBAFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** Owns the node material and its root-detail volume; source maps, geometry, skeleton and the source remain caller-owned.
 * No per-frame graph rebuilding. Standard PBR lighting, skinning, fog and exposure stay in Three.
 */
export class NodeCoatSkin {
  readonly material = new MeshStandardNodeMaterial();
  private readonly wet = uniform(0);
  private readonly line = uniform(0);
  private readonly snow = uniform(0);
  private readonly coatSnow = uniform(0);
  private readonly detail: Data3DTexture;

  constructor(source: MeshStandardMaterial, geometry: BufferGeometry, detailStrength = 1) {
    if (!hasNodeGroom(geometry)) throw new Error('Node coat requires authored uv1/uv2 groom');
    if (source.transparent || source.alphaTest > 0) throw new Error('Node coat requires opaque skin; fur locks are a separate pass');
    // Copy the standard PBR properties, not the legacy onBeforeCompile hooks or node slots.
    MeshStandardMaterial.prototype.copy.call(this.material, source);
    this.detail = rootDetailTexture();
    const xy = attribute('uv1', 'vec2'), zw = attribute('uv2', 'vec2');
    const restStand = dot(vec3(xy, zw.x), normalGeometry).max(0);
    const restWet = this.wet.mul(smoothstep(this.line.sub(0.04), this.line.add(0.05), positionGeometry.y).oneMinus());
    // Shadow-only displacement: one skinned envelope, not every shell.
    // The visible skin and authoritative body remain at their original positions.
    this.material.castShadowPositionNode = positionLocal.add(normalLocal.normalize()
      .mul(restStand.mul(0.6).mul(restWet.mul(0.35).oneMinus())));
    this.material.shadowSide = DoubleSide;
    const root = varying(positionGeometry);
    const up = varying(normalGeometry.y);
    const stand = varying(restStand);
    const share = smoothstep(0.0004, 0.003, stand);
    const long = smoothstep(0.006, 0.020, stand);
    // Rest-space weather masks remain attached to the animated skin.
    const wet = this.wet.mul(smoothstep(this.line.sub(0.04), this.line.add(0.05), root.y).oneMinus());
    const tint = mix(vec3(0.95, 0.92, 0.86), vec3(0.91, 0.88, 0.82), long);
    const wetTint = mix(vec3(1), vec3(0.74, 0.76, 0.79), wet);
    // The exposed base coat must not turn into smooth plastic when shells
    // are sparse or disabled. Sample the authored rest-space groom, never
    // world or camera coordinates, so the detail follows skeletal motion.
    const coordinate = root.div(STRAND_TILE);
    const fine = texture3D(this.detail, coordinate).level(float(0));
    const broad = texture3D(this.detail, coordinate.mul(0.33)).level(float(0));
    const footprint = fwidth(root).length();
    const fineVisible = smoothstep(0.0015, 0.008, footprint).oneMinus();
    const broadVisible = smoothstep(0.006, 0.035, footprint).oneMinus();
    // Protect both bare groom regions and dark anatomical features.
    const detail = share.mul(smoothstep(0.12, 0.40, materialColor.r)).mul(unit(detailStrength));
    const tone = broad.a.sub(0.5).mul(broadVisible);
    const roots = fine.r.sub(0.5).mul(fineVisible);
    const parting = broad.b.oneMinus().mul(broadVisible);
    const variation = tone.mul(vec3(0.13, 0.11, 0.08))
      .add(vec3(roots.mul(0.10)))
      .sub(vec3(parting.mul(long).mul(wet).mul(0.08)));
    const coat = materialColor.mul(mix(vec3(1), tint.mul(wetTint), share))
      .mul(vec3(1).add(variation.mul(detail)));
    const paws = this.snow.mul(smoothstep(0.02, 0.17, root.y).oneMinus());
    const upper = this.coatSnow.mul(smoothstep(0.15, 0.75, up)).mul(smoothstep(0.17, 0.36, root.y));
    const powder = paws.mul(0.55).add(upper.mul(0.45)).mul(share).mul(wet.oneMinus()).clamp(0, 0.8);
    this.material.colorNode = mix(coat, vec3(0.93, 0.96, 1), powder);
    const dryRoughness = mix(0.94, 0.82, long);
    const roughVariation = roots.mul(0.10).add(tone.mul(0.08)).mul(detail);
    this.material.roughnessNode = mix(materialRoughness, mix(dryRoughness, 0.58, wet), share)
      .add(roughVariation).clamp(0, 1);
    // A restrained indirect-light attenuation at root partings, not a
    // volumetric self-shadow or emissive scattering approximation.
    this.material.aoNode = materialAO.mul(float(1).sub(parting.mul(detail).mul(0.13)));
  }

  weather(sample: Weathering): void {
    this.wet.value = unit(sample.wet);
    this.line.value = unit(sample.line);
    this.snow.value = unit(sample.snow);
    this.coatSnow.value = unit(sample.coatSnow);
  }

  dispose(): void { this.material.dispose(); this.detail.dispose(); }
}
