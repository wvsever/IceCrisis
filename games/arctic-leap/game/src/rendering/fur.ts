import { CustomBlending, OneFactor, ZeroFactor, type Object3D } from 'three';
import { Fur as Coat, MOST, type FurQuality, type Hair } from '../../../../../arctic-engine/creatures/fur.ts';
import { strandTexture } from '../../../../../arctic-engine/creatures/strands.ts';
import { registerBearFurMaterial } from '../assets/bear-provenance';
import { furnish, furShadow, furUniforms } from './fur-shader';

export { baseOf, layersAt, triangles, waterPlane, type Hair, type Picture } from '../../../../../arctic-engine/creatures/fur.ts';

/** Layers of hair asked for with `?fur=N` in the address, for measuring; null without a valid number. */
export function layersAsked(search: string): number | null {
  const asked = new URLSearchParams(search).get('fur');
  return asked && /^\d+$/.test(asked) ? Math.min(MOST, Number(asked)) : null;
}

/** The coat for WebGL. */
function shaderHair(): Hair {
  const strands = strandTexture(), uniforms = furUniforms(strands);
  return { pipeline: 'webgl2-glsl', strands, uniforms, shadow: furShadow, material(source, part, soft, steps) {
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

/** The coat of the engine. Without another kind of hair it is the one for WebGL. */
export type Fur = Coat;
export const Fur = {
  grow: (model: Object3D, quality: FurQuality, asked: number | null = null, hair: () => Hair = shaderHair): Fur | null => Coat.grow(model, quality, asked, hair, registerBearFurMaterial),
};
