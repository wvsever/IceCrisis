# water

- [`swell.ts`](swell.ts): on the graphics card, the rings of waves from something that falls into the water and the wake of a ship. `makeSwell` gets its numbers from the rules of the game, so both have the same waves. Used by Ice Race.
- [`water-waves.ts`](water-waves.ts): one seamless picture of wind waves and froth, for `surface.ts`. Used by Ice Race and the games on foot.
- [`flat-mirror.ts`](flat-mirror.ts): the scene drawn again from below the water, for what is near. Used by the games on foot. [`mirror-camera.ts`](mirror-camera.ts) places its eye, and any other mirror can use that.
- [`coarse-mirror.ts`](coarse-mirror.ts): a cheap mirror. Large things are melted down once into a few coloured shapes, and only those are drawn. The game says what each thing looks like from far. Used by Ice Race.
- [`reflections.ts`](reflections.ts): what the water asks of a mirror. Both kinds answer it, so a material need not know which one it has.
- [`surface.ts`](surface.ts): what open water does to light. Wind waves in several sizes with the direction, time, speed and height as input, how they look from low down, how much they mirror, how rough they are, and froth. Each game makes its own material from these. Used by Ice Race and the games on foot.
