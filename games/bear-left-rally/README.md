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
| Start again at once | Backspace | Back |
| Pause | Esc | |

## The game

- Three seconds of countdown, two splits, a finish. The best run is kept in the browser, and each split says how far you are from it.
- The best run also drives along as a ghost, and the clock says how far it is ahead or behind. After the finish you can watch your run from beside the road.
- Medals for 4:13, 4:24 and 4:45. The car's own driver can win each of them without touching anything; whether they suit people is not known.
- A car more than 30 m from the road, or one that lies on its side or roof, is put back, which also costs 5 seconds.
- Heaps of pressed-up ice stand behind the sharp bends, on the inside of some and along the road. They and the gates stop a car. Poles, signs and banners fall over and stay down for that run.
- A hard blow to the nose costs power, up to 60% of it, and bends the steering, so the car pulls to one side. That lasts until the finish. A blow from the side or behind leaves only marks in the numbers; the car does not look damaged yet.
- The car can roll over, and trips when it slides sideways into ice.
- The notes come as cards with an arrow, and aloud. Only a voice that is on the computer itself is used, as others send the words to a server. Numbers go from 1, slowest, to 6, nearly flat out; HP is a hairpin.
- Day, evening, dusk or night. At dusk and at night the lamps of the car are on.

## How it is made

| Part | Where |
|---|---|
| The car, the road, the notes, the heights | Engine: [`sim/`](../../arctic-engine/sim/README.md) |
| Snow with tracks, sky, powder, last pass, landscape | Engine: `land/`, `sky/`, `effects/`, `picture/` |
| The stage and what a wheel stands on | `src/sim/stage.ts` |
| Countdown, splits, penalties | `src/sim/rally.ts` |
| What the driver did in each step, for the ghost and the film; a ghost from before a change to the rules is dropped | `src/sim/tape.ts` |
| What stands beside the road, one list for the rules and the picture, and hitting it | `src/sim/solid.ts` |
| A driver for the menu and the checks | `src/sim/driver.ts` |
| The car as it looks, the roadside, the world | `src/view/` |

The rules are pure and run at 60 steps a second; the picture goes between two steps. Native WebGPU draws it, and WebGL 2 is the fallback. Everything but the landscape is made in code: there are no model, picture or sound files.

## How the car has to feel

[The numbers, and the sheet for a test drive](docs/feel.md). `tests/feel.test.ts` holds the car to them.

## Checks

`npm test` also drives the whole stage. `node e2e/check.mjs` opens the build in a browser with native WebGPU, and fails when something else draws; `--backend=webgl2` checks the fallback, `--gpu` uses a real graphics card. `node e2e/speed.mjs --gpu` lets the car drive itself there and says how long pictures take, and how much of that each part of the scene is.

## Not there yet

- On a laptop with Intel Arc, at 1920x1080, it draws about 56 pictures a second on the road (1 January 2027, without a window, and about as fast as that goes there). The snowy ground takes the most, 6 to 9 ms of a picture. No person has driven it yet, so how the car feels in the hands is not known.
- The landscape in the pictures was built with another Python and NumPy than the factory prescribes, and its clearance check found one drying rack in the village that hangs 1 cm too high. The descriptors passed.
- One stage, one car, one player.
- The land of the Arctic Factory has no bodies. Nobody gets there: the nearest, the icebreaker, lies 80 m from the road, and a car is put back at 30.
- The car rolls over to the side, but not over its nose. Damage is shown in words, not on the car.
- No touch controls.
