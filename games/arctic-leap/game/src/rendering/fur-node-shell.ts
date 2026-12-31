import { InstancedBufferGeometry, LinearFilter, MeshStandardMaterial, SkinnedMesh, Vector3, type Camera } from 'three';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import {
  attribute, dot, float, fwidth, instanceIndex, materialAO, materialColor, mix, normalGeometry, normalLocal,
  positionGeometry, positionLocal, smoothstep, tangentLocal, texture3D, uniform, varying, vec2, vec3,
} from 'three/tsl';
import { baseOf, layersAt, triangles, type Picture } from './fur';
import { hasNodeGroom } from './fur-node-skin';
import { groomTangents } from './fur-node-groom';
import { STRAND_TILE, strandTexture } from '../../../../../arctic-engine/creatures/strands.ts';
import type { Weathering } from '../../../../../arctic-engine/creatures/fur-weather.ts';
import type { Quality } from './quality';

const unit = (value: number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** GPU-03 layered shell increment. One skinned instanced draw, authored rest-space
 * groom and deterministic strand volume. No scene selection or gameplay authority.
 * Directional strand sampling stays in rest space. A private groom tangent
 * attribute is deformed by Three with the canonical skeleton.
 */
export class NodeCoatShell {
  readonly mesh: SkinnedMesh<InstancedBufferGeometry, MeshPhysicalNodeMaterial>;
  readonly layers: Record<Picture, number>;
  private readonly strands: ReturnType<typeof strandTexture>;
  private readonly count = uniform(1);
  private readonly wet = uniform(0);
  private readonly line = uniform(0);
  private readonly snow = uniform(0);
  private readonly coatSnow = uniform(0);
  private readonly directionalDetail = uniform(1);
  private readonly at = new Vector3();
  private readonly cameraAt = new Vector3();
  private disposed = false;

  constructor(private readonly skin: SkinnedMesh, source: MeshStandardMaterial, quality: Quality['fur']) {
    if (![quality.layers, quality.mirror, quality.triangles].every(Number.isFinite) ||
        quality.layers < 0 || quality.mirror < 0 || quality.triangles <= 0) {
      throw Error('Invalid node shell quality budget');
    }
    const base = baseOf(skin.geometry, quality.triangles);
    const faces = triangles(base);
    if (!skin.parent || !skin.skeleton || !hasNodeGroom(base) || !Number.isFinite(faces) || faces <= 0 ||
        !base.getAttribute('skinIndex') || !base.getAttribute('skinWeight') ||
        source.transparent || source.alphaTest > 0) {
      throw Error('Node shells require parented opaque skinned geometry with authored groom');
    }
    const affordable = Math.min(1, quality.triangles * 1.05 / faces);
    this.layers = { main: Math.max(0, Math.min(32, Math.floor(quality.layers * affordable))),
      mirror: Math.max(0, Math.min(32, Math.floor(quality.mirror * affordable))) };
    const tangent = groomTangents(base);
    this.strands = strandTexture();
    const geometry = new InstancedBufferGeometry();
    for (const name of ['position', 'normal', 'uv', 'uv1', 'uv2', 'skinIndex', 'skinWeight']) {
      const value = base.getAttribute(name);
      if (value) geometry.setAttribute(name, value);
    }
    geometry.setIndex(base.index);
    geometry.setAttribute('tangent', tangent);

    // Explicit base-level sampling avoids relying on backend-dependent 3D mip
    // generation. Fade subpixel strand contrast below using the root footprint.
    this.strands.generateMipmaps = false;
    this.strands.minFilter = LinearFilter;
    const material = new MeshPhysicalNodeMaterial();
    MeshStandardMaterial.prototype.copy.call(material, source);
    material.normalMap = null;
    material.displacementMap = null;
    material.alphaTest = 0.5;
    material.alphaToCoverage = true;

    const hair = vec3(attribute('uv1', 'vec2'), attribute('uv2', 'vec2').x);
    const standAtRoot = dot(hair, normalGeometry).max(0);
    const flowAtRoot = hair.sub(normalGeometry.mul(dot(hair, normalGeometry)));
    const depth = float(instanceIndex).add(1).div(this.count.max(1));
    const wetAtRoot = this.wet.mul(smoothstep(this.line.sub(0.04), this.line.add(0.05), positionGeometry.y).oneMinus());
    // Three skins both normalLocal and tangentLocal before positionNode.
    // Preserve the weighted tangent magnitude instead of normalizing a
    // possibly collapsed blend at an articulated joint.
    const loft = float(1).sub(wetAtRoot.mul(0.35));
    const rise = normalLocal.normalize().mul(standAtRoot.mul(1.3).mul(depth).mul(loft));
    const bend = tangentLocal.mul(flowAtRoot.length()).mul(1.1).mul(depth.pow(1.4));
    material.positionNode = positionLocal.add(rise).add(bend);

    const root = varying(positionGeometry);
    const stand = varying(standAtRoot);
    const flow = varying(flowAtRoot);
    const layer = varying(depth);
    const clumping = varying(attribute('uv2', 'vec2').y).clamp(0, 1);
    const up = varying(normalGeometry.y);
    const wet = varying(wetAtRoot);
    const long = smoothstep(0.006, 0.020, stand);
    // Follow the groom in the sampling coordinate, not the camera or world.
    const coordinate = root.sub(flow.mul(layer.pow(1.4))).div(STRAND_TILE);
    const strand = texture3D(this.strands, coordinate).level(float(0));
    const broadCoordinate = coordinate.mul(0.33);
    const broad = texture3D(this.strands, broadCoordinate).level(float(0));
    const footprint = fwidth(root).length();
    const far = smoothstep(0.0008, 0.0064, footprint);
    // Stretch the tuft field along the authored tangent rather than imposing
    // a global stripe direction. The two symmetric taps average neighboring
    // tufts along the groom, leaving cross-groom partings relatively sharp.
    // Zero-flow roots cannot generate an unstable normalized direction.
    const oriented = smoothstep(0.0004, 0.004, flow.length());
    const offset = flow.div(flow.length().max(0.004))
      .mul(mix(0.008, 0.024, wet).mul(0.33 / STRAND_TILE));
    const ahead = texture3D(this.strands, broadCoordinate.add(offset)).level(float(0));
    const behind = texture3D(this.strands, broadCoordinate.sub(offset)).level(float(0));
    const aligned = broad.mul(0.5).add(ahead.add(behind).mul(0.25));
    const directionalWeight = this.directionalDetail.mul(oriented).mul(long)
      .mul(mix(0.45, 0.9, wet)).mul(smoothstep(0.006, 0.035, footprint).oneMinus());
    const tuft = mix(broad, aligned, directionalWeight);
    const reach = mix(strand.r, 0.52, far);
    const parting = long.mul(mix(clumping.mul(0.4), 0.65, wet));
    const guardReach = reach.mul(float(1).sub(parting.mul(tuft.b.oneMinus())));
    const guard = smoothstep(layer.sub(0.10), layer.add(0.10), guardReach);
    const underReach = mix(0.52, 0.38, long).add(reach.sub(0.5).mul(0.12));
    const under = smoothstep(layer.sub(0.10), layer.add(0.10), underReach).mul(mix(0.96, 0.86, long));
    const share = smoothstep(0.0004, 0.003, stand);
    const baseColor = materialColor.rgb;
    // Bare anatomical areas must not receive overlapping hair shells.
    material.opacityNode = guard.max(under).mul(share).mul(smoothstep(0.12, 0.40, baseColor.r));

    const tint = mix(vec3(0.79, 0.74, 0.66), vec3(0.98, 0.96, 0.91), layer);
    const tone = mix(strand.a, 0.5, far).sub(0.5).mul(0.12).add(1);
    // Subtle warm/cool variation along a lock, and darker wet partings,
    // without adding emissive light or making the whole coat grey.
    const lockTone = aligned.a.sub(0.5).mul(directionalWeight);
    const wetParting = aligned.b.oneMinus().mul(wet).mul(directionalWeight);
    const lockTint = vec3(1).add(vec3(0.16, 0.12, 0.08).mul(lockTone))
      .sub(vec3(wetParting.mul(0.12)));
    const dry = baseColor.mul(tint).mul(tone).mul(lockTint);
    const soaked = dry.mul(mix(vec3(1), vec3(0.72, 0.75, 0.78), wet));
    const paws = this.snow.mul(smoothstep(0.02, 0.17, root.y).oneMinus());
    const upper = this.coatSnow.mul(smoothstep(0.15, 0.75, up)).mul(smoothstep(0.17, 0.36, root.y));
    const powder = paws.add(upper).mul(layer).mul(broad.b).mul(wet.oneMinus()).clamp(0, 0.8);
    material.colorNode = mix(soaked, vec3(0.93, 0.96, 1), powder);
    material.roughnessNode = mix(mix(0.94, 0.72, layer), 0.58, wet)
      .add(wetParting.mul(0.10)).sub(aligned.b.mul(wet).mul(directionalWeight).mul(0.08)).clamp(0, 1);
    // Standard physical sheen approximates broad fiber scattering; it is
    // evaluated under scene lights, not added as emissive rim light.
    // Root occlusion remains an approximation, not volumetric self-shadow.
    const guardShare = smoothstep(0.42, 0.88, layer);
    const sheenWeight = mix(0.20, 0.38, guardShare).mul(mix(1, 0.36, wet)).mul(share);
    material.sheenNode = vec3(0.92, 0.88, 0.81).mul(sheenWeight);
    material.sheenRoughnessNode = mix(0.85, 0.48, guardShare);
    // The shell-only tangent basis follows the authored groom; the second
    // component is zero because the preferred direction is that tangent.
    const strength = mix(0.20, 0.55, wet).mul(guardShare).mul(oriented).mul(share);
    material.anisotropyNode = vec2(strength, 0);
    material.aoNode = materialAO.mul(mix(0.65, 1, layer));

    this.mesh = new SkinnedMesh(geometry, material);
    this.mesh.name = 'Bear node hair';
    this.mesh.bindMode = skin.bindMode;
    this.mesh.matrixAutoUpdate = skin.matrixAutoUpdate;
    this.mesh.bind(skin.skeleton, skin.bindMatrix);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    skin.parent.add(this.mesh);
    this.use('main');
  }

  weather(sample: Weathering): void {
    this.wet.value = unit(sample.wet);
    this.line.value = unit(sample.line);
    this.snow.value = unit(sample.snow);
    this.coatSnow.value = unit(sample.coatSnow);
  }

  use(picture: Picture, camera?: Camera): void {
    if (this.disposed) return;
    // The skin and its shell are siblings sharing the same skeleton.
    // Copy the current local transform, not just the installation pose:
    // authored mesh-node animation and manual matrices must remain aligned.
    const skin = this.skin;
    if (skin.parent !== this.mesh.parent && skin.parent) skin.parent.add(this.mesh);
    this.mesh.matrixAutoUpdate = skin.matrixAutoUpdate;
    this.mesh.position.copy(skin.position);
    this.mesh.quaternion.copy(skin.quaternion);
    this.mesh.scale.copy(skin.scale);
    if (!skin.matrixAutoUpdate) {
      this.mesh.matrix.copy(skin.matrix);
      this.mesh.matrixWorldNeedsUpdate = true;
    }
    const distance = camera ? skin.getWorldPosition(this.at).distanceTo(camera.getWorldPosition(this.cameraAt)) : 0;
    this.setLayers(skin.visible && skin.parent ? layersAt(this.layers[picture], distance) : 0);
  }

  /** Matched material comparison control; no geometry or graph rebuild. */
  setDirectionalDetail(strength: number): void {
    this.directionalDetail.value = unit(strength);
  }

  /** Explicit zero-shell control for comparisons. Never exceed the main/mirror budget. */
  setLayers(requested: number): void {
    if (this.disposed) return;
    const count = Number.isFinite(requested) ? Math.max(0, Math.min(Math.max(this.layers.main, this.layers.mirror), Math.floor(requested))) : 0;
    this.mesh.visible = count > 0;
    this.mesh.geometry.instanceCount = count;
    this.count.value = Math.max(1, count);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.strands.dispose();
  }
}
