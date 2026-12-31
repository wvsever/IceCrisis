# effects

Small things in the air. A game describes its air once, as an [`Air`](air.ts): time, sun, wind, haze, the colour of lit snow and how high the ground is.

- [`snowfall.ts`](snowfall.ts): `Snow`, for falling snow in three depths, grains and streams that the wind drives over the ice, and crystals that glitter on a clear day. Used by Last Bear Standing and Arctic Rescue.
- [`bursts.ts`](bursts.ts): `Bursts`, for splashes, puffs of snow and splinters of ice. Used by the same two games.
- [`particles.ts`](particles.ts): clouds of soft points that face the screen, for spray, smoke and lights far away. Moved from Ice Race unchanged; used by it and Arctic Rescue.
- [`breath.ts`](breath.ts): `Breath`, puffs in cold air. Used by the same two games and Ice Race, which passes in the light of its course.
- [`flecks.ts`](flecks.ts): many soft specks in one draw, each drawn out along the way it moves.
- [`heights.ts`](heights.ts): `Heights`, a picture of the ground from above, so snow lies on ice and blows out over the water.

Snow that is thrown up, over land that stays where it is. The game describes its land once, as a [`Snowfield`](snowfield.ts). Used by Ice Race:

- [`powder.ts`](powder.ts): `Powder`, for what a source throws up: puffs with their grains, clods, and chips of ice.
- [`swarm.ts`](swarm.ts): `Swarm`, many small things that a compute program moves with drag, wind and the ground. On WebGPU only those that are alive are moved and drawn. This is the one to use for things that have to land somewhere.
- [`puffs.ts`](puffs.ts): soft clouds that are lit from six sides, and the shade they throw.
- [`ground-drift.ts`](ground-drift.ts): veils over the ground, plumes off the crests, crystals in the air.

Arctic Leap has bursts of its own that follow from their age alone (`effects/burst-*.ts`). GM-01 decides which of its kinds move over to `Swarm`.

In `snowfall.ts`, `bursts.ts` and `breath.ts` nothing is stored or sent for each speck in each picture: its place follows from its number and the time. On WebGL 2 the same code runs, with fewer specks when the game asks for that.

**Still to do:** the colours are finished ones, for a picture that is already on the curve of the film ([decision 0005](../../docs/architecture/decisions/0005-materials-give-light.md)). `particles.ts` reads `NOW` of the sky, which should be passed in (AE-05B).
