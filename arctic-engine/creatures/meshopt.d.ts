/** The part of the simplifier in Three.js that this module and the games use; @types/three does not describe it. */
declare module 'three/examples/jsm/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    readonly ready: Promise<void>;
    /** Returns the shorter index list and its error relative to the size of the model. */
    simplifyWithAttributes(index: Uint32Array, positions: Float32Array, positionStride: number, attributes: Float32Array, attributeStride: number,
      weights: number[], locked: Uint8Array | null, targetIndexCount: number, targetError: number, flags?: string[]): [Uint32Array, number];
    /** Metres per unit of relative error. */
    getScale(positions: Float32Array, stride: number): number;
  };
}
