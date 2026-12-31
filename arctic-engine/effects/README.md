# effects

Small things in the air. A game describes its air once, as an [`Air`](air.ts): time, sun, wind, haze, the colour of lit snow and how high the ground is.

- [`snowfall.ts`](snowfall.ts): `Snow`, for falling snow in three depths, grains and streams that the wind drives over the ice, and crystals that glitter on a clear day. Used by Last Bear Standing and Arctic Rescue.
- [`bursts.ts`](bursts.ts): `Bursts`, for splashes, puffs of snow and splinters of ice. Used by the same two games.
- [`particles.ts`](particles.ts): clouds of soft points that face the screen, for spray, smoke and lights far away. Moved from Ice Race unchanged; used by it and Arctic Rescue.
- [`breath.ts`](breath.ts): `Breath`, puffs in cold air. Used by the same two games and Ice Race, which passes in the light of its course.
- [`flecks.ts`](flecks.ts): many soft specks in one draw, each drawn out along the way it moves.
- [`heights.ts`](heights.ts): `Heights`, a picture of the ground from above, so snow lies on ice and blows out over the water.

Nothing here is stored or sent for each speck: its place follows from its number and the time. On WebGL 2 the same code runs, with fewer specks when the game asks for that.

**Still to do:** the colours are finished ones, for a picture that is already on the curve of the film ([decision 0005](../../docs/architecture/decisions/0005-materials-give-light.md)). `particles.ts` reads `NOW` of the sky, which should be passed in (AE-05B).
