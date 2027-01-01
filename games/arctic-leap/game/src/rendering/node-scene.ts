/**
 * Everything that draws the scene, together with its own build of three.js.
 * Import it as a type only, and load it with `import()`: a static import would hold up the title page.
 */
export { NodeEnvironment } from './node-environment';
export { northernLights } from './game-sky';
export { NodeOcean } from './ocean-node';
export { NodePresentation } from './node-presentation';
export { BearCoat } from './bear-coat';
export { nodeHair } from '../../../../../arctic-engine/creatures/fur-node.ts';
export { createNodeEffectMaterials, createGameEffects } from './effects/node-factory';
export { COMPUTE_BYTES } from './compute-bytes';
export { moonlitFishNodes } from './fish-node';
export { createNodeMark } from './cue-node';
export { createPanoramaNodeMaterial } from './panorama-node';
export { createFarBergNodeMaterial } from './far-berg-node';
export { createFjordNodeMaterial } from './fjord-node';
export { createSlushNodeMaterial, BERG_FOOT } from './slush-node';
export { createPackNodeMaterial, SceneryCullCamera } from './pack-node';
export { brashNodeResources } from './brash-node';

export type NodeScene = typeof import('./node-scene');
