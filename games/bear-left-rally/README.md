# Bear Left Rally

Alone against the clock over the frozen fjord: 5.2 km of ploughed snow, bare ice, crests and hairpins, with a co-driver who reads the notes. The sixth 3D game, in development; no release is planned. The owner chose the name on 1 January 2027 from the [screening](docs/naming.md). The trademark registers and the stores themselves still have to be searched before any public use.

```
npm ci
npm run dev                     # plays in the browser at the address it prints
npm run build && npm run preview
DEVELOPMENT_CONTENT=<folder> npm run build:development    # with the fjord of the Arctic Factory, into dist-development/
```

[How to make the folder with the landscape](../../arctic-factory/docs/lifecycle.md#use-in-development-builds-of-the-games); this game uses `AF-LANDSCAPE-002`. Without it the stage stands between the mountains of the engine.

| | Keys | Gamepad |
|---|---|---|
| Gas, brake and reverse | W, S or arrows | Triggers |
| Steer | A, D or arrows | Left stick |
| Handbrake | Space | A |
| Back on the road, for 5 seconds | R | Y |
| Camera behind or on the bonnet | C | X |
| Pause | Esc | |

## The game

- Three seconds of countdown, two splits, a finish. The best run is kept in the browser, and each split says how far you are from it.
- A car more than 30 m from the road is put back, which also costs 5 seconds.
- The notes come as cards with an arrow, and aloud. Only a voice that is on the computer itself is used, as others send the words to a server. Numbers go from 1, slowest, to 6, nearly flat out; HP is a hairpin.
- Day, evening, dusk or night. At dusk and at night the lamps of the car are on.

## How it is made

| Part | Where |
|---|---|
| The car, the road, the notes, the heights | Engine: [`sim/`](../../arctic-engine/sim/README.md) |
| Snow with tracks, sky, powder, last pass, landscape | Engine: `land/`, `sky/`, `effects/`, `picture/` |
| The stage and what a wheel stands on | `src/sim/stage.ts` |
| Countdown, splits, penalties | `src/sim/rally.ts` |
| A driver for the menu and the checks | `src/sim/driver.ts` |
| The car as it looks, the roadside, the world | `src/view/` |

The rules are pure and run at 60 steps a second; the picture goes between two steps. Native WebGPU draws it, and WebGL 2 is the fallback. Everything but the landscape is made in code: there are no model, picture or sound files.

## How the car has to feel

[The numbers, and the sheet for a test drive](docs/feel.md). `tests/feel.test.ts` holds the car to them.

## Checks

`npm test` also drives the whole stage. `node e2e/check.mjs` opens the build in a browser with native WebGPU, and fails when something else draws; `--backend=webgl2` checks the fallback, `--gpu` uses a real graphics card.

## Not there yet

- Nobody has played it with a real graphics card, so neither its speed nor how the car feels in the hands is known. It was driven by its own driver and drawn in software, where the snowy ground takes by far the most time of a picture.
- The landscape in the pictures was built with another Python and NumPy than the factory prescribes, and its clearance check found one drying rack in the village that hangs 1 cm too high. The descriptors passed.
- One stage, one car, one player. Nothing beside the road stops the car: poles, signs and the land of the Arctic Factory have no bodies.
- The car cannot roll over and does not get damaged.
- No touch controls.
