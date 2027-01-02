# Last Ice

## Rendering direction

Last Ice follows the [mandatory WebGPU-first policy](../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games) and its [agent instructions](AGENTS.md). It draws with WebGPU, through Three.js `WebGPURenderer` and node materials (TSL). Where WebGPU is missing, does not start or is only software, the same renderer draws the same picture with WebGL 2. There is no second set of shaders. When the graphics card is lost the page reloads and goes on from the last save; after a second loss within ten minutes it uses WebGL 2.

A third-person action-adventure for a laptop or desktop, in the spirit of the classic tomb games, with a polar bear. Hot water from a drilling station is hollowing out the glacier and the sea no longer freezes. Siku leaves her cub on the last floe and goes in to stop it.

| Level | What happens |
|---|---|
| 1, The Frozen Heart | Into the glacier: climbing, block puzzles, a flooded tunnel and a guarded pump station. Three ice hearts bring the cold back |
| 2, The Iron Ship | An icebreaker comes for the new ice, and its drones take the cub. By night over thin ice and up the ship's side: gusts on deck, the cargo hold, the engine room with its pistons, the bridge and a ride on the crane. Three breakers cut the power and open the cage |
| 3, The Sleeping Harbour | The cub follows the smell of fish ashore and ends up in a cage on the quay. Over drifting ice to the fishing quay, the boathouse, the container yard, a crate to push, and a windy research ship. Three breakers open the cage, and the two walk home through the settlement and over the bridge |

The title page starts any level.

It is separate from [Arctic Leap](../arctic-leap/README.md) and changes nothing there. It reads four of the [models approved by the owner](../arctic-leap/docs/owner-approved-models.md) from Arctic Leap's folder when it is built, unchanged and without a second copy: the bear, the fish, one floe and the iceberg. When a new bear is approved there under the same file name, this game gets it too. The surfaces, the sky and small props such as drums and crates come from photographs that are free of rights (CC0); [public/CREDITS.md](public/CREDITS.md) names each source. The rest, including the ship, the drilling station and the sound, is made in code.

## Run it
With [Node.js](https://nodejs.org) 22.12 or newer:

```sh
cd games/last-ice
npm ci
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Tests the rules in Node. An automated player finishes all levels with the buttons a player has |
| `npm run build` | Checks types and writes the static site to `dist/` |
| `npm run build:development` | The same with the [fjord of the Arctic Factory](../../arctic-factory/docs/lifecycle.md#use-in-development-builds-of-the-games) (`AF-LANDSCAPE-001`) on the horizon, into `dist-development/`. Needs `DEVELOPMENT_CONTENT`. With the working harbour (`AF-LANDSCAPE-008`) as content, level 3 stands in the real harbour, and its land is on the horizon of the other two |
| `npm run test:backend` | Checks in a browser which graphics the built game really uses, that it falls back when WebGPU is missing, and that it does not when WebGPU is asked for. In software; `-- --gpu` uses the graphics card and the installed Chrome, and also checks what a player gets |
| `npm run test:browser` | Plays the built game in a browser; pictures go to `test-results/`. Slow without a graphics card: run `node e2e/keys.mjs --gpu` and `node e2e/play.mjs --gpu` instead, or pass some of the names in `e2e/record.mjs` as in `node e2e/play.mjs test-results hall,station`, or `node e2e/play.mjs test-results deck,bridge 2` for level 2. `--backend=webgl2` plays the fallback |
| `node e2e/draws.mjs dist 2` | Counts draw calls and triangles at every moment of a level, and times the script, without drawing anything. Takes a minute or two and needs no graphics card |
| `node e2e/views.mjs dist pictures 1` | Takes the same pictures of a level on the graphics card every time, to compare two versions. Without a card: `SOFTWARE=1 node e2e/views.mjs dist pictures 1 shore backend=webgpu`, minutes for each picture |

The browser checks need a build in `dist/`, and without a graphics card `npx playwright install chromium`.

## Play

| Input | Action |
|---|---|
| W A S D | Run and swim; Shift walks |
| Mouse, or arrow left and right | Look around |
| Space | Jump; she grabs a ledge in reach. Hanging: W climbs, A and D move along, S lets go, S with Space leaps back. Under water: swim up |
| E | Grip or release a block, pull a lever, close a valve, place a heart; in water, hold to dive |
| Q or click | Roar: breaks thin ice, stuns drones, shakes icicles loose |
| H | Shows the way to the next goal: an arrow and the distance. It also appears by itself when a goal takes longer than 45 seconds |
| M, Esc | Sound, pause |
| Gamepad | Left stick runs, right stick looks around, A jumps, X is E, B roars, Y is H, Start pauses |

The title page shows the best time and the most fish and memory stones found in each level. The game saves at every checkpoint in the browser. Nothing found or solved is lost when she is caught.

## What comes from the Arctic Engine
Opening and losing the graphics card, models, the basis of sound and input, noise, the movement of the bear, water that answers to her, the camera of the mirrors, northern lights, and the last pass with haze, beams and glow.

What the game keeps, and why:

| Part | Why it stays here |
|---|---|
| Ice and steel made from photographs (`materials.ts`, `photos.ts`) | No other game draws its ice from photographs; the ice of the engine is worked out from its place in the world |
| Surface of the water (`materials.ts`, `nature-waves.ts`) | One material for the open sea, flooded caves and the ship's hold, with the bottom showing through. The water of the engine is for open sea between floes |
| Photographed sky (`nature-sky.ts`) | It is the look of the game; the engine paints its sky |
| Lamps and their shadows (`light-shade.ts`) | The only game with rooms full of lamps. The sun's shadow is worked out together with them |
| Prints (`light-prints.ts`) | One map for snow and for wet paws on steel; the prints of the engine belong to a floe |
| Snow, steam and breath (`effects.ts`, `light-smoke.ts`) | They take light from the lamps, and give their light before the film. Those of the engine give finished colours |
| Things drawn together (`light-joint.ts`) | Made for speed here; worth sharing once another game is held up by its draw calls |
| Openness (`light-pipeline.ts`) | Materials and soft particles need it before the scene is drawn |
| What walls hide (`light-sight.ts`), programs made ahead (`light-ready.ts`) | Worth sharing once a second game has rooms or waits long for its programs |
| Coat of the bear without locks (`bear-coat.ts`) | On WebGPU the bear and its cub wear the swinging locks of the engine, in the light of this game (`bear-locks.ts`). This baked coat is for WebGL 2, low graphics, the ice statue and the cub from far away: it needs no compute pass and takes the light of the lamps better than the layers of the engine |

## How it is built
- `src/sim` holds the rules and the level and uses no browser or drawing code. It runs in fixed steps of 1/60 second, so the same input gives the same run.
- `src/sim/level.ts` says what a level is made of; `glacier.ts`, `ship.ts` and `harbour.ts` are the levels. A level is mostly one list: ice or steel that is added and rooms that are carved out of it. `solid.ts` turns the list into boxes to collide with, and `src/view/terrain.ts` turns the same list into the glacier you see. The visible surface only moves into the ice, never out of it.
- `src/view` draws the state of the game with Three.js on WebGPU, or on WebGL 2 where that is not there. The engine chooses; the canvas tells which one it became (`data-backend`, `data-backend-reason`). `arctic-engine/tests/old-rendering.test.ts` keeps GLSL and the old renderer out of this and the other games.
- `src/view/solid.ts` is the material of everything that is lit. A look is added as a skin: a function that changes colour, roughness, metal and relief. Materials with the same skins share one shader.
- `src/view/world.ts` puts the scene together from parts that do not know each other: `nature` (ice, snow, water, sky, light), `station`, `ship-outside`, `ship-inside`, `things` (what she finds) and `machines` (levers, valves, drones). `stage.ts` holds what they share, `photos.ts` makes materials from photographs without texture coordinates, and `kit.ts` builds steel parts and merges them, so that thousands of parts cost a few draw calls.
- `src/view/light-*.ts` draw the light: `light-pipeline` draws contact shadows and the scene, and hands over to the last pass of the engine; low graphics and WebGL 2 have a simple last pass of their own, `light-shade` gives every material the soft shadows, `light-smoke` draws steam, breath and snow, and `light-prints` keeps the paw prints.
- Level 3 is the harbour `AF-LANDSCAPE-008`, in its own place and size. `src/sim/harbour-shape.json` holds its ground as heights (`land.ts` walks her over it) and its quays, ships, houses and cargo as boxes; [`game_harbour.py`](../../arctic-factory/producer/af_producer/game_harbour.py) measures it from the scene. `harbour.ts` adds the two quay decks, the boathouse, the bridge and everything to play with. A development build draws the scene itself there (`src/view/harbour-land.ts`), in the light of the game; an ordinary build draws the same ground and boxes plainly (`src/view/harbour.ts`). When the scene changes, measure again and see whether the automated player still gets home.
- What is drawn may not look solid where nothing collides: new solid things go in the level's list of boxes first.
- `src/audio.ts` makes all sound.
- Add `?debug` to the address to reach the running game as `lastIce` in the console. `?debug&backend=webgpu` or `webgl2` uses that one or nothing; `lastIce.graphics` says what draws and why.

Before a level is shown, `light-ready.ts` has all its shaders made side by side; the start button counts. Level 2 takes 11 to 13 seconds on a laptop with an Intel Arc, and 18 to 20 with WebGL 2. The sea's mirror and the pictures of the rooms have the same smoothed edges as the main picture, so that they need no programs of their own.

`light-joint.ts` joins what stands still: everything of one material is drawn with one call, and everything solid once more as one shape for the passes that only need depth. What moves as one, such as the crane, gets such a shape too. Parts that are out of view or behind walls are still left out, piece by piece. Nobody has to mark anything: a thing that moves after all is taken out of its joint at that moment. Give a mesh whose points the script changes `userData.alive`. Everything in a joint gets simpler shapes for far away, made in workers while the level loads (`light-far.ts`, `light-simpler.ts`), chosen piece by piece so that they are off by less than half a point of the picture; the edges between pieces never change, so there are no gaps, and copies too small to see are left out. The picture and its mirrors draw the big things as depth alone first (`light-first.ts`).

Not everything is drawn anew in every picture: `light-cull.ts` leaves out what would be too small to see, mirrors take turns with the wide shadows, and a shadow is drawn again at once when something in it moves. `light-sight.ts` leaves out what walls hide: it knows the rooms of the ship and the openings between them (`SHIP_PLAN` in `ship-inside.ts`; change it together with `sim/ship.ts`). Shadows of what stands still are kept, and only what moves is added in each picture. The depths that the hollows and shadows are worked out from are put under the picture before it is drawn, a little further away, so that light is only worked out for what can be seen. Signs, glass, bulbs and the small parts of a bear throw no shadow (`SLIGHT` in `light-shade.ts`).

The pictures for [level 1](docs/realism-1.jpg) and [level 2](docs/realism-2.jpg) show the game before (left, 15dee423) and after (right, bd633b3a) the work on water, snow, steam and fur, drawn with WebGPU on a laptop with an Intel Arc.

Measured there at 1280 x 720 on high graphics, in Chrome: level 1 about 20 ms a picture on its title page, level 2 about 50 ms while she walks, where the first WebGPU version took 57 to 65 ms in the same test. Other laptops were not measured. [Level 1](docs/webgpu-comparison-1.jpg) and [level 2](docs/webgpu-comparison-2.jpg) show the old version on the left and WebGPU on the right; the lamps inside the ship shine differently because the old shader came out wrong on that laptop. When pictures come too slowly the game lowers its own resolution step by step, and raises it again once they come quickly (`sharpness.ts`): with new shaders the first ten seconds or so can be several times slower than the rest. "Low graphics" on the title page draws fewer pixels and leaves out the glow, contact shadows and light beams. The second round of visual work was done without a limit on cost, at the owner's wish; the round for speed is issue 950.
