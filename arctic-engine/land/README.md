# land

Used by Ice Race, Bear Left Rally, Last Bear Standing and Arctic Rescue.

- [`rocks.ts`](rocks.ts): the surfaces of rock and of basalt, boulders, basalt columns.
- [`mountain.ts`](mountain.ts): mountains far away.
- [`tracks.ts`](tracks.ts), [`track-tiles.ts`](track-tiles.ts): `Tracks`, for the grooves of skis and runners and the marks of belts in land that stays where it is. They keep their depth and their thrown-up edges, in a fine picture where the game wants one and a coarse one for all land. Used by Ice Race. Paws on ice that drifts are in [`ice/prints.ts`](../ice/prints.ts).

- [`snow-ground.ts`](snow-ground.ts): `SnowGround`, snowy ground with the tracks that vehicles leave in it, fine near the camera and whole up to the sea around it. With [`snow-land.ts`](snow-land.ts) (what a game tells it: heights, the road, bare ice, wind), [`snow-lay.ts`](snow-lay.ts), [`snow-shape.ts`](snow-shape.ts), [`snow-surface.ts`](snow-surface.ts) and [`snow-wind.ts`](snow-wind.ts), which tells [`Powder`](../effects/powder.ts) where the ground is. It came from Ice Race. Used by Ice Race and Bear Left Rally.

- [`landscape.ts`](landscape.ts): puts a landscape from outside around a game, up to the horizon, with the sea that reaches it. The game passes in the function that opens the package. Used by Last Bear Standing, Arctic Rescue and Bear Left Rally in their development builds.

**Still to do:** Imports against the layers are listed in [`tests/known.ts`](../tests/known.ts).
