import {
  CustomBlending, DoubleSide, InstancedBufferGeometry, Material, MeshStandardMaterial, OneFactor, SkinnedMesh, Vector3, ZeroFactor,
  type BufferGeometry, type Camera, type Color, type Data3DTexture, type Object3D,
} from 'three';
import type { Level } from './lod';
import { registerBearFurMaterial } from '../assets/bear-provenance';
import type { Quality } from './quality';
import { measureLocks } from './fur-locks';
import { furnish, furShadow, furUniforms, type FurPart, type FurUniforms } from './fur-shader';
import type { Weathering } from './fur-weather';
import type { FurMotionSample } from './fur-motion';
import { strandTexture } from './fur-strands';

export type Picture = 'main' | 'mirror';
/** Most layers that the address option can ask for. */
const MOST = 32;

/** Layers of hair asked for with `?fur=N` in the address, for measuring; null without a valid number. */
export function layersAsked(search: string): number | null {
  const asked = new URLSearchParams(search).get('fur');
  return asked && /^\d+$/.test(asked) ? Math.min(MOST, Number(asked)) : null;
}

/** Beyond the distance of the game camera, in metres, fewer layers do: they lie closer together in the picture. */
const NEAR = 7;
export const layersAt = (layers: number, distance: number) => (distance <= NEAR ? layers : Math.max(Math.min(layers, 4), Math.round((layers * NEAR) / distance)));

export const triangles = (geometry: BufferGeometry) => (geometry.index?.count ?? geometry.attributes.position!.count) / 3;

/** The surface that the layers repeat: the finest made for the purpose or brought by the model that is simple enough, or else the simplest. */
export function baseOf(skin: BufferGeometry, most: number): BufferGeometry {
  const levels = (skin.userData.levels as Level[] | undefined)?.map((l) => l.geometry) ?? [skin];
  const found = [...((skin.userData.fur as BufferGeometry[] | undefined) ?? []), ...levels].sort((a, b) => triangles(b) - triangles(a));
  return found.find((g) => triangles(g) <= most) ?? found.at(-1)!;
}

/** Half the length over which the slope of the water at the bear is measured, in metres. */
const REACH = 0.5;
/** The water around a place as a plane: its height at x = z = 0, and its slope along x and z. */
export function waterPlane(height: (x: number, z: number) => number, x: number, z: number): [number, number, number] {
  const sx = (height(x + REACH, z) - height(x - REACH, z)) / (2 * REACH), sz = (height(x, z + REACH) - height(x, z - REACH)) / (2 * REACH);
  return [height(x, z) - sx * x - sz * z, sx, sz];
}

/** Makes the materials of a coat, for one kind of renderer. */
export interface Hair {
  readonly pipeline: 'webgl2-glsl' | 'webgpu-tsl';
  readonly uniforms: FurUniforms;
  readonly strands: Data3DTexture;
  /** Optional cosmetic guides; the compatibility shader deliberately remains static. */
  motion?(sample: FurMotionSample | undefined): void;
  motionDetail?(scale: number): void;
  /** `soft` for a picture with smoothed edges. `mesh` is what the material will be used on. */
  material(source: MeshStandardMaterial, part: FurPart, soft: boolean, steps: number, mesh: SkinnedMesh): Material;
}

/** The coat for WebGL. */
function shaderHair(): Hair {
  const strands = strandTexture(), uniforms = furUniforms(strands);
  return { pipeline: 'webgl2-glsl', strands, uniforms, material(source, part, soft, steps) {
    const material = source.clone();
    material.alphaTest = 0;
    // The skin's authored roughness participates in the bare-region PBR blend.
    if (part !== 'skin') material.roughness = 1;
    if (part === 'shell') material.normalMap = null;
    if (soft) {
      material.alphaToCoverage = true;
      // The alpha of a pixel only says how much of it is hair; the picture itself stays opaque.
      Object.assign(material, { blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor });
    }
    furnish(material, part, uniforms, steps);
    return material;
  } };
}

/** The coat of the bear: layers of hair over the skin, and one kind of shading for hair, skin and loose locks. */
export class Fur {
  /** Layers of hair in each picture; 0 draws none. */
  readonly layers: Record<Picture, number>;
  readonly shell: SkinnedMesh<InstancedBufferGeometry, Material>;
  private readonly uniforms: FurUniforms;
  /** One material per picture: only the view has the smoothed edges that soft hair needs. */
  private readonly looks: { mesh: SkinnedMesh; main: Material; mirror: Material }[] = [];
  private readonly made: Material[] = [];
  private readonly at = new Vector3();
  private readonly motionScale: number;

  /** Null for a model without hair data, which is then drawn as it is. */
  static grow(model: Object3D, quality: Quality['fur'], asked: number | null = null, hair: () => Hair = shaderHair): Fur | null {
    let skin: SkinnedMesh | undefined;
    model.traverse((o) => {
      const mesh = o as SkinnedMesh;
      if (mesh.isSkinnedMesh && mesh.geometry.attributes.uv1 && mesh.geometry.attributes.uv2 && mesh.material instanceof MeshStandardMaterial) skin ??= mesh;
    });
    return skin ? new Fur(model, skin, quality, asked, hair()) : null;
  }

  private constructor(model: Object3D, skin: SkinnedMesh, quality: Quality['fur'], asked: number | null, private readonly hairs: Hair) {
    this.uniforms = hairs.uniforms;
    this.motionScale = quality.layers <= 5 ? 0 : quality.layers <= 10 ? 0.6 : 1;
    const base = baseOf(skin.geometry, quality.triangles), geometry = new InstancedBufferGeometry();
    // A model without a surface simple enough gets fewer layers instead of more triangles.
    const affordable = Math.min(1, quality.triangles * 1.05 / triangles(base));
    this.layers = { main: asked ?? Math.floor(quality.layers * affordable), mirror: Math.min(asked ?? MOST, Math.floor(quality.mirror * affordable)) };
    for (const name of ['position', 'normal', 'uv', 'uv1', 'uv2', 'skinIndex', 'skinWeight']) {
      const attribute = base.getAttribute(name);
      if (attribute) geometry.setAttribute(name, attribute);
    }
    geometry.setIndex(base.index);
    const source = skin.material as MeshStandardMaterial;
    const main = this.hair(source, 'shell', true, skin), mirror = this.hair(source, 'shell', false, skin, 1);
    this.shell = new SkinnedMesh(geometry, main);
    this.shell.name = 'Bear hair';
    this.shell.bind(skin.skeleton, skin.bindMatrix);
    // Before the sky, which fills what the hair leaves open.
    this.shell.renderOrder = 0.5;
    this.shell.frustumCulled = false;
    this.shell.receiveShadow = true;
    skin.parent!.add(this.shell);
    this.looks.push({ mesh: this.shell as SkinnedMesh, main, mirror });

    model.traverse((o) => {
      const mesh = o as SkinnedMesh;
      if (mesh === this.shell || !(mesh.material instanceof MeshStandardMaterial)) return;
      if (mesh === skin) {
        skin.material = this.hair(source, 'skin', false, mesh);
        // Both sides cast, or light leaks through the folds between legs and body.
        skin.material.shadowSide = DoubleSide;
        skin.customDepthMaterial = furShadow();
        this.made.push(skin.customDepthMaterial);
      }
      // Almost black, as in the wild; the painted brown would glow in the sun.
      else if (mesh.material.name === 'bear-eye') mesh.material.color.setRGB(0.32, 0.27, 0.25);
      else if (mesh.material.name === 'bear-fur') {
        measureLocks(mesh.geometry, skin.geometry);
        const soft = this.hair(mesh.material, 'lock', true, mesh), hard = this.hair(mesh.material, 'lock', false, mesh);
        mesh.material = soft;
        mesh.renderOrder = 0.4;
        // The shadow of the coat is broad enough without them.
        mesh.castShadow = false;
        this.looks.push({ mesh, main: soft, mirror: hard });
      }
    });
    // The mirror image is drawn on a transparent ground. The view must start opaque again, because hair leaves the alpha of the picture alone.
    skin.onBeforeRender = (renderer) => renderer.setClearAlpha(1);
    this.use('main');
  }

  private hair(source: MeshStandardMaterial, part: FurPart, soft: boolean, mesh: SkinnedMesh, steps = 4): Material {
    const material = this.hairs.material(source, part, soft, steps, mesh);
    registerBearFurMaterial(material, { source, mesh, part, soft, steps, strands: this.hairs.strands,
      pipeline: this.hairs.pipeline, boundStrands: () => this.hairs.uniforms.uStrands.value });
    this.made.push(material);
    return material;
  }

  /** Shows what water and snow have done to the coat. */
  weather({ wet, line, snow, coatSnow, motion }: Weathering) {
    this.uniforms.uWet.value = wet;
    this.uniforms.uWetLine.value = line;
    this.uniforms.uSnow.value = snow;
    this.uniforms.uCoatSnow.value = coatSnow;
    this.hairs.motion?.(motion);
  }

  /** Light that comes up from the snow (bounded by the caller), and what snow sends up at 1. */
  lit(bounce: number, ground?: Color) {
    this.uniforms.uBounce.value = bounce;
    if (ground) this.uniforms.uGround.value.copy(ground);
  }

  /** Debug witness: copy actual shared coat uniform values, not the requested inputs. */
  lightingInput() { return { strength: this.uniforms.uBounce.value, ground: this.uniforms.uGround.value.toArray() }; }

  /** The water that the bear is in: `height` tells how high it stands at a place. */
  float(height: (x: number, z: number) => number, x: number, z: number, time: number) {
    this.uniforms.uSea.value.set(...waterPlane(height, x, z));
    this.uniforms.uLap.value = time;
  }

  /** Call before drawing a picture. */
  use(picture: Picture, camera?: Camera) {
    const distance = camera ? this.shell.getWorldPosition(this.at).distanceTo(camera.position) : 0;
    const layers = layersAt(this.layers[picture], distance);
    // Smooth distance fade; mirror and main sample the same committed guide state.
    this.hairs.motionDetail?.(this.motionScale * Math.max(0, Math.min(1, (18 - distance) / 8)));
    this.shell.visible = layers > 0;
    this.shell.geometry.instanceCount = layers;
    this.uniforms.uLayers.value = layers;
    for (const look of this.looks) look.mesh.material = look[picture];
  }

  /** Copy actual CPU-bound inputs; the renderer supplies view-dependent shading. */
  presentationInputs() {
    const u = this.uniforms;
    return { pipeline: this.hairs.pipeline, layers: u.uLayers.value, wet: u.uWet.value,
      wetLine: u.uWetLine.value, snow: u.uSnow.value, coatSnow: u.uCoatSnow.value,
      bounce: u.uBounce.value, ground: u.uGround.value.toArray(), sea: u.uSea.value.toArray(),
      lap: u.uLap.value };
  }

  /** What the picture that was drawn last had, for the measurements. */
  drawn() { return { shellLayers: this.shell.visible ? this.shell.geometry.instanceCount : 0, shellBudget: this.layers.main, locks: this.looks.length - 1 }; }

  /** For the measurements. */
  describe() { return `${this.layers.main} layers of ${triangles(this.shell.geometry).toLocaleString('en')} triangles, ${this.layers.mirror} in the mirror image`; }

  /** The meshes themselves are released with the scene. */
  dispose() {
    this.hairs.strands.dispose();
    for (const material of this.made) material.dispose();
  }
}
