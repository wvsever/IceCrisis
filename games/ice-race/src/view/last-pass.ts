/** The last pass of Ice Race (see the engine): all of its parts, with rays between the shadows of its own clouds. */
import type { WebGPURenderer } from 'three/webgpu';
import { CLEARS, DENSITY, horizon } from '../../../../arctic-engine/picture/film.ts';
import { openPicture, partsWithout, type Air } from '../../../../arctic-engine/picture/picture.ts';
import { sunThrough } from '../../../../arctic-engine/tsl/cloud-shadows.ts';
import { NOW } from '../../../../arctic-engine/sky/light.ts';
import type { GraphicsSettings } from '../../../../arctic-engine/gpu/renderer.ts';

/** Past the course only, up to where the mountains end. */
const AIR: Air = { sun: NOW.sun, light: horizon, sunThrough, density: DENSITY, clears: CLEARS, from: 130, to: 760 };
/** `off`: parts to leave out, to measure what each costs. `picture` leaves out the whole pass. `apart` times each part on its own, and `fine` is for measuring what half floats cost. */
export const withLastPass = (off: (part: string) => boolean = () => false, apart = false, fine = false): GraphicsSettings => (off('picture') ? {} : { smooth: false, opened: (renderer: WebGPURenderer) => { openPicture(renderer, { over: !off('over'), parts: partsWithout(off), air: AIR, apart, fine }); } });
