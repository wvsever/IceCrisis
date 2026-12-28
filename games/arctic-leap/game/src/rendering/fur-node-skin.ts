import { DoubleSide, MeshStandardMaterial, type BufferGeometry } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, dot, materialColor, materialRoughness, mix, normalGeometry, normalLocal, positionGeometry, positionLocal, smoothstep, uniform, varying, vec3 } from 'three/tsl';
import type { Weathering } from './fur-weather';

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

/** Owns only the node material; maps, geometry, skeleton and the source remain caller-owned.
 * No per-frame graph rebuilding. Standard PBR lighting, skinning, fog and exposure stay in Three.
 */
export class NodeCoatSkin {
  readonly material = new MeshStandardNodeMaterial();
  private readonly wet = uniform(0);
  private readonly line = uniform(0);
  private readonly snow = uniform(0);
  private readonly coatSnow = uniform(0);

  constructor(source: MeshStandardMaterial, geometry: BufferGeometry) {
    if (!hasNodeGroom(geometry)) throw new Error('Node coat requires authored uv1/uv2 groom');
    if (source.transparent || source.alphaTest > 0) throw new Error('Node coat requires opaque skin; fur locks are a separate pass');
    // Copy the standard PBR properties, not the legacy onBeforeCompile hooks or node slots.
    MeshStandardMaterial.prototype.copy.call(this.material, source);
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
    const coat = materialColor.mul(mix(vec3(1), tint.mul(wetTint), share));
    const paws = this.snow.mul(smoothstep(0.02, 0.17, root.y).oneMinus());
    const upper = this.coatSnow.mul(smoothstep(0.15, 0.75, up)).mul(smoothstep(0.17, 0.36, root.y));
    const powder = paws.mul(0.55).add(upper.mul(0.45)).mul(share).mul(wet.oneMinus()).clamp(0, 0.8);
    this.material.colorNode = mix(coat, vec3(0.93, 0.96, 1), powder);
    const dryRoughness = mix(0.94, 0.82, long);
    this.material.roughnessNode = mix(materialRoughness, mix(dryRoughness, 0.58, wet), share);
  }

  weather(sample: Weathering): void {
    this.wet.value = unit(sample.wet);
    this.line.value = unit(sample.line);
    this.snow.value = unit(sample.snow);
    this.coatSnow.value = unit(sample.coatSnow);
  }

  dispose(): void { this.material.dispose(); }
}
