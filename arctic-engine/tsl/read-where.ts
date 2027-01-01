/** Reading a picture only at the points of the screen where it can be seen. */
import type { Texture } from 'three';
import type { Node } from 'three/webgpu';
import { dFdx, dFdy, Fn, If, texture, vec4 } from 'three/tsl';

/**
 * The picture at `at` where `shows`, and `plain` elsewhere, as cheap as no picture at all. Use it where whatever it gives counts for nothing unless `shows`.
 * How fast the place changes from point to point is taken before, as the points beside this one may not read the picture;
 * `across` gives it, along x and y of the screen, when it is known already.
 */
export const readWhere = (shows: Node<'bool'>, picture: Texture, at: Node<'vec2'>, plain: readonly [number, number, number, number] = [0, 0, 0, 0], across?: readonly [Node<'vec2'>, Node<'vec2'>]): Node<'vec4'> => Fn(() => {
  const p = at.toVar(), x = (across?.[0] ?? dFdx(p)).toVar(), y = (across?.[1] ?? dFdy(p)).toVar(), seen = vec4(...plain).toVar();
  If(shows, () => { seen.assign(texture(picture, p).grad(x, y)); }); return seen;
})().toVar() as unknown as Node<'vec4'>;
