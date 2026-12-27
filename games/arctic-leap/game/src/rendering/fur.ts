import {
  CustomBlending, InstancedBufferGeometry, Material, MeshStandardMaterial, OneFactor, SkinnedMesh, ZeroFactor,
  type BufferGeometry, type Object3D,
} from 'three';
import type { Level } from './lod';
import { furnish, furUniforms, type FurPart, type FurUniforms } from './fur-shader';
import { strandTexture } from './fur-strands';

export type Picture = 'main' | 'mirror';
export interface FurQuality {
  /** Layers of hair in the view and in the water's mirror image; 0 draws none. */
  layers: number; mirror: number;
}

/** Hair adds at most this many triangles to a picture, whatever model comes. */
const MOST = 72_000;

/** The surface that the layers repeat: made for the purpose, or the simplest that the model brings. */
function baseOf(skin: BufferGeometry): BufferGeometry {
  const levels = skin.userData.levels as Level[] | undefined;
  return (skin.userData.fur as BufferGeometry | undefined) ?? levels?.at(-1)?.geometry ?? skin;
}

/** The coat of the bear: layers of hair over the skin, and one kind of shading for hair, skin and loose locks. */
export class Fur {
  readonly shell: SkinnedMesh<InstancedBufferGeometry, MeshStandardMaterial>;
  private readonly strands = strandTexture();
  private readonly uniforms: FurUniforms = furUniforms(this.strands);
  /** One material per picture: only the view has the smoothed edges that soft hair needs. */
  private readonly looks: { mesh: SkinnedMesh; main: Material; mirror: Material }[] = [];
  private readonly made: Material[] = [];

  /** Null for a model without hair data, which is then drawn as it is. */
  static grow(model: Object3D, quality: FurQuality): Fur | null {
    let skin: SkinnedMesh | undefined;
    model.traverse((o) => {
      const mesh = o as SkinnedMesh;
      if (mesh.isSkinnedMesh && mesh.geometry.attributes.uv1 && mesh.geometry.attributes.uv2 && mesh.material instanceof MeshStandardMaterial) skin ??= mesh;
    });
    return skin ? new Fur(model, skin, quality) : null;
  }

  private constructor(model: Object3D, skin: SkinnedMesh, readonly quality: FurQuality) {
    const base = baseOf(skin.geometry), geometry = new InstancedBufferGeometry();
    for (const name of ['position', 'normal', 'uv', 'uv1', 'uv2', 'skinIndex', 'skinWeight']) {
      const attribute = base.getAttribute(name);
      if (attribute) geometry.setAttribute(name, attribute);
    }
    geometry.setIndex(base.index);
    const source = skin.material as MeshStandardMaterial;
    const shell = (steps: number, soft: boolean) => {
      const look = this.hair(source, 'shell', soft, steps);
      look.normalMap = null;
      return look;
    };
    const main = shell(3, true), mirror = shell(1, false);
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
      if (mesh === skin) skin.material = this.hair(source, 'skin', false);
      else if (mesh.material.name === 'bear-fur') {
        const soft = this.hair(mesh.material, 'lock', true), hard = this.hair(mesh.material, 'lock', false);
        mesh.material = soft;
        mesh.renderOrder = 0.4;
        this.looks.push({ mesh, main: soft, mirror: hard });
      }
    });
    // The mirror image is drawn on a transparent ground. The view must start opaque again, because hair leaves the alpha of the picture alone.
    skin.onBeforeRender = (renderer) => renderer.setClearAlpha(1);
    this.use('main');
  }

  private hair(source: MeshStandardMaterial, part: FurPart, soft: boolean, steps?: number): MeshStandardMaterial {
    const material = source.clone();
    material.alphaTest = 0;
    material.roughness = 1;
    if (soft) {
      material.alphaToCoverage = true;
      // The alpha of a pixel only says how much of it is hair; the picture itself stays opaque.
      Object.assign(material, { blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor });
    }
    furnish(material, part, this.uniforms, steps);
    this.made.push(material);
    return material;
  }

  get layers() { return this.shell.geometry.instanceCount; }

  /** Call before drawing a picture. */
  use(picture: Picture) {
    const wanted = picture === 'main' ? this.quality.layers : this.quality.mirror;
    const layers = Math.min(wanted, Math.floor(MOST / (this.shell.geometry.index!.count / 3)));
    this.shell.visible = layers > 0;
    this.shell.geometry.instanceCount = layers;
    this.uniforms.uLayers.value = Math.max(1, layers);
    for (const look of this.looks) look.mesh.material = look[picture];
  }

  /** The meshes themselves are released with the scene. */
  dispose() {
    this.strands.dispose();
    for (const material of this.made) material.dispose();
  }
}
