/** The simulated fur of the engine for this game, which also tells the simpler forms of the bears how sharp the picture is. */
import type { PerspectiveCamera } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { comb as move } from '../../../../arctic-engine/creatures/simulated-fur.ts';
import { SIMULATED } from '../../../../arctic-engine/creatures/coat.ts';
import { SIGHT } from './bear-forms.ts';

/** All eight bears may have locks; from further away they wear layers of hair. */
SIMULATED.most = 8; SIMULATED.reach = 12;
export { Coat } from '../../../../arctic-engine/creatures/coat.ts';

export { Fur, FUR, locks, swing, warm } from '../../../../arctic-engine/creatures/simulated-fur.ts';
/** Before each picture: moves the fur of all bears in one pass. */
export function comb(renderer: WebGPURenderer, camera: PerspectiveCamera, time: number, seconds: number) {
  SIGHT.sharp = Math.max(1080, renderer.domElement.height) / (2 * Math.tan((camera.fov * Math.PI) / 360)); move(renderer, camera, time, seconds);
}
