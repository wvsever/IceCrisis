/** Whether the renderer that draws a material has a last pass after it. Kept for each renderer, so two on one page do not get in each other's way. */
import type { Node, WebGPURenderer } from 'three/webgpu';
import { Fn, interleavedGradientNoise, screenCoordinate, vec2 } from 'three/tsl';
import { developed, exposed } from './film.ts';

/** Parts of the last pass that can be left out, each on its own. */
export const PARTS = ['contact', 'rays', 'glare', 'grade'] as const;
export type Parts = Readonly<Record<(typeof PARTS)[number], boolean>>;
const passes = new WeakMap<object, Parts>();
/** Only for the last pass itself: from now on the materials that this renderer draws leave their light for it, or no longer do. */
export function setPass(renderer: WebGPURenderer, parts: Parts | null) { if (parts) passes.set(renderer, parts); else passes.delete(renderer); }
const stepped = new WeakSet<object>();
/** Whether materials leave their light in whole steps of 1/255 for this renderer, and so have to hide those steps. Set it before their programs are made. */
export function setSteps(renderer: WebGPURenderer, on: boolean) { if (on) stepped.add(renderer); else stepped.delete(renderer); }
/** Hides the steps of a picture of 8 bits under a noise of half a step, so an even sky stays even. In a vertex shader there are no points to spread it over. */
export const withoutSteps = (shown: Node<'vec3'>): Node<'vec3'> => (Fn as unknown as (f: (builder: { renderer: WebGPURenderer; shaderStage: string | null }) => Node) => () => Node<'vec3'>)((builder) => (
  // Another part of the noise than the last pass takes for the screen, or the two would add up.
  stepped.has(builder.renderer) && builder.shaderStage === 'fragment' ? shown.add(interleavedGradientNoise(screenCoordinate.xy.add(vec2(47, 17))).sub(0.5).div(255)) : shown))();
/** What the last pass of this renderer does. Null when it has none, and materials develop their own colour. */
export const passOf = (renderer: WebGPURenderer): Parts | null => passes.get(renderer) ?? null;
/** One of two ways to work something out, chosen when a renderer makes the program: by then it is known whether it has a last pass. So a material may be made before the pass is. */
export const asPass = <N extends Node>(choose: (parts: Parts | null) => N) => (Fn as unknown as (f: (builder: { renderer: WebGPURenderer }) => Node) => () => N)((builder) => choose(passOf(builder.renderer)))();

/** The colour that a material gives for this light: finished, or on the curve of the film when a last pass follows. */
export const shownBy = (light: Node<'vec3'>, exposure: Node<'float'>): Node<'vec3'> => asPass((pass) => (pass ? withoutSteps(exposed(light, exposure)) : developed(light, exposure)));
