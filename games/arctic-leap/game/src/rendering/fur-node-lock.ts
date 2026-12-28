import { BufferGeometry, DoubleSide, MeshStandardMaterial, type Mesh } from 'three';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import {
  attribute, float, materialAO, materialColor, materialOpacity, mix, normalLocal,
  positionGeometry, positionLocal, smoothstep, texture, uniform, varying, vec3, vec4,
} from 'three/tsl';
import { measureLocks } from './fur-locks';
import { hasNodeGroom } from './fur-node-skin';
import type { Weathering } from './fur-weather';

const unit = (value: number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** Opt-in owner for one authored loose-lock mesh. No asset mutation or scene
 * selection. Use only after a node renderer has qualified. The existing
 * skeleton and texture maps are borrowed; the private geometry is a copy.
 * The caller must not switch this mesh's geometry/LOD while installed.
 */
export class NodeCoatLock {
  readonly material = new MeshPhysicalNodeMaterial();
  readonly geometry: BufferGeometry;
  private readonly originalGeometry: BufferGeometry;
  private readonly original: MeshStandardMaterial;
  private readonly castShadow: boolean;
  private readonly wet = uniform(0);
  private readonly line = uniform(0);
  private readonly disposedState = { done: false };

  constructor(private readonly mesh: Mesh, skin: BufferGeometry) {
    const source = mesh.material;
    const { position, normal, uv } = mesh.geometry.attributes;
    if (!(source instanceof MeshStandardMaterial) || source.name !== 'bear-fur' ||
        (!source.map && !source.alphaMap) || !hasNodeGroom(skin) ||
        !position || !normal || !uv || normal.count !== position.count || uv.count !== position.count) {
      this.material.dispose();
      throw Error('Node lock requires authored bear-fur card, alpha texture and groomed skin');
    }
    this.original = source;
    this.originalGeometry = mesh.geometry;
    this.castShadow = mesh.castShadow;
    // measureLocks normally attaches its derived attribute to LOD geometries
    // too. Isolate this copy and never mutate the original or its LOD metadata.
    this.geometry = new BufferGeometry().copy(mesh.geometry);
    this.geometry.userData = {};
    measureLocks(this.geometry, skin);
    const m = this.material;
    MeshStandardMaterial.prototype.copy.call(m, source);
    m.side = DoubleSide;
    m.transparent = false;
    m.depthWrite = true;
    m.alphaTest = 0.42;
    m.alphaToCoverage = true;
    const lock = attribute('furLock', 'vec2');
    const along = varying(lock.x).clamp(0, 1);
    const depth = varying(lock.y).div(1.3).clamp(0.32, 1);
    const wetAtRoot = this.wet.mul(smoothstep(this.line.sub(0.04), this.line.add(0.05), positionGeometry.y).oneMinus());
    const wet = varying(wetAtRoot);
    // Wet locks lie flatter, using the deformed normal, with roots fixed.
    m.positionNode = positionLocal.sub(normalLocal.normalize().mul(
      wetAtRoot.mul(0.022).mul(smoothstep(0, 0.6, lock.x)),
    ));
    const authored = materialColor;
    const rootFade = smoothstep(0, 0.2, along);
    const tint = mix(vec3(0.79, 0.74, 0.67), vec3(0.98, 0.96, 0.91), depth);
    const wetTint = mix(vec3(1), vec3(0.72, 0.75, 0.78), wet);
    // Keep the base-map alpha explicitly. materialOpacity retains any
    // authored alphaMap, so alpha cutouts work with either source convention.
    const mapAlpha = source.map ? texture(source.map).a : float(1);
    m.colorNode = vec4(authored.rgb.mul(tint).mul(wetTint), mapAlpha);
    m.opacityNode = materialOpacity.mul(rootFade);
    m.roughnessNode = mix(mix(0.94, 0.72, depth), 0.58, wet);
    m.sheenNode = vec3(0.92, 0.88, 0.81).mul(along.mul(0.30).mul(mix(1, 0.36, wet)));
    m.sheenRoughnessNode = mix(0.85, 0.48, depth);
    m.aoNode = materialAO.mul(float(0.65).add(depth.mul(0.35)));
    mesh.geometry = this.geometry;
    mesh.material = m;
    mesh.castShadow = false; // the skin envelope owns the coat shadow
  }

  weather(sample: Weathering): void {
    this.wet.value = unit(sample.wet);
    this.line.value = unit(sample.line);
  }

  dispose(): void {
    if (this.disposedState.done) return;
    this.disposedState.done = true;
    if (this.mesh.geometry === this.geometry) this.mesh.geometry = this.originalGeometry;
    if (this.mesh.material === this.material) {
      this.mesh.material = this.original;
      this.mesh.castShadow = this.castShadow;
    }
    this.geometry.dispose();
    this.material.dispose();
  }
}
