/**
 * The words of the shading language of three.js (TSL), with loose types. The real types follow every vector through every sum, which makes long shaders
 * slow to check and full of casts; a mistake in a shader shows when it is built, on both backends, and the browser tests fail on it.
 */
import * as T from 'three/tsl';

/** Any value in a shader. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type N = any;
type F = (...a: N[]) => N;
const t = T as unknown as Record<string, N>;

export const float: F = t.float, int: F = t.int, uint: F = t.uint, bool: F = t.bool, vec2: F = t.vec2, vec3: F = t.vec3, vec4: F = t.vec4, ivec2: F = t.ivec2, mat2: F = t.mat2, mat3: F = t.mat3, mat4: F = t.mat4, color: F = t.color, array: F = t.array;
export const Fn: F = t.Fn, If: F = t.If, Loop: F = t.Loop, Break: F = t.Break, Continue: F = t.Continue, Discard: F = t.Discard, Return: F = t.Return, select: F = t.select;
/**
 * Values that are the same for everything in one picture. three.js gives each object its own copy of a value unless it is told so, and sends it to the
 * graphics card for each of them: thousands of small parcels per picture, which made WebGPU twice as slow. What differs per material goes through `own`.
 */
export const uniform: F = (...a) => t.uniform(...a).setGroup(t.renderGroup), uniformArray: F = (...a) => t.uniformArray(...a).setGroup(t.renderGroup);
export const texture: F = t.texture, cubeTexture: F = t.cubeTexture, property: F = t.property, attribute: F = t.attribute, varying: F = t.varying, varyingProperty: F = t.varyingProperty, materialReference: F = t.materialReference, reference: F = t.reference, pmremTexture: F = t.pmremTexture;
export const abs: F = t.abs, acos: F = t.acos, asin: F = t.asin, atan: F = t.atan, ceil: F = t.ceil, clamp: F = t.clamp, cos: F = t.cos, cross: F = t.cross, dFdx: F = t.dFdx, dFdy: F = t.dFdy, distance: F = t.distance, dot: F = t.dot, exp: F = t.exp, exp2: F = t.exp2, floor: F = t.floor, fract: F = t.fract, fwidth: F = t.fwidth, inverse: F = t.inverse, length: F = t.length, log: F = t.log, log2: F = t.log2, max: F = t.max, min: F = t.min, mix: F = t.mix, mod: F = t.mod, normalize: F = t.normalize, pow: F = t.pow, reflect: F = t.reflect, refract: F = t.refract, round: F = t.round, saturate: F = t.saturate, sign: F = t.sign, sin: F = t.sin, smoothstep: F = t.smoothstep, sqrt: F = t.sqrt, step: F = t.step, tan: F = t.tan, acesFilmicToneMapping: F = t.acesFilmicToneMapping, sRGBTransferOETF: F = t.sRGBTransferOETF, transpose: F = t.transpose, any: F = t.any, all: F = t.all;
export const uv: F = t.uv, outputStruct: F = t.outputStruct, screenUV: N = t.screenUV, screenCoordinate: N = t.screenCoordinate, vertexIndex: N = t.vertexIndex, instanceIndex: N = t.instanceIndex, frontFacing: N = t.frontFacing, faceDirection: N = t.faceDirection;
export const cameraPosition: N = t.cameraPosition, cameraViewMatrix: N = t.cameraViewMatrix, cameraWorldMatrix: N = t.cameraWorldMatrix, cameraProjectionMatrix: N = t.cameraProjectionMatrix, modelWorldMatrix: N = t.modelWorldMatrix, modelNormalMatrix: N = t.modelNormalMatrix, modelViewMatrix: N = t.modelViewMatrix;
export const positionGeometry: N = t.positionGeometry, positionLocal: N = t.positionLocal, positionWorld: N = t.positionWorld, positionView: N = t.positionView, positionViewDirection: N = t.positionViewDirection, normalGeometry: N = t.normalGeometry, normalLocal: N = t.normalLocal, normalView: N = t.normalView, normalWorld: N = t.normalWorld, normalWorldGeometry: N = t.normalWorldGeometry, normalViewGeometry: N = t.normalViewGeometry;
export const diffuseColor: N = t.diffuseColor, diffuseContribution: N = t.diffuseContribution, roughness: N = t.roughness, metalness: N = t.metalness, emissive: N = t.emissive, materialColor: N = t.materialColor, materialOpacity: N = t.materialOpacity, materialRoughness: N = t.materialRoughness, materialMetalness: N = t.materialMetalness, materialEmissive: N = t.materialEmissive, materialEnvIntensity: N = t.materialEnvIntensity;
