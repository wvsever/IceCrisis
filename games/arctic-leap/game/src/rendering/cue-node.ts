import { Color, CustomBlending, GreaterDepth, LessEqualDepth, OneMinusSrcAlphaFactor, SrcAlphaFactor, ZeroFactor } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { abs, cameraPosition, float, fwidth, max, min, mix, positionLocal, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl';
import { MARK_LIGHT } from './cue-light';
import { type GroundLight, LOOK, SHOWN } from './picture-mix';

/** `shownLight` and `lightBehind` of `picture-mix.ts`, for a colour. */
const shown = (light: Node<'vec3'>) => light.mul(SHOWN.gain).div(light.mul(SHOWN.bend).add(1));
const behind = (color: Node<'vec3'>) => color.div(color.mul(-SHOWN.bend).add(SHOWN.gain));

/** Node version of the existing world-space aiming marks; same shape IDs and
 * inputs. No gameplay decisions here. Polygon offset substitutes for the
 * legacy projected-depth bias until a node-compatible depth pass is qualified.
 * `share` is what the exposure of this light leaves of the colours: see `markShare`.
 * Colours are light, see `picture-mix.ts`; `ground` is the light of what the mark lies on. */
export function createNodeMark(hidden: boolean, share = 1) {
  const shape = uniform(0), color = uniform(new Color(0xffffff));
  const steep = uniform(new Color(0xffffff)), flat = uniform(new Color(0xffffff));
  const ground = mix(flat, steep, smoothstep(LOOK.flat, LOOK.steep, cameraPosition.sub(positionWorld).normalize().y)).toVar();
  const opacity = uniform(0), outline = uniform(0), size = uniform(1);
  const p = positionLocal.xz, r = p.length();
  const mask = (id: number) => float(1).sub(smoothstep(0.1, 0.2, abs(shape.sub(id))));
  const line = (distance: Node<'float'>, width: Node<'float'>, pixels: number) => {
    const pixel = fwidth(distance).max(0.0001), w = max(width, pixel.mul(pixels));
    return float(1).sub(smoothstep(w.sub(pixel.mul(0.5)), w.add(pixel.mul(0.5)), distance));
  };
  const rim = outline.div(size.max(0.001));
  const width = float(0.026).div(size.max(0.001));
  const ringDistance = abs(r.sub(0.7));
  const ring = line(ringDistance, width, 1.2);
  const ringRim = line(ringDistance, width.add(rim), 2.2);
  const ripples = max(line(abs(r.sub(0.44)), width.mul(0.5), 0.7),
    line(abs(r.sub(0.21)), width.mul(0.5), 0.7).mul(0.7)).mul(0.45);
  const dot = float(1).sub(smoothstep(0.10, 0.12, r));
  const dotRim = float(1).sub(smoothstep(rim.add(0.10), rim.add(0.12), r));
  // Distinct segmented ring without backend-specific atan/depth expressions.
  const gap = smoothstep(0.07, 0.14, min(abs(p.x), abs(p.y)));
  const crossDistance = min(abs(p.x.sub(p.y)), abs(p.x.add(p.y))).mul(0.7071);
  const cross = line(crossDistance, width, 1.3).mul(float(1).sub(smoothstep(0.74, 0.76, r)));
  const crossRim = line(crossDistance, width.add(rim), 2.2).mul(float(1).sub(smoothstep(0.80, 0.82, r)));
  const shade = float(1).sub(smoothstep(0.15, 1, r));
  const fill = max(ring, ripples).mul(mask(0)).add(max(ring, dot).mul(mask(1)))
    .add(ring.mul(gap).mul(mask(2))).add(cross.mul(mask(3))).add(shade.mul(mask(4)));
  const dark = ringRim.mul(mask(0)).add(max(ringRim, dotRim).mul(mask(1)))
    .add(ringRim.mul(gap).mul(mask(2))).add(crossRim.mul(mask(3)))
    .mul(smoothstep(0, 0.001, outline));
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false,
    depthFunc: hidden ? GreaterDepth : LessEqualDepth, fog: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, alphaTest: 0.004,
    // A mark lowers the alpha of the picture, which is 1 everywhere else: `glare.ts` leaves it out by that.
    blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneMinusSrcAlphaFactor });
  const paint = mix(color, vec3(MARK_LIGHT.rim.r, MARK_LIGHT.rim.g, MARK_LIGHT.rim.b), dark.mul(float(1).sub(fill)));
  // Wanted is the mixture of the picture colours. The graphics card mixes light, so give it the light behind that mixture.
  const cover = max(fill, dark.mul(0.85)).mul(opacity), wanted = behind(mix(shown(ground), shown(paint), cover)).toVar();
  // As much of the ground stays as can without the mark having to take light away.
  const left = wanted.div(ground), stays = min(cover.oneMinus(), min(left.r, min(left.g, left.b))).toVar(), alpha = stays.oneMinus();
  material.colorNode = wanted.sub(ground.mul(stays)).max(0).div(alpha.max(0.001)).mul(share);
  material.opacityNode = alpha;
  return { material, update(s: number, c: Color, o: number, border: number, scale: number, on: GroundLight) {
    shape.value = s; color.value.copy(c); opacity.value = o; outline.value = border; size.value = scale; steep.value.copy(on.steep); flat.value.copy(on.flat);
  } };
}
