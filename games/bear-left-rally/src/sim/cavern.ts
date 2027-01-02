/** What a tunnel with a roundabout in the middle of the mountain is made of: the numbers that the rules, the rock that one sees and the lamps share. Pure. `vallavik.ts` has the invented one and `vallavik-rv13.ts` the real one. */
export interface Cavern {
  /** The middle of the cavern, the radius of its floor and its height; the radius of the middle of the road around the pillar; the low wall at the foot of the pillar. */
  readonly x: number; readonly z: number; readonly r: number; readonly high: number; readonly round: number; readonly foot: number;
  /** A tunnel that goes on but is closed: its way from the middle, so many metres, and how far from the middle the barriers stand. */ readonly arm: { readonly tx: number; readonly tz: number; readonly long: number; readonly bar: number };
  /** Half the width of a tunnel at the road, the radius of its roof and how high the middle of that lies. */ readonly bore: number; readonly vault: { readonly r: number; readonly up: number };
  /** The concrete before the mouth at the bridge: metres that it stands out at its foot and at its top, half its width inside at both, its height, and how thick it is. */
  readonly hood: { readonly deep: number; readonly top: number; readonly wide: number; readonly narrow: number; readonly high: number; readonly thick: number };
  /** Metres before that mouth over which the roof rises to the height of the concrete; 0 where it does not. */ readonly rise: number;
  /** The raised kerbs: how high, metres over which their worn face rises, half the width of the road between them in a tunnel, the radius of the ring of road on its outside and of the island around the pillar, and from the middle of the cavern to where they begin to sink into the floor of a tunnel and where they are gone. */
  readonly kerb: { readonly high: number; readonly wide: number; readonly road: number; readonly ring: number; readonly island: number; readonly low: number; readonly gone: number };
  /** Metres from the middle to the sides of the block in which the rock is worked out point by point, and between which the cavern becomes a tunnel for the light. */ readonly block: number; readonly fade: readonly [number, number];
  /** The lamps: metres from one to the next along a tunnel, how high they hang, and how far from the middle the row ends; the ring around the pillar; the lamps at its foot. */
  readonly lamps: { readonly every: number; readonly up: number; readonly clear: number; readonly ring: { readonly r: number; readonly up: number; readonly many: number }; readonly foot: { readonly r: number; readonly up: number } };
  /** Radius of the pillar at a height over the floor: it widens into the roof like a tree. */ pillar(h: number): number;
  /** Metres from the middle of the closed tunnel, and along it. */ armOf(x: number, z: number): { readonly along: number; readonly side: number; readonly far: number };
  /** Metres outside what was dug out at the height of the road, below zero inside. `far`: metres from the middle of the road, where that lies in the tunnel. */ dugOf(x: number, z: number, far: number): number;
  /** The same at a height over the road, for the rock alone. `dug`: what `dugOf` says there, `arm` and `r`: metres from the middle of the closed tunnel and of the cavern. */ open(h: number, far: number, arm: number, r: number, dug: number): number;
  /** Metres behind the foot of the nearest kerb, below zero on the road. */ behindKerb(x: number, z: number, far: number): number;
  /** How high a kerb or what is paved behind it lies over the road there. */ kerbOf(x: number, z: number, far: number): number;
  /** Where the signs stand before the roundabout: the one at which one keeps right, and the one that says to give way. Left out where they stand beside the road. */ readonly posts?: readonly (readonly [x: number, z: number])[];
  /** What was measured and not drawn by a rule: the nearest place of the line in the middle of a tunnel, close to the cavern, and how the floor is painted. */
  readonly measured?: { middle(x: number, z: number): { readonly x: number; readonly z: number; readonly far: number } | null; /** Whether the nearest kerb is that of an island. */ island(x: number, z: number): boolean };
  /** The bridge behind the mouth: metres from its ends to its towers, and from one rope to the next; left out where it is as `hanging.ts` has it. */ readonly span?: { readonly end: number; readonly every: number };
}
/** The smaller of two distances, rounded where they meet, as rock is where two tunnels run into one another. */
export const meet = (a: number, b: number, soft: number) => { const h = Math.max(0, soft - Math.abs(a - b)) / soft; return Math.min(a, b) - (h * h * soft) / 4; };
