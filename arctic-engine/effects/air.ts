/** What things in the air have to know about the world they fly through. The game owns all of it and passes it in once. */
import type { Node } from 'three/webgpu';

type F = Node<'float'>; type V3 = Node<'vec3'>;
export interface Wind {
  /** Where it blows to, along x and z, one long. */ way: Node<'vec2'>;
  /** Metres a second. */ speed: F;
  /** Metres of air that have gone by. Added up by the game: speed times time would throw everything about when the speed changes. */ gone: F;
  /** Metres along the wind, and across it. */ along(x: F, z: F): F; across(x: F, z: F): F;
  /** How strong it is now at a place given along and across the wind, 0 to 1. */ gust(along: F, across: F): F;
}
export interface Air {
  /** Seconds. */ time: F;
  /** Towards the sun, one long. */ sun: V3;
  /** The colour that lit snow has in this picture, and that of the air far away: ready to be shown, as the picture wants them. */ white: V3; grey: V3;
  /** Share of a place that the air hides, 0 to 1. */ haze(at: V3): F;
  /** How high the ground stands above the water at a place, in metres. 0 where there is only water. */ heightOf(x: F, z: F): F;
  wind: Wind;
}
