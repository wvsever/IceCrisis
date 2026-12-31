# water

- [`swell.ts`](swell.ts): on the graphics card, the rings of waves from something that falls into the water and the wake of a ship. `makeSwell` gets its numbers from the rules of the game, so both have the same waves. Used by Ice Race.
- [`water-waves.ts`](water-waves.ts): one seamless picture of wind waves and froth, for `surface.ts`. Used by Ice Race and the games on foot.
- [`surface.ts`](surface.ts): what open water does to light. Wind waves in several sizes with the direction, time, speed and height as input, how they look from low down, how much they mirror, how rough they are, and froth. Each game makes its own material from these. Used by Ice Race and the games on foot.
