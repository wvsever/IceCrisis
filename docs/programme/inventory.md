# What exists

`main` at [`72fa4e0f`](https://github.com/wvsever/IceCrisis/tree/72fa4e0f7b3b9b0f67a2b40d84239fbb7f4657f4), 31 December 2026. Made by reading code, tracing imports and running the unit tests and type checks of all five games, which pass. No browser, graphics card or Blender run was part of it. Speeds come from the issues named. "In play" means that the game's start page reaches the code by imports.

## Games

| Game | Lines | Players | In play | Planned only |
|---|---|---|---|---|
| Arctic Leap | 25,500 | 1 | Jumping, swimming, catching, seeded courses, sound, four kinds of light | Leaderboard, more modes, hosting, release |
| Ice Race | 14,400 | 1 to 8 | Two courses, computer bears, rooms, prediction. Three more courses are hidden on trial, one with snow scooters | |
| Last Ice | 9,400 | 1 | Two complete levels with saves | Speed work |
| Last Bear Standing | 600 + common | 2 to 8 | Shrinking ice, computer bears, spectators | Test with people, photographic packages |
| Arctic Rescue | 850 + common | 2 to 4 | One mission | More missions, a real cub |
| `games/common/` | 2,700 | | Floes, walkers, rooms, client, drawing for the last two | |

All draw with `WebGPURenderer` and TSL on Three.js 0.188.0, WebGPU first. Only Arctic Leap still has a second set of GLSL materials, for WebGL 2. No game has been accepted by an independent reviewer.

## Imports that cross a boundary

| From | To | What |
|---|---|---|
| `games/common/` | Ice Race | Nine files of `src/view/`. `server/socket.ts` and the shared part of `src/net/protocol.ts` are in the engine since AE-08 |
| Last Bear Standing | Ice Race | Seven files of `src/view/`; its browser test two more |
| Arctic Rescue | Ice Race | Twelve files of `src/view/` |
| `games/common/` | Arctic Leap | `game/src/rendering/fur-base.ts` |
| Ice Race, Last Ice, `games/common/` | Arctic Leap | Model files in `game/public/models/`, by path in three Vite files |
| Arctic Leap | 3D Factory | `3d-factory/polar_bear_stages.cjs`, in build tools |
| 3D Factory | Arctic Leap | The mesh simplifier in the game's `node_modules` |
| Arctic Factory | Ice Race, 3D Factory | The local preview; the Blender download |
| Remote Factory | Arctic Leap, 3D Factory | `static-bear.mjs`, the stage resolver |
| 2D artwork tools | 3D Factory | `structural_ci_scope.py` |

Through these imports 30 Ice Race files reach the pages of the two games on foot, among them five with rules of its courses. With types and servers it is 37.

## Done more than once

| Subject | Versions | Goes to |
|---|---|---|
| Opening of graphics | Ice Race; Last Ice, a near copy; Arctic Leap; factory viewer | AE-02 |
| Last pass and film | Ice Race with the games on foot; Last Ice; Arctic Leap; factory viewer. Three ways to turn light into colour | AE-05A |
| Noise | Five. Last Ice has a near copy of Ice Race's | AE-03 |
| Water | Two simulations on the graphics card, five kinds of reflection, five surfaces with the factory viewer | AE-04A |
| Prints in snow | Three | AE-04B |
| Particles on the graphics card | Two | AE-04A, AE-04B |
| Sky, aurora, shadows | Five skies, two auroras, four approaches to shadow | AE-05B |
| Bear: coat and movement | Four of each | AE-06 |
| Server, rooms, connection, prediction | Ice Race; `arctic-engine/`, from `games/common/` | AE-08 |
| Seeded chance, fixed step, angles | Small pieces in every game | AE-08 |
| Sound primitives, model loading, model plugin for Vite | Three of each | AE-09 |
| Capture tools | Six | AE-10 |
| Test against old rendering | Three | AE-01 |
| Asset inventories, hash rules, stages | Four inventories, three hash rules, two implementations of stages | AF-R03, AF-R04 |

**Alike, but to stay apart:** the floes of Arctic Leap and of the games on foot, movement and gravity of each game, fish rules, cameras, HUD content, sound design, and the noise and mesh code of the two factories.

## Built but not in play

In Arctic Leap: strand fur and its simulation, the FFT ocean, ambient occlusion (GTAO), temporal reprojection, spindrift, culling on the graphics card, and helpers around them. 49 files and about 3,900 lines by a trace of imports. Documents that call this "on main" are right; players do not see it. No game has temporal anti-aliasing.

## Factories

| Part | Works | Does not exist or was never used |
|---|---|---|
| 3D Factory | Producer for 19 IDs, checks, rig interface 1.0.0, Frost as DEV revision `e2b7ec16…` | Release authority, about 10,000 lines, was never switched on. TST and PRD are empty |
| Arctic Factory | Terrain, glacier, sea ice, shore, surfaces, houses, ships, platforms, props; two landscapes; viewer; contracts with an empty registry | Mountains, fjords, caves and other catalogue entries as assets of their own; an independent review; cost on a real graphics card |
| Remote Factory | Gateway with checks, ledger and evidence; adapters for Frost and for a landscape view | One operation for all games waits for AE-10 |

In games today: eight approved models, five approved pictures of a fjord in Arctic Leap, and Arctic Factory landscapes in development builds of the games on foot.

## 2D artwork

Of the 22 sheets of Ice Crisis 2.3, 12 lie in `assets/` and pass the structural check. Acceptance is recorded for four of them. All 22 exist as candidates. No 3D game uses them. The programme leaves this part alone.
