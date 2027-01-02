# Registers

Short tables that every workstream keeps up to date. A line is added when it matters to someone else, and removed when it is settled and the decision or pull request is linked elsewhere.

## Interface contracts

| Contract | Between | Written down in | State |
|---|---|---|---|
| Light, sky share and finish | Materials and last pass | [Decision 0005](../architecture/decisions/0005-materials-give-light.md) | Typed in [`contracts/`](../../arctic-engine/contracts/README.md), used by `tsl/finish.ts` and `tsl/haze.ts` |
| Frame inputs: sun, wind, time, height of the water | Game and engine | [Engine architecture](../../arctic-engine/docs/architecture.md#contracts-that-everyone-needs-first) | Typed in [`contracts/`](../../arctic-engine/contracts/README.md); no module uses it yet |
| Waves in the rules and in the picture | Rules and water | The same | Typed in [`contracts/`](../../arctic-engine/contracts/README.md); `npm run test:shaders` in the engine checks that the waves of `sim/sea.ts` and `long-waves.ts` are drawn less than 1 mm off |
| `Mode`, `Match`, `Model` | Game, server, prediction | [`arctic-engine/server`](../../arctic-engine/server/README.md), [`net`](../../arctic-engine/net/README.md) | In use by three games |
| Rig 1.0.0: 37 joints, 10 clips | 3D Factory and AE-06 | [PB-06](../../games/arctic-leap/docs/pb-06-rig-interface.md) | In use |
| `.levels` files | 3D Factory and loader | [Catalogue](../../tools/assets/README.md#formats-of-the-levels-of-detail) | In use. AE-09 reads it |
| Descriptor, revision, package | Arctic Factory and games | [`INTERFACES.md`](../../arctic-factory/contracts/INTERFACES.md) | Frozen, version 1 |
| Stage records of the bear | 3D Factory and Arctic Leap | [Lifecycle of the bear](../../games/arctic-leap/docs/polar-bear-lifecycle.md) | In use |
| Requests and receipts | Agents and Remote Factory | [Protocol](../../remote-factory/docs/execution-protocol.md) | Three DEV operations enabled; see the [registry](../../remote-factory/contracts/operations.json) and [execution evidence](https://github.com/wvsever/IceCrisis/issues/876). Individual execution success depends on its receipt |

## Compatibility

Which game uses which shared module. `own` is game-owned code; `engine` denotes implemented shared modules. The former `common` code lives in the engine; cross-game source imports have been removed.

| Module | Arctic Leap | Ice Race | Last Ice | Last Bear Standing | Arctic Rescue | Bear Left Rally | Charge Rage |
|---|---|---|---|---|---|---|---|
| Three.js | 0.188.0 | 0.188.0 | 0.188.0 | 0.188.0 | 0.188.0 | 0.188.0 | 0.188.0 |
| `gpu` | own: recovers in the session | engine | engine | engine | engine | engine | engine |
| `picture` | own: sharpens, and lowers its resolution when slow | engine | engine; WebGL 2 and low graphics have a simple one of their own | engine | engine | engine | engine |
| `tsl` | engine optics and value noise, own materials | engine | engine, own for pictures worked out at the start | engine | engine | engine, own materials | engine, own materials |
| `water` | engine's live water and mirror camera, own surface | engine, own material | engine's live water and mirror camera, own surface | engine | engine | engine | none |
| `ice`, `land` | own | engine and own | own | engine | engine | engine's land, own places | engine, own yard |
| `sky`, `light` | engine's sky and sun shadow; own light on things, own grey sky | engine and own | engine's northern lights; own photographed sky and lamps | engine | engine | engine | engine |
| `creatures` | engine's coat and movement | engine | engine's movement, own coat | engine | engine | none | engine |
| `net`, `server` | none | engine, own messages | none | engine | engine | none | none |
| `core`, `sim` | own | engine and own | own, angles of the engine | engine | engine | engine, own rules | engine, own rules |
| `audio`, `input` | own: one player, aiming is part of input | engine, own sounds and gamepad | engine, own sounds | engine client | engine client | engine, own sounds and phone controls | engine, own sounds |
| WebGL 2 fallback | same renderer | same renderer | same renderer | same renderer | same renderer | same renderer | same renderer |
| After loss of the device | rebuilds in the session | reloads | reloads from the save | reloads | reloads | reloads | reloads |

## Technical debt

| No. | Debt | Risk | Owner |
|---|---|---|---|
| D2 | Global `NOW` ([`light-now.ts`](../../arctic-engine/tsl/light-now.ts)) and other remaining shared state in the engine | One world is drawn at a time | AE-03, AE-04B, AE-05B |
| D3 | Use of undocumented parts of Three.js in the games. The engine has them in one file, `gpu/three-internals.ts` | An update breaks them without a warning | GM-02, GM-03 |
| D7 | The code of the 3D Factory has moved out of Arctic Leap, but it still reads revisions, candidates and the approval list there | New characters of other games have no place yet | AF-R04 |
| D8 | 2D artwork checks import a file of the 3D Factory | A mistake in that file turns every pull request red | CI-01 |
| D10 | Code in Arctic Leap that is built but not in play | It ages without anybody noticing. Keep the tests, decide at the end of the programme | GM-01 |
| D11 | Factory objects are large: about 177 MB in the Ice Race trial build ([#949](https://github.com/wvsever/IceCrisis/issues/949)) | Loading; not a problem during development | Arctic Factory |
| D12 | Lifecycle coverage remains partial: Frost DEV and TST nominations for fish and engine core are registered | The lifecycle is policy more than practice | AF-R04 |
| D13 | Ice Race sends the number that decides about falling ice to every browser | A changed browser knows where ice will fall. Hiding it changes the rules | Ice Race, when it matters |

## Regressions

The following known faults predate the refactoring and must not be mistaken for new regressions. Post-refactoring regressions are tracked separately below.

| Game | Known before the refactoring | Issue |
|---|---|---|
| Arctic Leap | Two slow runs, and the landing marker on snow during a jump, which now has the right mixture. Both to be seen on a real graphics card | [#813](https://github.com/wvsever/IceCrisis/issues/813), [#814](https://github.com/wvsever/IceCrisis/issues/814) |
| Arctic Leap | Jagged bright edges against dark water; about 56 frames per second | [#948](https://github.com/wvsever/IceCrisis/issues/948) |
| Ice Race | Around 300 long frames in 40 seconds on both player courses | [#942](https://github.com/wvsever/IceCrisis/issues/942) |
| Last Ice | Level 2 at about 26 frames per second at 1280×720 | [#947](https://github.com/wvsever/IceCrisis/issues/947) |
| Last Bear Standing | 43 to 53 frames per second | [#945](https://github.com/wvsever/IceCrisis/issues/945) |
| Arctic Rescue | Lowers its own resolution; speed not known | [#946](https://github.com/wvsever/IceCrisis/issues/946) |
| Games on foot | Light rays follow the sun of Ice Race | [#941](https://github.com/wvsever/IceCrisis/issues/941) |

The historical runtime speeds above were measured on one laptop with Intel Arc integrated graphics. Remote execution and software-rendering timings are tracked separately in [PERF-06](reports/PERF-06.md).

New regressions get a row with: first bad commit, game, view or test, owner, state.

| First bad | Where | Test | Owner | State |
|---|---|---|---|---|
| [#1035](https://github.com/wvsever/IceCrisis/pull/1035) | Arctic Leap | Capture of the bear did not recognise the shipped model | GM-01 | Repaired in [#1054](https://github.com/wvsever/IceCrisis/pull/1054) |
| 504b5ebf | Arctic Factory | Full landscape did not build with Blender's Python 3.11; the contract check lacked the history | AF-R04 | Repaired in [#1053](https://github.com/wvsever/IceCrisis/pull/1053) |
| [#1050](https://github.com/wvsever/IceCrisis/pull/1050) | Ice Race, Last Bear Standing, Arctic Rescue | Did not build | GM-01 | Repaired in [#1056](https://github.com/wvsever/IceCrisis/pull/1056) |
| 77ff28ce, a85f00cd, a7d70f56 | Arctic Leap | Browser checks still expected the old coat, no recovery on WebGL 2 and the old test file; the test player tapped too briefly for a slow computer. The game itself was right | INT-01 | Repaired with the [report](reports/INT-01.md) |
| a85f00cd | Arctic Leap, WebGL 2 only | Draws the full scene now: in software about a third fewer frames on low graphics and a start of 10 s instead of 7 s. Browser checks ran out of time | Arctic Leap | Checks got more time. Whether an older graphics card notices it has to be measured |
| 6b61eb09 | Arctic Leap | The broken ice draws about 125,000 triangles more, over the limits of the browser checks, and about 17% fewer frames in software, so two checks ran out of time | INT-01 | The ice stays; limits and times raised. On the laptop it cost pictures on medium and high. With simpler shapes far away medium is back at about 56 a second of 56.5, high draws 51 |
| PRG-03.03 | Arctic Leap, optional corner shading | Darkened nothing: the materials got it under a name that Three 0.188 does not read | INT-01 | Repaired together with the row above |

## Risks

| Risk | What we do |
|---|---|
| Two agents edit the same file | [Folder ownership](README.md#who-owns-which-folder); AE owners move, GM owners switch |
| A move changes the look and nobody sees it | A short start and a look at each affected game, a check for flat pictures, the daily run |
| The engine becomes a framework | Two users before anything moves; no central class; INT-01 reads for it |
| Pull requests pass alone and break `main` together | Daily run of all games (CI-01) |
| A shared change slows a game | Timers by pass; one measurement for each game after its migration |
| Originals disappear with CI artifacts | [Saved copies](../../3d-factory/docs/extraction-plan.md#originals-to-keep) are in the shared project files, the only copy of some of them. Nobody deletes there without asking the owner; workflows cannot read them |
| Runners are full | At most two workstreams with Arctic Leap suites at once |

## Questions for the owner

Nothing waits for these except where it says so. Until there is an answer, the last column is what happens.

| Question | Why | Until then |
|---|---|---|
| Shall `main` require one check before a merge? | Nothing stops a red merge today | It stays a habit |
| May about 600 branches of merged pull requests be deleted? | It makes real work easier to find | Nothing is deleted |

Answered on 31 December 2026:

- No pictures from before the refactoring are taken.
- Nothing is approved and nothing is released, so no work waits for an approval ([decision 0007](../architecture/decisions/0007-nothing-is-approved-yet.md)). Workflows of finished bear experiments may therefore go; Git keeps them.
- The refactoring has the highest priority. Its agents merge their own pull requests, as many as needed, when the affected checks pass. Public releases still go to the owner.
- The saved Frost evidence stays in the shared project files only, and nothing of it is published.
- The editable Blender file of the approved bear was found on the owner's computer and copied to the shared project files. Its [manifest](../../3d-factory/development/assets/polar-bear-cub/9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad/manifest.json) is in Git.
- Large files are not stored in Git. [Decision 0006](../architecture/decisions/0006-large-files-stay-out-of-git.md) has the rule and the limits.
- Workflows of single finished bear experiments are deleted; folders, evidence and history stay. PB-03, PB-11 and PB-12 keep theirs, because they also test shared code.
