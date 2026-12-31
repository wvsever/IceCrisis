import { Texture, Color, type BufferGeometry, type Material, type Mesh, type Object3D } from 'three';
import type { Level } from '../rendering/lod';
import { registerBearRig } from './bear-rig-provenance';

export interface DecodedBearSource { glbSha256: string; levelsSha256: string }
interface PixelWitness { sha256: string; encoding: 'rgba8-canvas' | 'typed-array'; width: number; height: number }
interface PreparedTexture { image: object; pixels: PixelWitness }
interface SourceMaterial { material: Material; slots: Map<string, { texture: Texture; prepared: PreparedTexture }> }
interface RegisteredMesh { mesh: Mesh; levels: readonly BufferGeometry[]; furBases: readonly BufferGeometry[]; materials: SourceMaterial[] }
interface RegisteredBear { source: DecodedBearSource; meshes: RegisteredMesh[]; rig: ReturnType<typeof registerBearRig> }
interface FurVariant { source: Material; mesh: Mesh; part: 'shell' | 'skin' | 'lock'; soft: boolean; steps: number; strands: Texture;
  pipeline: 'webgl2-glsl' | 'webgpu-tsl'; boundStrands(): Texture }
interface RegisteredFur extends FurVariant {
  compile: Material['onBeforeCompile']; cacheKey: Material['customProgramCacheKey'];
  nodes: ReadonlyMap<string, unknown>; programKey: string | null;
}
interface StrandImage { width: number; height: number; depth: number; data: Uint8Array }
interface StrandFingerprint { image: StrandImage; data: Uint8Array; version: number; dimensions: number[];
  bytes: number; sha256: string; sampler: ReturnType<typeof strandSampler> }
const nodeSlots = ['positionNode', 'colorNode', 'roughnessNode', 'normalNode', 'outputNode',
  'castShadowPositionNode', 'receivedShadowPositionNode'] as const;
const nodeValues = (material: Material) => material as unknown as Record<string, unknown>;
const strandImages = new WeakMap<Texture, Promise<StrandFingerprint>>();
const readyStrands = new WeakMap<Texture, StrandFingerprint>();

// Object identity, not names or mutable userData. Weak ownership allows
// ordinary scene disposal and recovery without a global resource cache.
const instances = new WeakMap<Object3D, RegisteredBear>();
const preparedTextures = new WeakMap<Texture, PreparedTexture>();
const observedSources = new WeakSet<Material>();
const furVariants = new WeakMap<Material, RegisteredFur>();
const wireVariants = new WeakSet<Material>();
const materialsOf = (mesh: Mesh) => Array.isArray(mesh.material) ? mesh.material : [mesh.material];
const slotsOf = (material: Material) => Object.entries(material)
  .filter((entry): entry is [string, Texture] => entry[1] instanceof Texture).sort(([a], [b]) => a.localeCompare(b));

export async function decodedBytesSha256(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

/** CPU-side source-pixel digest once per decoded image, before any renderer
 * consumes it. Not a hash of GPU storage, mipmaps, or browser-independent
 * color management. Only the diagnostic packaged-model loader calls this. */
export async function prepareDecodedBearTextures(model: Object3D): Promise<void> {
  const textures = new Set<Texture>();
  model.traverse(o => {
    const mesh = o as Mesh;
    if (mesh.isMesh) for (const material of materialsOf(mesh))
      for (const [, texture] of slotsOf(material)) textures.add(texture);
  });
  const images = new Map<object, PixelWitness>();
  let totalPixels = 0;
  for (const texture of textures) {
    const image = texture.image as { width?: number; height?: number; data?: ArrayBufferView } | null;
    const width = image?.width ?? 0, height = image?.height ?? 0;
    if (!image || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1)
      throw Error('Unsupported decoded bear texture image');
    let pixels = images.get(image);
    if (!pixels) {
      totalPixels += width * height;
      if (width > 8192 || height > 8192 || totalPixels > 128 * 1024 * 1024)
        throw Error('Unsupported decoded bear texture fingerprint budget');
      let bytes: ArrayBuffer, encoding: PixelWitness['encoding'];
      if (image.data && ArrayBuffer.isView(image.data)) {
        bytes = new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength).slice().buffer;
        encoding = 'typed-array';
      } else {
        const canvas = new OffscreenCanvas(width, height), context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) throw Error('Unsupported decoded bear texture readback');
        context.drawImage(image as unknown as CanvasImageSource, 0, 0);
        bytes = new Uint8Array(context.getImageData(0, 0, width, height).data).buffer;
        encoding = 'rgba8-canvas';
        canvas.width = canvas.height = 1;
      }
      pixels = { sha256: await decodedBytesSha256(bytes), encoding, width, height };
      images.set(image, pixels);
    }
    preparedTextures.set(texture, { image, pixels });
  }
}

export function registerDecodedBear(model: Object3D, source: DecodedBearSource): void {
  if (instances.has(model)) throw Error('Bear instance already registered');
  if (![source.glbSha256, source.levelsSha256].every(hash => /^[a-f0-9]{64}$/.test(hash))) throw Error('Invalid decoded bear source digest');
  const meshes: RegisteredMesh[] = [];
  model.traverse(o => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry;
    const table = geometry.userData.levels as Level[] | undefined;
    if (table && table[0]?.geometry !== geometry) throw Error('Invalid source LOD table');
    const materials = materialsOf(mesh).map(material => {
      observedSources.add(material);
      const slots = new Map<string, { texture: Texture; prepared: PreparedTexture }>();
      for (const [slot, texture] of slotsOf(material)) {
        const prepared = preparedTextures.get(texture);
        if (!prepared || prepared.image !== texture.image) throw Error('Unprepared decoded bear texture');
        slots.set(slot, { texture, prepared });
      }
      return { material, slots };
    });
    meshes.push({ mesh, levels: table ? table.map(level => level.geometry) : [geometry],
      furBases: (geometry.userData.fur as BufferGeometry[] | undefined) ?? [], materials });
  });
  if (!meshes.length || !model.animations.length) throw Error('Decoded bear has no meshes or clips');
  instances.set(model, { source: { ...source }, meshes, rig: registerBearRig(model, meshes.map(row => row.mesh)) });
}

/** Called only at the actual fur material factory, not inferred from a shader
 * name or a lookalike material. No texture readback on the production path. */
function strandSampler(texture: Texture) {
  return { format: texture.format, type: texture.type, wrapS: texture.wrapS, wrapT: texture.wrapT,
    wrapR: (texture as Texture & { wrapR?: number }).wrapR ?? null,
    minFilter: texture.minFilter, magFilter: texture.magFilter, generateMipmaps: texture.generateMipmaps };
}
function strandFingerprint(texture: Texture): Promise<StrandFingerprint> {
  const cached = strandImages.get(texture);
  if (cached) return cached;
  const image = texture.image as StrandImage | undefined;
  if (!image || !(image.data instanceof Uint8Array) ||
      ![image.width, image.height, image.depth].every(v => Number.isSafeInteger(v) && v > 0) ||
      image.data.byteLength !== image.width * image.height * image.depth * 4 ||
      image.data.byteLength > 32 * 1024 * 1024)
    throw Error('Unsupported procedural strand texture');
  const data = image.data, version = texture.version, dimensions = [image.width, image.height, image.depth];
  // Snapshot exactly the CPU RGBA8 volume once; never hash in the render loop.
  const bytes = data.slice(), sampler = strandSampler(texture);
  const promise = decodedBytesSha256(bytes.buffer).then(sha256 => {
    const result = { image, data, version, dimensions, bytes: bytes.byteLength, sha256, sampler };
    readyStrands.set(texture, result);
    return result;
  });
  // A cancelled startup may never request evidence; avoid an unhandled rejection.
  void promise.catch(() => {});
  strandImages.set(texture, promise);
  return promise;
}

export function registerBearFurMaterial(material: Material, variant: FurVariant): void {
  if (!observedSources.has(variant.source)) return;
  if (variant.boundStrands() !== variant.strands) throw Error('Wrong initial procedural strand binding');
  const nodes = new Map<string, unknown>();
  if (variant.pipeline === 'webgpu-tsl') {
    for (const slot of nodeSlots) {
      const node = nodeValues(material)[slot];
      if (node != null) nodes.set(slot, node);
    }
    if (!['positionNode', 'colorNode', 'roughnessNode', 'outputNode'].every(slot => nodes.has(slot)))
      throw Error('Incomplete fur TSL configuration');
  }
  const programKey = variant.pipeline === 'webgl2-glsl' ? material.customProgramCacheKey() : null;
  if (variant.pipeline === 'webgl2-glsl' && programKey !== `fur-pb09-${variant.part}-${variant.steps}`)
    throw Error('Wrong fur GLSL program key');
  furVariants.set(material, { ...variant, compile: material.onBeforeCompile,
    cacheKey: material.customProgramCacheKey, nodes, programKey });
  void strandFingerprint(variant.strands);
}

/** Wait explicitly for the shared one-time digest before a stopped capture.
 * No global synchronization, production hashing or repeated pixel readback. */
export async function prepareBearFurEvidence(model: Object3D): Promise<void> {
  if (!instances.has(model)) return;
  const promises = new Set<Promise<StrandFingerprint>>();
  model.traverse(o => {
    const mesh = o as Mesh;
    if (mesh.isMesh) for (const material of materialsOf(mesh)) {
      const variant = furVariants.get(material);
      if (variant) promises.add(strandFingerprint(variant.strands));
    }
  });
  await Promise.all(promises);
}

function observeFur(material: Material, fur: RegisteredFur) {
  const fingerprint = readyStrands.get(fur.strands), image = fur.strands.image as StrandImage;
  if (!fingerprint || fur.boundStrands() !== fur.strands || image !== fingerprint.image ||
      image.data !== fingerprint.data || fur.strands.version !== fingerprint.version ||
      [image.width, image.height, image.depth].some((v, i) => v !== fingerprint.dimensions[i]) ||
      image.data.byteLength !== fingerprint.bytes ||
      JSON.stringify(strandSampler(fur.strands)) !== JSON.stringify(fingerprint.sampler))
    throw Error('Unverified or substituted procedural strand texture');
  if (material.onBeforeCompile !== fur.compile || material.customProgramCacheKey !== fur.cacheKey ||
      (fur.programKey !== null && material.customProgramCacheKey() !== fur.programKey) ||
      (fur.pipeline === 'webgpu-tsl' && nodeSlots.some(slot => (nodeValues(material)[slot] ?? null) !== (fur.nodes.get(slot) ?? null))))
    throw Error('Substituted fur shader configuration');
  return { kind: 'fur' as const, part: fur.part, soft: fur.soft, steps: fur.steps,
    strandDimensions: [...fingerprint.dimensions],
    strandTexture: { sha256: fingerprint.sha256, bytes: fingerprint.bytes, encoding: 'rgba8-volume',
      dimensions: [...fingerprint.dimensions], ...fingerprint.sampler },
    shader: { pipeline: fur.pipeline, programKey: fur.programKey, nodeSlots: [...fur.nodes.keys()].sort() } };
}
export function registerBearWireMaterial(material: Material): void { wireVariants.add(material); }

function visible(object: Object3D): boolean {
  for (let at: Object3D | null = object; at; at = at.parent) if (!at.visible) return false;
  return true;
}

function materialBinding(material: Material, source: SourceMaterial, origin: Mesh, shell: boolean) {
  const fur = furVariants.get(material), wire = wireVariants.has(material);
  if (shell ? !fur || fur.part !== 'shell' || !fur.soft :
      material !== source.material && !wire && (!fur || fur.part === 'shell' || (fur.part === 'lock' && !fur.soft)))
    throw Error('Unauthorized bear material substitution or wrong pass variant');
  if (fur && (fur.source !== source.material || fur.mesh !== origin)) throw Error('Wrong source for bear fur material');
  const expected = wire ? new Map<string, { texture: Texture; prepared: PreparedTexture }>() : new Map(source.slots);
  if (shell) expected.delete('normalMap');
  const textures = slotsOf(material).map(([slot, texture]) => {
    const entry = expected.get(slot);
    if (!entry || texture !== entry.texture || texture.image !== entry.prepared.image)
      throw Error('Unauthorized bear texture substitution: ' + slot);
    expected.delete(slot);
    return { slot, name: texture.name, ...entry.prepared.pixels, colorSpace: texture.colorSpace, channel: texture.channel,
      format: texture.format, type: texture.type, wrapS: texture.wrapS, wrapT: texture.wrapT,
      minFilter: texture.minFilter, magFilter: texture.magFilter, flipY: texture.flipY,
      offset: texture.offset.toArray(), repeat: texture.repeat.toArray(), rotation: texture.rotation };
  });
  if (expected.size) throw Error('Missing decoded bear texture slot');
  const properties = material as Material & { roughness?: number; metalness?: number; wireframe?: boolean;
    color?: Color; clearcoat?: number; clearcoatRoughness?: number; ior?: number };
  if (wire && properties.wireframe !== true) throw Error('Wrong diagnostic wireframe material');
  return { name: material.name, type: material.type, visible: material.visible, wireframe: properties.wireframe === true,
    color: properties.color?.toArray() ?? null, opacity: material.opacity, transparent: material.transparent,
    alphaTest: material.alphaTest, side: material.side, roughness: properties.roughness ?? null, metalness: properties.metalness ?? null,
    clearcoat: properties.clearcoat ?? null, clearcoatRoughness: properties.clearcoatRoughness ?? null, ior: properties.ior ?? null,
    variant: fur ? observeFur(material, fur) :
      { kind: wire ? 'diagnostic-wireframe' : 'decoded-source' }, textures };
}

function binding(mesh: Mesh, sources: SourceMaterial[], origin: Mesh, shell = false) {
  const positions = mesh.geometry.getAttribute('position')?.count ?? 0;
  const triangles = (mesh.geometry.index?.count ?? positions) / 3;
  const materials = materialsOf(mesh);
  if (materials.length !== sources.length) throw Error('Wrong decoded bear material slot count');
  return { name: mesh.name, visible: visible(mesh), positions, triangles,
    materials: materials.map((material, i) => materialBinding(material, sources[i]!, origin, shell)) };
}

/** Read the actual clone after the main pass. Source fingerprints are cached
 * once; no scene mutation, per-frame pixel readback or GPU visibility claim. */
export function observeDecodedBear(model: Object3D, shell?: Mesh) {
  const registered = instances.get(model);
  if (!registered) return null;
  const actual = new Set<Mesh>();
  model.traverse(o => { const mesh = o as Mesh; if (mesh.isMesh) actual.add(mesh); });
  const meshes = registered.meshes.map(({ mesh, levels, materials }, index) => {
    if (!actual.delete(mesh)) throw Error('Decoded bear mesh removed or substituted');
    const lod = levels.indexOf(mesh.geometry);
    if (lod < 0) throw Error('Unregistered bear geometry substitution');
    return { index, lod, lodCount: levels.length, ...binding(mesh, materials, mesh) };
  });
  let coat = null;
  if (shell) {
    if (!actual.delete(shell)) throw Error('Missing actual coat shell');
    const variant = furVariants.get(materialsOf(shell)[0]!);
    const origin = registered.meshes.find(part => part.mesh === variant?.mesh);
    if (!origin) throw Error('Missing decoded coat source');
    const source = origin.materials.find(candidate => candidate.material === variant?.source);
    if (!source) throw Error('Wrong decoded coat material source');
    const matching = (geometry: BufferGeometry) => geometry.index === shell.geometry.index &&
      geometry.getAttribute('position') === shell.geometry.getAttribute('position');
    const furBase = origin.furBases.findIndex(matching), lod = origin.levels.findIndex(matching);
    if (furBase < 0 && lod < 0) throw Error('Unregistered bear coat base geometry');
    coat = { ...binding(shell, [source], origin.mesh, true), base: furBase >= 0 ?
      { kind: 'fur-derivative', index: furBase } : { kind: 'lod', index: lod } };
  }
  if (actual.size) throw Error('Unexpected mesh in decoded bear instance');
  if (!meshes.some(mesh => mesh.visible && mesh.positions > 0 && mesh.triangles > 0))
    throw Error('No visible decoded bear mesh bindings');
  return { schemaVersion: 3, source: { ...registered.source }, meshes,
    shell: coat, animationClips: model.animations.map(clip => clip.name), rig: registered.rig.observe(shell) };
}
