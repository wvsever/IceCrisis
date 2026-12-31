import { Color } from 'three';

/** WebGL mixes what is half clear as picture colours, after the film. WebGPU mixes the light of the scene, before the film.
 * Mixed there with the same strength, a mark is much too pale on snow, and a mark or spray much too bright on dark water.
 * Here is what the node materials need to look mixed like the WebGL game. All light is what the film shows at the exposure of daylight. */

/** The film of the scene for one colour channel, near enough for a mark: 0 to 1 in the picture, for this much light, and back. */
export const SHOWN = { gain: 4.7, bend: 4.44 } as const;
export const shownLight = (light: number) => SHOWN.gain * light / (1 + SHOWN.bend * light);
export const lightBehind = (shown: number) => shown / (SHOWN.gain - SHOWN.bend * shown);

/** Light that looks like a picture colour, for colours that are not strong. */
export function lightOf(hex: number): Color {
  const shown = new Color(hex).convertLinearToSRGB();
  return new Color(lightBehind(shown.r), lightBehind(shown.g), lightBehind(shown.b));
}

/** What usually lies behind, as the picture shows it, because a material cannot read the picture behind it. Snow also stands for the bear.
 * `flat` is for a look along the water, which shows the bright sky low in it: that is how the marks further away are seen. */
export type Ground = 'snow' | 'water';
export interface GroundLight { steep: Color; flat: Color }
const both = (color: Color): GroundLight => ({ steep: color, flat: color });
const DAY = { snow: both(lightOf(0xc6d2dc)), water: { steep: lightOf(0x245874), flat: lightOf(0x5888a3) } };
const NIGHT = { snow: both(lightOf(0x7791a2)), water: { steep: lightOf(0x040e1b), flat: lightOf(0x1c3c4c) } };
/** Sine of the angle between the look and the water from which the one and the other hold. */
export const LOOK = { flat: 0.12, steep: 0.34 } as const;
/** `share` is that of `markShare`: only the night takes something away. */
export const groundLight = (ground: Ground, share: number): GroundLight => (share < 1 ? NIGHT : DAY)[ground];

/** For something bright and nearly white in front of a darker ground, such as spray, a weaker cover is enough to look mixed like picture colours, and its
 * own colour stays right in front of anything else. This is the strength against the ground that it needs, for `mixedCover`. `color` is in the light of the scene. */
export const coverStrength = (color: Color, ground: Color, share: number) => (1 + SHOWN.bend * ground.g) / (1 + SHOWN.bend * color.g / share);
export const mixedCover = (cover: number, strength: number) => cover * strength / (1 - cover + cover * strength);
