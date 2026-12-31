import { BufferGeometry, DoubleSide, MeshStandardMaterial, type Mesh } from 'three';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import {
  attribute, float, materialAO, materialColor, materialOpacity, mix, normalLocal,
  positionGeometry, positionLocal, smoothstep, texture, uniform, varying, vec3, vec4,
} from 'three/tsl';
import { measureLocks } from '../../../../../arctic-engine/creatures/locks.ts';
import { hasNodeGroom } from './fur-node-skin';
import type { Level } from './lod';
import type { Weathering } from '../../../../../arctic-engine/creatures/fur-weather.ts';

const unit = (value: number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** Opt-in owner for one authored loose-lock mesh. No asset mutation or scene
 * selection. Use only after a node renderer has qualified. The existing
 * skeleton and texture maps are borrowed. Private geometry variants carry
 * measured groom data without changing any source LOD. After Detail.use(),
 * call syncGeometry() before drawing to map the chosen source to its variant.
 */
export class NodeCoatLock {
  readonly material = new MeshPhysicalNodeMaterial();
  readonly geometry: BufferGeometry;
  private readonly originalGeometry: BufferGeometry;
  private readonly variants = new Map<BufferGeometry, BufferGeometry>();
  private readonly owned = new Set<BufferGeometry>();
  private readonly original: MeshStandardMaterial;
  private readonly castShadow: boolean;
  private readonly wet = uniform(0);
  private readonly line = uniform(0);
  private readonly snow = uniform(0);
  private readonly coatSnow = uniform(0);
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
    this.owned.add(this.geometry);
    this.variants.set(mesh.geometry, this.geometry);
    try {
      measureLocks(this.geometry, skin);
      for (const { geometry: level } of (mesh.geometry.userData.levels as Level[] | undefined) ?? []) {
        if (this.variants.has(level)) continue;
        const variant = this.copyLevel(level, skin);
        this.variants.set(level, variant);
      }
    } catch (error) {
      for (const geometry of this.owned) geometry.dispose();
      this.material.dispose();
      throw error;
    }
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
    const rootHeight = varying(positionGeometry.y);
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
    // Snow accumulates on the exposed tips and pale dense strands, not on
    // transparent margins. Card normals describe the card, not the underlying
    // anatomical surface, so use the same rest-height bands as the base coat.
    const paws = this.snow.mul(smoothstep(0.02, 0.17, rootHeight).oneMinus());
    const upper = this.coatSnow.mul(smoothstep(0.17, 0.36, rootHeight));
    const powder = paws.mul(0.7).add(upper.mul(0.55))
      .mul(smoothstep(0.35, 0.85, along))
      .mul(smoothstep(0.42, 0.90, mapAlpha))
      .mul(wet.oneMinus()).clamp(0, 0.8);
    const color = mix(authored.rgb.mul(tint).mul(wetTint), vec3(0.93, 0.96, 1), powder);
    m.colorNode = vec4(color, mapAlpha);
    m.opacityNode = materialOpacity.mul(rootFade);
    m.roughnessNode = mix(mix(mix(0.94, 0.72, depth), 0.58, wet), 0.98, powder);
    m.sheenNode = vec3(0.92, 0.88, 0.81).mul(along.mul(0.30).mul(mix(1, 0.36, wet)));
    m.sheenRoughnessNode = mix(0.85, 0.48, depth);
    m.aoNode = materialAO.mul(float(0.65).add(depth.mul(0.35)));
    mesh.geometry = this.geometry;
    mesh.material = m;
    mesh.castShadow = false; // the skin envelope owns the coat shadow
  }

  /** Canonical derivatives share vertex arrays; copy those only once.
   * For independent vertex layouts, measure the correct roots independently.
   * Own all private indices; borrowed source geometry never gets furLock.
   */
  private copyLevel(level: BufferGeometry, skin: BufferGeometry): BufferGeometry {
    const source = this.originalGeometry;
    const entries = Object.entries(source.attributes);
    const shared = entries.length === Object.keys(level.attributes).length &&
      entries.every(([name, attribute]) => level.getAttribute(name) === attribute) &&
      Object.keys(source.morphAttributes).length === Object.keys(level.morphAttributes).length &&
      Object.entries(source.morphAttributes).every(([name, attributes]) =>
        (level.morphAttributes as Record<string, unknown>)[name] === attributes) &&
      source.morphTargetsRelative === level.morphTargetsRelative;
    const geometry = new BufferGeometry();
    this.owned.add(geometry);
    if (shared) {
      for (const [name, attribute] of Object.entries(this.geometry.attributes)) geometry.setAttribute(name, attribute);
      geometry.setIndex(level.index?.clone() ?? null);
      geometry.morphAttributes = { ...this.geometry.morphAttributes };
      geometry.morphTargetsRelative = level.morphTargetsRelative;
      for (const group of level.groups) geometry.addGroup(group.start, group.count, group.materialIndex);
      geometry.setDrawRange(level.drawRange.start, level.drawRange.count);
      geometry.boundingBox = level.boundingBox?.clone() ?? null;
      geometry.boundingSphere = level.boundingSphere?.clone() ?? null;
    } else {
      geometry.copy(level);
      geometry.userData = {};
      // Discard any inherited/stale measurement; use this layout's own roots.
      geometry.deleteAttribute('furLock');
      const { position, normal, uv } = geometry.attributes;
      if (!position || !normal || !uv || normal.count !== position.count || uv.count !== position.count)
        throw Error('Invalid authored lock derivative');
      measureLocks(geometry, skin);
    }
    return geometry;
  }

  /** Map the exact level selected by Detail; no allocation or graph changes.
   * Calling twice without a level change is idempotent.
   */
  syncGeometry(): void {
    if (this.disposedState.done) return;
    if (this.owned.has(this.mesh.geometry)) return;
    const geometry = this.variants.get(this.mesh.geometry);
    if (!geometry) throw Error('Unknown authored lock geometry selected');
    this.mesh.geometry = geometry;
  }

  get activeGeometry(): BufferGeometry { return this.mesh.geometry; }
  get levelCount(): number { return this.variants.size; }

  weather(sample: Weathering): void {
    this.wet.value = unit(sample.wet);
    this.line.value = unit(sample.line);
    this.snow.value = unit(sample.snow);
    this.coatSnow.value = unit(sample.coatSnow);
  }

  dispose(): void {
    if (this.disposedState.done) return;
    this.disposedState.done = true;
    if (this.owned.has(this.mesh.geometry) || this.variants.has(this.mesh.geometry)) this.mesh.geometry = this.originalGeometry;
    if (this.mesh.material === this.material) {
      this.mesh.material = this.original;
      this.mesh.castShadow = this.castShadow;
    }
    for (const geometry of this.owned) geometry.dispose();
    this.owned.clear();
    this.variants.clear();
    this.material.dispose();
  }
}
