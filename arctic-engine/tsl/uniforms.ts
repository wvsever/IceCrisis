/**
 * Values from the game in a shader.
 *
 * The rule: a value that is the same for everything in one picture comes from here. What differs for each object uses `uniform(…).onObjectUpdate(…)`,
 * and what differs for each material `materialReference(…)`; those stay with the object.
 *
 * Without this, three.js gives every object its own copy of the value and sends it to the graphics card for each of them, in each picture. Last Ice found that
 * these thousands of small parcels made WebGPU twice as slow. In the group of the picture there is one copy for all objects of a program.
 *
 * Set the value before `render()` or `compute()`. A value that changes while a picture is being drawn, such as in `onBeforeRender`, is not seen by the rest of that picture.
 */
import { Color, Matrix3, Matrix4, Vector2, Vector3, Vector4 } from 'three';
import type { Node } from 'three/webgpu';
import { renderGroup, uniform, uniformArray } from 'three/tsl';

/** A node to calculate with, and the value that the game sets. */
export type Shared<T extends string, V> = Node<T> & { value: V };

/** One value for the whole picture. A colour comes out as three numbers of linear light. */
export function shared(value: number): Shared<'float', number>;
export function shared(value: number, type: 'float'): Shared<'float', number>;
export function shared(value: number, type: 'int'): Shared<'int', number>;
export function shared(value: number, type: 'uint'): Shared<'uint', number>;
export function shared(value: Vector2): Shared<'vec2', Vector2>;
export function shared(value: Vector3): Shared<'vec3', Vector3>;
export function shared(value: Color): Shared<'vec3', Color>;
export function shared(value: Vector4): Shared<'vec4', Vector4>;
export function shared(value: Matrix3): Shared<'mat3', Matrix3>;
export function shared(value: Matrix4): Shared<'mat4', Matrix4>;
export function shared(value: unknown, type?: 'float' | 'int' | 'uint'): unknown {
  return (uniform as (value: unknown, type?: string) => ReturnType<typeof uniform>)(value, type).setGroup(renderGroup);
}

/** A list of values for the whole picture. The game changes what is in the list, never its length. */
export const sharedList = (values: Vector4[]) => uniformArray<'vec4'>(values, 'vec4').setGroup(renderGroup) as ReturnType<typeof uniformArray<'vec4'>>;
