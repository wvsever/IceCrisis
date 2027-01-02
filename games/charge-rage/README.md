# Charge Rage (provisional title)

Ninety seconds in an open pickup, with a polar bear at the wheel, on the snowed-in car park of an Arctic head office. Drive donuts, and take the unreliable chargers down while you are in one. The seventh 3D game, in development: first version, no release planned. The title has [not been screened](docs/naming.md), so it may not be used in public.

```
npm ci
npm run dev                     # plays in the browser at the address it prints
npm run build && npm run preview
DEVELOPMENT_CONTENT=<folder> npm run build:development    # with the office of the Arctic Factory, into dist-development/
```

[How to make the folder](../../arctic-factory/docs/lifecycle.md#use-in-development-builds-of-the-games); this game uses `AF-LANDSCAPE-006`. **Only that build shows the real office, car park, chargers and trees.** An ordinary build, and `npm run dev`, show plain shapes in the same places: no build outside development may hold content of the Arctic Factory. The rules are the same in both.

| | Keys | Gamepad |
|---|---|---|
| Gas, brake and reverse | W, S or arrows | Triggers |
| Steer | A, D or arrows | Left stick |
| Handbrake | Space | A |
| Back to the start | R | Y |
| Camera | C | X |
| Pause | Esc | |

## The game

- Hold the gas and a steering key, and the pickup slides round, a full turn in under four seconds. Let go, and it drives straight on the way it was going; the other key turns it round. That help is in `src/sim/hand.ts`: with keys alone a tap on the gas ended in a spin.
- A full turn in an even circle with the tail out gives 100 to 200 points. After two on the same spot the snow is worn and gives less and less. Spinning on the spot, a tour of the yard, a slalom and going backwards give nothing, and a hard blow against a wall ends the donut.
- A charger that goes down in a donut, or just before one that gets its full turn, gives 250, and all six 500 more. Then they are repaired and it begins again. One that is simply run over gives nothing and stands again after six seconds. A nudge only bends it. Arrows point to those that still count.
- Each new spot and each charger raise a multiplier, up to five. Five seconds without a donut, a hard wall or going back to the start, and it is gone.
- Holding one key for the whole run gives about 1,000 points; somebody who drives from charger to charger with keys 3,000 to 20,000 (`tests/person.ts`).
- The engine that is heard has turns of its own (`src/revs.ts`): the real one stands at its limiter as long as the wheels spin.
- The car park is light grey concrete and falls 3.1 m from the gate to the far end (5 in 100). The slope is for the eye and for the heights; the truck does not roll down it. `FALL` in `src/sim/yard.ts` and in the factory's `landmark.py` must hold the same numbers, and a test of the scenes compares them.
- Everybody has the same yard on the same day. The best score stays in the browser, with the keys that made it: whoever has those can work the score out again (`src/sim/replay.ts`). During a run the screen says how many points you are ahead of or behind that best run at the same moment. There is no shared list of scores yet, and [Keystone](docs/keystone.md) is not connected.
- The drive to the garage in the cellar turns a quarter and goes down. You can drive it.
- The menu looks from the roof of the office over the terrace, and the truck waits in the yard. On **Start** the camera flies over the terrace to its place behind the truck, and the countdown begins on the way; any key skips it. *Drive again* and *Start again* go straight to the countdown. Whoever asked the system for less movement gets no flight (`src/flight.ts`).
- On the terrace a second bear makes dinner: it fetches a fish from a crate, cuts and salts it at the table, grills it on a green egg and serves it, about once a minute. Two smaller bears help: one cuts carrots at the table, one stirs and tastes the soup. It looks up for a good donut.
- It snows. The flakes go with the gusts, whirl round the truck and shine in its lamps; a little stays lying on it. Cones, lamps on wires, sparks, the flag and the ravens are only for the eye and change no score.
- Day, evening, dusk, or night with northern lights. Four colours of paint.

## How it is made

| Part | Where |
|---|---|
| Car, what it hits, snow, tracks, powder, falling snow, sky, far land, coats and movement of the bears | [Arctic Engine](../../arctic-engine/README.md) |
| Office, car park, chargers, fence, hedges, trees, land | Arctic Factory: `AF-LANDMARK-001` in `AF-LANDSCAPE-006` |
| Pickup and polar bear | [3D Factory](../../3d-factory/README.md): `arctic-pickup`, `polar-bear-cub` |
| The yard: one list for the rules and the picture | `src/sim/yard.ts` |
| What is a donut; points and chargers; the cook's work | `src/sim/donut.ts`, `run.ts`, `meal.ts` |
| How it all looks; plain shapes for ordinary builds | `src/view/` |

The rules are pure and run at 60 steps a second. Native WebGPU draws the picture, and WebGL 2 is the fallback.

## Checks

`npm test` checks the rules. `node e2e/check.mjs OUT` starts the built game in a browser, takes fixed views and stops on any error; `--only`, `--backend=webgl2`, `--light`, `--size`, `--build=dist-development` and `--whole` choose what it does.

`node e2e/speed.mjs OUT --gpu --build=dist-development` measures on a real graphics card how fast it is and which part takes the time; `--play` also plays a whole run with real keys.

For a remote pickup review, request `games.capture` with `stage: DEV`, `part: charge-rage-pickup` and `backend: webgpu` through the [Remote Execution Factory](../../remote-factory/docs/agent-instructions.md). This uses the ordinary build and returns `truck.png`, `side.png`, `rear.png` and `rear-above.png` at 1280×720, with the original PNGs and a verified receipt. It is not a capture of the full Arctic Factory office. For the detailed office itself, request `landscape.capture` with `factory: arctic-factory`, `stage: DEV`, `scene: AF-LANDSCAPE-006`, `camera: office-overview` (or `office-front`, `office-gable`, `office-terrace`, `office-street`, `office-chargers`, `office-yard`), `lighting: clear-daylight`, `backend: webgpu`.

## Trying new graphics

The menu has a part **Try new graphics** with a box for each thing that is being tried out. Upscaling is on at first, and a browser keeps what somebody changes. A link can carry it too: `?flags=steady`, or `?flags=` for none. `check.mjs` and `speed.mjs` test what players get; `--flags=` switches all off.

| Flag | What it does |
|---|---|
| `steady` (on) | Upscaling: draws 77% of the width and height (50% on a slow card) and builds the [whole picture from several](../../arctic-engine/picture/README.md#fewer-points-several-pictures). WebGPU only. To compare, `?flags=steady&share=0.67` draws another part |

## Known limits

- Sizes of the office were estimated from photographs, and what these do not show was made up. The photographs are [not in the repository](references/aguilonius-hq/README.md) and no texture comes from them.
- Nobody has judged how it drives with a gamepad.
- The pickup shows no damage. Its stance follows a Ford Raptor, as the owner asked, without badge, name or lettering.
