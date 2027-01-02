/** What the drawing of snowy ground has to know about a piece of land with a road or a trail over it. The game describes its land once. */
import type { Node } from 'three/webgpu';
import type { Ground } from '../sim/ground.ts';

export interface SnowLand {
  readonly ground: Ground;
  /** Half the width of the hard snow in the middle of the way, and the width of one pass of the machine that made it. */ readonly lane: number; readonly pass: number;
  /** Where a place lies: metres to the right of the middle of the way, metres beyond the foot of its snow bank, and the direction of the way there. */ lay(x: number, z: number): { side: number; beyond: number; tx: number; tz: number };
  /** 1 on bare ice, 0 on snow. */ ice(x: number, z: number): number;
  /** The way the wind blows, one long, and its speed two metres over the ground. Drifts and flying snow follow it. */ readonly wind: { readonly x: number; readonly z: number; readonly speed: number };
  /** How far the frozen sea around the land goes on, in metres. 570 when nothing is said. */ readonly sea?: number;
  /** Draws the land with fewer points from some hundred metres away: for land so large that its pieces alone hold up the picture. */ readonly thinned?: boolean;
  /** Metres between two points of the tracks far away. Larger land needs more, or the picture gets too large for the graphics card. */ readonly farPoint?: number;
  /** The height of something flat and hard, such as paving, where a place lies within the snow banks. Snow that thins out on it then breaks up into patches and crumbs and lets it show between them. A function gives it for paving that is not level. */ readonly paved?: number | ((at: Node<'vec2'>) => Node<'float'>);
  /** Its colour where it is dry and where snow melts on it, linear; asphalt when nothing is said. Only thin rims of snow show it: the paving itself is drawn by the game. */ readonly paving?: readonly [dry: readonly [number, number, number], wet: readonly [number, number, number]];
  /** How uneven the snow lies near by, in metres. Where it ends thinly on something flat, its edge then frays instead of following the points of the mesh. 0 when nothing is said. */ readonly frayed?: number;
  /** Cars drive here: where their wheels go the hard snow is worn smooth, polished to ice in places and soiled, loose snow has drifted over it, and the banks hold old dirty snow. Only the look; what grips is the game's own matter. */ readonly driven?: boolean;
  /** The sea around the land is open water, with its surface at 0, so there is no frozen sea; the game draws the water. So many metres above it the waves keep the rock bare of snow. */ readonly washed?: number;
  /** The land is a mountain with no sea around it: where it rises more than so many metres for each metre, snow does not hold, and the bare rock shows. */ readonly crags?: number;
  /** The land goes over into mountains that are drawn in another way. From afar it then looks as they do, so nobody sees where one ends: `much`, 0 to 1, of this colour, this normal in the world and this share of the light of the sky. `faces`: the way the ground faces; `away`: metres to the eye; `beyond`: metres beyond the foot of the snow bank, as in `lay`. */ afar?(faces: Node<'vec3'>, away: Node<'float'>, beyond: Node<'float'>): { readonly much: Node<'float'>; readonly colour: Node<'vec3'>; readonly normal: Node<'vec3'>; readonly ao: Node<'float'> };
  /** Where wind and sun have left no snow, 0 to 1: brown heath with grey stones lies open there. */ cleared?(x: number, z: number): number;
  /** Early summer: the land is bare heath of moss, heather, dry grass and stones, and this says how much of a place, 0 to 1, still lies under old snow. */ readonly thawed?: (x: number, z: number) => number; /** Up to what height heath grows on thawed land; above it stones take over. */ readonly heath?: number; /** That land lies at the sea: pale and green grass, brown heather, and between them smooth slabs of grey rock, the more the lower. */ readonly coast?: boolean;
}
/** Towards the sun, one long: where it stands for what is worked out once, and where it is in this picture. */
export interface SnowSun { readonly still: { readonly x: number; readonly y: number; readonly z: number }; readonly now: Node<'vec3'> }
