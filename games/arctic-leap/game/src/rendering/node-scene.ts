/**
 * Everything that only the WebGPU renderer needs, together with its own build of three.js.
 * Import it as a type only, and load it with `import()` once that renderer is chosen: a static import would send all of it to every player.
 */
export { NodeEnvironment } from './node-environment';
export { NodeOcean } from './ocean-node';
export { NodePresentation } from './node-presentation';
export { nodeHair } from '../../../../../arctic-engine/creatures/fur-node.ts';
export { createNodeEffectMaterials, createGameEffects } from './effects/node-factory';
export { COMPUTE_BYTES } from './compute-bytes';
export { moonlitFishNodes } from './fish-node';
export { createNodeMark } from './cue-node';
export { createPanoramaNodeMaterial } from './panorama-node';
export { createFarBergNodeMaterial } from './far-berg-node';
export { createFjordNodeMaterial } from './fjord-node';
export { createSlushNodeMaterial, BERG_FOOT } from './slush-node';
export { usePackNodeMaterial, SceneryCullCamera } from './pack-node';
export { brashNodeResources } from './brash-node';

export type NodeScene = typeof import('./node-scene');
