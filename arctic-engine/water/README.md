# water

- [`swell.ts`](swell.ts): on the graphics card, the rings of waves from something that falls into the water and the wake of a ship. `makeSwell` gets its numbers from the rules of the game, so both have the same waves. Used by Ice Race.
- [`water-waves.ts`](water-waves.ts): one seamless picture of wind waves and froth, for `surface.ts`. Used by Ice Race and the games on foot.
- [`flat-mirror.ts`](flat-mirror.ts): the scene drawn again from below the water, for what is near. Used by the games on foot. [`mirror-camera.ts`](mirror-camera.ts) places its eye, and any other mirror can use that.
- [`coarse-mirror.ts`](coarse-mirror.ts): a cheap mirror. Large things are melted down once into a few coloured shapes, and only those are drawn. The game says what each thing looks like from far. Used by Ice Race.
- [`reflections.ts`](reflections.ts): what the water asks of a mirror. Both kinds answer it, so a material need not know which one it has.
- [`surface.ts`](surface.ts): what open water does to light. Wind waves in several sizes with the direction, time, speed and height as input, how they look from low down, how much they mirror, how rough they are, and froth. Each game makes its own material from these. Used by Ice Race and the games on foot.
- [`ice-water.ts`](ice-water.ts): open water between floes, made from all of these. The ice goes on below the surface, froth laps at its edge, and new ice dulls the mirror. The game passes in its waves, wind, mirror and live water. Used by the games on foot.
- [`long-waves.ts`](long-waves.ts): the long, low waves that carry what floats. One table gives the height to the program and to the graphics card. Used by the games on foot.
- [`shore-map.ts`](shore-map.ts): how far every place in the sea is from the ice, drawn from the floes of the rules for each picture. Used by the games on foot.
- [`trails.ts`](trails.ts): the trail of a swimmer where the live water cannot run. Used by the games on foot on WebGL 2.
- [`live-water.ts`](live-water.ts): water that answers. Waves run out from whatever moves or falls into it, come back from ice, and leave foam. The game says which water is open and what its bodies do to it. Used by all games but Last Ice. On WebGL 2, which has no compute passes, each game draws a simpler trail.

  It is the simulation of Ice Race. Arctic Leap uses it too and gave up its own (GM-01). It counts the steps itself (`centre`, `advance`, `show`), so that a replay gives the same water. `coast` in place of `open` works out the edge of the ice once for each step, for games that have to search for it. `stir` lets a game add what is its own: in Arctic Leap ice that drifts, the swell that laps at it, and strokes, splashes and fish.
