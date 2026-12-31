/** Whether the renderer that draws a material has a last pass after it. Kept for each renderer, so two on one page do not get in each other's way. */
import type { Node, WebGPURenderer } from 'three/webgpu';
import { Fn } from 'three/tsl';
import { developed, exposed } from './film.ts';

/** Parts of the last pass that can be left out, each on its own. */
export const PARTS = ['contact', 'rays', 'glare', 'grade'] as const;
export type Parts = Readonly<Record<(typeof PARTS)[number], boolean>>;
const passes = new WeakMap<object, Parts>();
/** Only for the last pass itself: from now on the materials that this renderer draws leave their light for it, or no longer do. */
export function setPass(renderer: WebGPURenderer, parts: Parts | null) { if (parts) passes.set(renderer, parts); else passes.delete(renderer); }
/** What the last pass of this renderer does. Null when it has none, and materials develop their own colour. */
export const passOf = (renderer: WebGPURenderer): Parts | null => passes.get(renderer) ?? null;
/** One of two ways to work something out, chosen when a renderer makes the program: by then it is known whether it has a last pass. So a material may be made before the pass is. */
export const asPass = <N extends Node>(choose: (parts: Parts | null) => N) => (Fn as unknown as (f: (builder: { renderer: WebGPURenderer }) => Node) => () => N)((builder) => choose(passOf(builder.renderer)))();

/** The colour that a material gives for this light: finished, or on the curve of the film when a last pass follows. */
export const shownBy = (light: Node<'vec3'>, exposure: Node<'float'>): Node<'vec3'> => asPass((pass) => (pass ? exposed(light, exposure) : developed(light, exposure)));
