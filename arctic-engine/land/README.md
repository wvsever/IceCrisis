# land

Used by Ice Race, Last Bear Standing and Arctic Rescue. Moved from Ice Race unchanged; the old paths forward to here.

- [`rocks.ts`](rocks.ts): the surfaces of rock and of basalt, boulders, basalt columns.
- [`mountain.ts`](mountain.ts): mountains far away.
- [`tracks.ts`](tracks.ts), [`track-tiles.ts`](track-tiles.ts): `Tracks`, for the grooves of skis and runners and the marks of belts in land that stays where it is. They keep their depth and their thrown-up edges, in a fine picture where the game wants one and a coarse one for all land. Used by Ice Race. Paws on ice that drifts are in [`ice/prints.ts`](../ice/prints.ts).

- [`landscape.ts`](landscape.ts): puts a landscape from outside around a game, up to the horizon, with the sea that reaches it. The game passes in the function that opens the package. Used by Last Bear Standing and Arctic Rescue in their development builds.

**Still to do:** Imports against the layers are listed in [`tests/known.ts`](../tests/known.ts).
