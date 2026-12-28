import { InstancedBufferGeometry, LinearFilter, MeshStandardMaterial, SkinnedMesh, Vector3, type Camera } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute, dot, float, fwidth, instanceIndex, materialColor, mix, normalGeometry, normalLocal,
  positionGeometry, positionLocal, smoothstep, texture3D, uniform, varying, vec3,
} from 'three/tsl';
import { baseOf, layersAt, triangles, type Picture } from './fur';
import { hasNodeGroom } from './fur-node-skin';
import { STRAND_TILE, strandTexture } from './fur-strands';
import type { Weathering } from './fur-weather';
import type { Quality } from './quality';

const unit = (value: number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** GPU-03 layered shell increment. One skinned instanced draw, authored rest-space
 * groom and deterministic strand volume. No scene selection or gameplay authority.
 * Directional strand sampling is in rest space; silhouette displacement is along
 * the deformed normal for now, not a fully skinned bent-hair tangent.
 */
export class NodeCoatShell {
  readonly mesh: SkinnedMesh<InstancedBufferGeometry, MeshStandardNodeMaterial>;
  readonly layers: Record<Picture, number>;
  private readonly strands = strandTexture();
  private readonly count = uniform(1);
  private readonly wet = uniform(0);
  private readonly line = uniform(0);
  private readonly snow = uniform(0);
  private readonly coatSnow = uniform(0);
  private readonly at = new Vector3();
  private disposed = false;

  constructor(skin: SkinnedMesh, source: MeshStandardMaterial, quality: Quality['fur']) {
    const base = baseOf(skin.geometry, quality.triangles);
    const faces = triangles(base);
    if (!skin.parent || !skin.skeleton || !hasNodeGroom(base) || !Number.isFinite(faces) || faces <= 0 ||
        !base.getAttribute('skinIndex') || !base.getAttribute('skinWeight') ||
        source.transparent || source.alphaTest > 0) {
      this.strands.dispose();
      throw Error('Node shells require parented opaque skinned geometry with authored groom');
    }
    const affordable = Math.min(1, quality.triangles * 1.05 / faces);
    this.layers = { main: Math.max(0, Math.min(32, Math.floor(quality.layers * affordable))),
      mirror: Math.max(0, Math.min(32, Math.floor(quality.mirror * affordable))) };
    const geometry = new InstancedBufferGeometry();
    for (const name of ['position', 'normal', 'uv', 'uv1', 'uv2', 'skinIndex', 'skinWeight']) {
      const value = base.getAttribute(name);
      if (value) geometry.setAttribute(name, value);
    }
    geometry.setIndex(base.index);

    // Explicit base-level sampling avoids relying on backend-dependent 3D mip
    // generation. Fade subpixel strand contrast below using the root footprint.
    this.strands.generateMipmaps = false;
    this.strands.minFilter = LinearFilter;
    const material = new MeshStandardNodeMaterial();
    MeshStandardMaterial.prototype.copy.call(material, source);
    material.normalMap = null;
    material.displacementMap = null;
    material.alphaTest = 0.5;
    material.alphaToCoverage = true;

    const hair = vec3(attribute('uv1', 'vec2'), attribute('uv2', 'vec2').x);
    const standAtRoot = dot(hair, normalGeometry).max(0);
    const flowAtRoot = hair.sub(normalGeometry.mul(standAtRoot));
    const depth = float(instanceIndex).add(1).div(this.count.max(1));
    const wetAtRoot = this.wet.mul(smoothstep(this.line.sub(0.04), this.line.add(0.05), positionGeometry.y).oneMinus());
    // NodeMaterial applies skeletal deformation before positionNode. Use its
    // deformed normal rather than adding an unskinned rest-space vector.
    material.positionNode = positionLocal.add(normalLocal.normalize().mul(
      standAtRoot.mul(1.3).mul(depth).mul(float(1).sub(wetAtRoot.mul(0.35))),
    ));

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
    const broad = texture3D(this.strands, coordinate.mul(0.33)).level(float(0));
    const far = smoothstep(0.0008, 0.0064, fwidth(root).length());
    const reach = mix(strand.r, 0.52, far);
    const parting = long.mul(mix(clumping.mul(0.4), 0.65, wet));
    const guardReach = reach.mul(float(1).sub(parting.mul(broad.b.oneMinus())));
    const guard = smoothstep(layer.sub(0.10), layer.add(0.10), guardReach);
    const underReach = mix(0.52, 0.38, long).add(reach.sub(0.5).mul(0.12));
    const under = smoothstep(layer.sub(0.10), layer.add(0.10), underReach).mul(mix(0.96, 0.86, long));
    const share = smoothstep(0.0004, 0.003, stand);
    const baseColor = materialColor.rgb;
    // Bare anatomical areas must not receive overlapping hair shells.
    material.opacityNode = guard.max(under).mul(share).mul(smoothstep(0.12, 0.40, baseColor.r));

    const tint = mix(vec3(0.79, 0.74, 0.66), vec3(0.98, 0.96, 0.91), layer);
    const tone = mix(strand.a, 0.5, far).sub(0.5).mul(0.12).add(1);
    const dry = baseColor.mul(tint).mul(tone);
    const soaked = dry.mul(mix(vec3(1), vec3(0.72, 0.75, 0.78), wet));
    const paws = this.snow.mul(smoothstep(0.02, 0.17, root.y).oneMinus());
    const upper = this.coatSnow.mul(smoothstep(0.15, 0.75, up)).mul(smoothstep(0.17, 0.36, root.y));
    const powder = paws.add(upper).mul(layer).mul(broad.b).mul(wet.oneMinus()).clamp(0, 0.8);
    material.colorNode = mix(soaked, vec3(0.93, 0.96, 1), powder);
    material.roughnessNode = mix(mix(0.94, 0.72, layer), 0.58, wet);

    this.mesh = new SkinnedMesh(geometry, material);
    this.mesh.name = 'Bear node hair';
    this.mesh.bindMode = skin.bindMode;
    this.mesh.position.copy(skin.position);
    this.mesh.quaternion.copy(skin.quaternion);
    this.mesh.scale.copy(skin.scale);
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
    const distance = camera ? this.mesh.getWorldPosition(this.at).distanceTo(camera.position) : 0;
    this.setLayers(layersAt(this.layers[picture], distance));
  }

  /** Explicit zero-shell control for comparisons. Never exceed the main/mirror budget. */
  setLayers(requested: number): void {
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
