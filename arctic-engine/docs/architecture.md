# Arctic Engine: architecture and modules

Status, 2 January 2027: the shared runtime is used by all seven games. See the [engine README](../README.md) for current adoption. The historical "Comes from" column describes migration sources at [`72fa4e0f`](https://github.com/wvsever/IceCrisis/tree/72fa4e0f7b3b9b0f67a2b40d84239fbb7f4657f4).

## What it is

All seven games use `WebGPURenderer` and TSL on Three.js 0.188.0. The original migration consolidated existing code; Bear Left Rally adds shared vehicle, road and ground simulation under [decision 0008](../../docs/architecture/decisions/0008-a-rally-game.md). The [inventory](../../docs/programme/inventory.md) describes the historical starting point.

- **Modules, not a framework.** A game calls functions and small classes. It keeps its own frame loop, world and rules.
- **Source, not a package.** Relative imports, no build step ([decision 0002](../../docs/architecture/decisions/0002-engine-as-source-modules.md)).
- **Folders appear with their first code.** The table is a map for the move, not a list of folders to create.

## Layers

```text
client       optional: runs a multiplayer game on foot   may read everything but the server; nothing depends on it
debug        capture, timers, diagnostics            may read everything; nothing depends on it
picture      last pass, exposure, tone, smoothing
scenes       water  ice  land  sky  light  creatures  effects  built  visibility
tsl          noise, optics, haze, film curves, material helpers
gpu          opening the renderer, limits, loss, compute, Three.js internals
assets  audio  input                                 browser, no drawing rules
net  server                                          messages, prediction, rooms
core  sim                                            pure: no browser, no three, no clock
```

A module may use its own layer and the layers below it. Two exceptions make the server possible: `net` and `server` use only `core` and `sim`, and `core` and `sim` use nothing else. Modules in `scenes` do not import each other; what they share, such as the sun, the wind or the height of the water, is passed in by the game. All may use the types in `contracts/`. A [test](../tests/boundaries.test.ts) checks this. [`e2e/`](../e2e/README.md) is outside the layers: it holds the tools for browser checks, which run in Node, and no module may use it.

## Modules

| Module | Owner | Contains | Comes from |
|---|---|---|---|
| `core/` | AE-08 | Seeded chance, fixed step with a cap on catching up, small vector maths | `games/common/sim/random.ts`; Arctic Leap `simulation/math.ts` |
| `sim/` | AE-08 | Building blocks for physics: convex floes that drift, crack and split; a walker on moving ground; swept contact; routes; ground height grids, vehicle dynamics, road geometry and pace notes | `games/common/sim/`; contact in Arctic Leap `simulation/` |
| `net/` | AE-08 | Connection, message envelope, input numbering, prediction and correction | `games/common/net/`, Ice Race `src/net/` |
| `server/` | AE-08 | WebSocket host with origin check and limits, rooms, lobby, bots, resume | `games/common/server/`, Ice Race `server/` |
| `gpu/` | AE-02 | Opening WebGPU with features and limits, WebGL 2 as fallback, loss and recovery, compute budget, pipeline preparation, the one file with Three.js internals | Ice Race `renderer.ts`, `prepare.ts`, `order.ts`; Last Ice `renderer.ts`; Arctic Leap `backend-selection.ts`, `native-compute.ts`, `recovery-*.ts` |
| `tsl/` | AE-03 | Noise, slopes, haze, ice and water optics, film curves, scattering functions | Ice Race `noise.ts`, `film.ts`; Arctic Leap `shaders/`; Last Ice `tsl.ts` |
| `water/` | AE-04A | Waves, interactive water, reflection, foam, spray | Ice Race `water-waves.ts`, `water.ts`, `live.ts`, `mirror.ts`, `foam-field.ts`, `spray-gpu.ts`; Arctic Leap `ocean-*`, `water-compute.ts`; `games/common/view/water.ts` |
| `ice/`, `land/` | AE-04B | Surfaces of ice, snow and rock; floe and berg shapes; drift ice; mountains; prints; snowfall and blowing snow | Ice Race `frozen.ts`, `ice.ts`, `ice-shapes.ts`, `rocks.ts`, `mountain.ts`, `snow/`; Arctic Leap `snow-*`, `effects/snowfall*`; `games/common/view/ice-*`, `tracks.ts` |
| `sky/`, `light/` | AE-05B | Sky, clouds, aurora, weather, sun, shadows, lamps, light states that blend | Ice Race `sky.ts`, `light.ts`, `aurora.ts`, `still.ts`, `lamps.ts`; Arctic Leap `atmospheric-scattering.ts`, `stable-sun-shadow.ts`; Last Ice `light-*` |
| `picture/` | AE-05A | One last pass with parts that can be switched: contact shadow, glare, fog, exposure, tone, edges | Ice Race `picture.ts`; Last Ice `light-pipeline.ts`; Arctic Leap `node-presentation.ts`, `glare.ts` |
| `built/`, `effects/` | GM-04, then whoever needs them | Houses, gear on the shore, weathered surfaces and the parts they are made from; clouds of soft points | Ice Race `kit.ts`, `weathered.ts`, `houses.ts`, `harbour-gear.ts`, `particles.ts` |
| `creatures/` | AE-06 | Coat near and far, wetness, blending of clips, feet on the ground, springs | Arctic Leap `fur-node.ts`, `fur-base.ts`, `animation.ts`, `bear-*.ts`; Ice Race `fur.ts`; `games/common/view/{bear,coat}.ts`; Last Ice `bear*.ts` |
| `visibility/` | AE-10 | Levels of detail, culling, spatial index | `arctic-factory/runtime/src/lod.js` (as a new TypeScript version), Arctic Leap `lod.ts`, `brash-cull-index.ts` |
| `debug/` | AE-10 | Timer for each pass, frame statistics, adaptive resolution, fixed-view capture with a check for flat pictures | Arctic Leap `gpu-timer.ts`, `webgpu-frame-timing.ts`; Ice Race `e2e/speed.mjs`, `scenery.mjs`; `games/common/view/pace.ts`, `e2e/browser.mjs` |
| `assets/` | AE-09 | Loading a package by ID and hash, levels, sharing and releasing, streaming when a game needs it | `games/common/content.ts`, `view/assets.ts`; Arctic Leap `assets/` |
| `client/` | GM-04 | Optional: runs a multiplayer game on foot that describes itself as one object. Only Last Bear Standing and Arctic Rescue are run by it; others take single files | `games/common/view/` |
| `audio/`, `input/`, `camera/` | AE-09 | Sound synthesis and mixing; keys, pointer and pad; camera obstruction and smoothing | `games/common/view/sound.ts`; Arctic Leap `audio/`, `camera/obstruction.ts`; Ice Race `pad.ts` |

"Comes from" records historical migration candidates, including removed `games/common/` paths. For implemented files, consumers and remaining limitations, use each current module README and the engine source.

## Contracts that everyone needs first

These are TypeScript types in [`contracts/`](../contracts/README.md). They are small on purpose.

### Light and colour
The one real incompatibility today: Ice Race materials end with a finished colour on the film curve, while Arctic Leap and the factory viewer end with linear light. [Decision 0005](../../docs/architecture/decisions/0005-materials-give-light.md):

- An engine material gives **linear light** in the working colour space, and separately the share of it that comes from the sky.
- What happens then is the job of a **finish** that the game passes in: `finish(light, skyShare, transparent) → output`. Ice Race's present film curve is one finish, plain linear output is another.
- Exposure is applied in one place, by the finish or the last pass, never by a material.
- Light recipes from the Arctic Factory are in lux and cd/m². The game converts them once, when it loads them.

### Frame inputs
Sun direction and light, wind, time and water height are values that the game owns and passes to modules. A module keeps no global of its own for them. `NOW` in `tsl/light-now.ts` is such a global; it came from Ice Race and is to be replaced.

### Units and axes
Metres, seconds, radians, Y up, right-handed. Forward is −Z in landscapes. Character files face +Z; the loader turns them, so nobody else has to know.

### Waves
Waves that lift something in the rules are a pure function in `sim/` or in the game. The picture uses the same function or adds small ripples that cannot be mistaken for it.

### Ownership of graphics memory
Who creates a texture, buffer or target releases it. Borrowed ones are never released by the borrower. After loss of the device everything is made again from data in ordinary memory.

### Rules and picture
Compute shaders never decide a rule. The server and Node tests get the same result without a graphics card.

## Native WebGPU and the fallback

WebGPU is opened first, with every useful feature and limit the card offers. WebGL 2 goes through the same renderer and the same TSL, with fewer effects. It has to be playable, not equal. When a test asks for WebGPU, it gets WebGPU or an error.

After loss of the device, reloading the page and resuming is good enough and works in four games. Rebuilding inside the session exists only in Arctic Leap. It stays there as an option; other games need not take it.

## What stays in the games

Rules, courses and levels, scoring, bots, wire format of the game's state, camera behaviour, art direction, texts, menus, and objects that only one game has, such as race boats or the inside of the ship in Last Ice.

## What is built but not in play

Arctic Leap has tested code on `main` that no player sees: strand fur, fur guides on the graphics card, the original FFT ocean experiment, ambient occlusion (GTAO), temporal reprojection, spindrift and culling on the graphics card. A count by imports finds 49 such files with about 3,900 lines. This is a historical inventory, not a current reachability analysis. Some capabilities have since moved into the engine, including the [spectral ocean](../water/README.md#spectral-water-prg-05-first-increment). Preserve experiments and their tests; distinguish shared implementations, gameplay integration and qualification. No game has temporal anti-aliasing; that would be new work.

## Not planned

A game editor, a scene format of our own, a plug-in or entity framework, a replacement for Three.js, a physics library before a game needs one, and modules for games that do not exist.
