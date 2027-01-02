# Bear Left Rally agent instructions

Read the [root instructions](../../AGENTS.md) and the [engine's](../../arctic-engine/AGENTS.md) first.

- The name is **Bear Left Rally**, always in full, and not translated. The owner chose it from the [screening](docs/naming.md); its open sources have to be checked before any public use. Never "Arctic Rally": that is a real event and another browser game.
- Rules in `src/sim/` are pure, in steps of 1/60 s. They import the engine's `core/` and `sim/` only, and never anything that draws.
- Signs: forward is (sin yaw, cos yaw), a turn to the left raises the yaw, `side` and `bend` above zero are to the right. The model of the car looks to +z, so its right side is at -x.
- A change to the road, the car or the surfaces has to keep `npm test` green: the driver must reach the finish without help, on every stage.
- A stage is an entry in `src/sim/courses.ts`. Its `id` is in what players have kept, so it never changes. The roads in Norway are invented: do not call them maps of the real ones. Only Atlantic Road, Trollstigen Rv63 (`trollstigen-rv63`; `trollstigen` is the invented one), Hamnøy, Ørnevegen (`ornevegen`) and Sognefjellet are real. On Sognefjellet the walls of snow that a car hits and those that one sees come from the same numbers in `src/sim/snow-walls.ts`. In Vallavik the walls that a car hits and the rock that one sees come from the same numbers in `src/sim/vallavik.ts`: change them there. The numbers in `src/sim/atlantic-road.json`, `src/sim/trollstigen.json`, `src/sim/hamnoy.json`, `src/sim/ornevegen.json` and `src/sim/sognefjellet.json` are copies from the Arctic Factory: never change them here, and name Kartverket wherever they are used. Their asphalt stays bare: no snow on it (owner, 1 January 2027).
- The landscape of the Arctic Factory comes through `virtual:development-content`, in development builds only: `AF-LANDSCAPE-002` for Frozen Fjord or `AF-LANDSCAPE-007` for Atlantic Road. Do not commit it, and do not go around the guard.
- Look at the pictures of `e2e/check.mjs` after a change to what is drawn. Software drawing says nothing about speed.
