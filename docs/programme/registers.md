# Registers

Short tables that every workstream keeps up to date. A line is added when it matters to someone else, and removed when it is settled and the decision or pull request is linked elsewhere.

## Interface contracts

| Contract | Between | Written down in | State |
|---|---|---|---|
| Light, sky share and finish | Materials and last pass | [Decision 0005](../architecture/decisions/0005-materials-give-light.md) | Typed in [`contracts/`](../../arctic-engine/contracts/README.md); no module uses it yet |
| Frame inputs: sun, wind, time, height of the water | Game and engine | [Engine architecture](../../arctic-engine/docs/architecture.md#contracts-that-everyone-needs-first) | Typed in [`contracts/`](../../arctic-engine/contracts/README.md); no module uses it yet |
| Waves in the rules and in the picture | Rules and water | The same | Typed in [`contracts/`](../../arctic-engine/contracts/README.md); no module uses it yet |
| `Mode`, `Match`, `Model` | Game, server, prediction | [`arctic-engine/server`](../../arctic-engine/server/README.md), [`net`](../../arctic-engine/net/README.md) | Proven by two games; AE-08 extends it for Ice Race |
| Rig 1.0.0: 37 joints, 10 clips | 3D Factory and AE-06 | [PB-06](../../games/arctic-leap/docs/pb-06-rig-interface.md) | In use |
| `.levels` files | 3D Factory and loader | [Catalogue](../../tools/assets/README.md#formats-of-the-levels-of-detail) | In use. AE-09 reads it |
| Descriptor, revision, package | Arctic Factory and games | [`INTERFACES.md`](../../arctic-factory/contracts/INTERFACES.md) | Frozen, version 1 |
| Stage records of the bear | 3D Factory and Arctic Leap | [Lifecycle of the bear](../../games/arctic-leap/docs/polar-bear-lifecycle.md) | In use |
| Requests and receipts | Agents and Remote Factory | [Protocol](../../remote-factory/docs/execution-protocol.md) | Never used for real |

## Compatibility

Which game uses which shared module. `own` is its own code, `from X` is taken from another game's folder today, `engine` is the goal.

| Module | Arctic Leap | Ice Race | Last Ice | Last Bear Standing | Arctic Rescue |
|---|---|---|---|---|---|
| Three.js | 0.188.0 | 0.188.0 | 0.188.0 | 0.188.0 | 0.188.0 |
| `gpu` | own | engine | own, near copy | engine | engine |
| `picture` | own | engine | own | engine | engine |
| `tsl` | own | engine | own, near copy of noise | engine | engine |
| `water` | own | own, waves from engine | own | common, waves from engine | common, waves from engine |
| `ice`, `land` | own | engine and own | own | common and engine | common and engine |
| `sky`, `light` | own | engine and own | own | common and engine | common and engine |
| `creatures` | own | own | own | common and Arctic Leap | common and Arctic Leap |
| `net`, `server` | none | own, with socket and names from engine | none | engine | engine |
| `core`, `sim` | own | own | own | engine | engine |
| `audio`, `input` | own | own | own | common | common |
| WebGL 2 fallback | old renderer, GLSL | same renderer | same renderer | same renderer | same renderer |
| After loss of the device | rebuilds in the session | reloads | reloads from the save | reloads | reloads |

## Technical debt

| No. | Debt | Risk | Owner |
|---|---|---|---|
| D1 | The games on foot still draw some scenery of Ice Race's courses (`kit`, `houses`, `harbour-gear`, `weathered`). The shared drawing files no longer import a course | A change in a race course can break two other games | GM-04 |
| D2 | Globals `PICTURE`, `FILM`, `NOW`, `NOISE`, now in the engine, and [12 imports against its layers](../../arctic-engine/tests/known.ts) | Black screen without an error; result depends on load order | AE-02, AE-03, AE-04B, AE-05A, AE-05B |
| D3 | Use of undocumented parts of Three.js in at least eight files | An update breaks them without a warning | AE-02 |
| D4 | `games/common/view/client.ts` does everything | Nobody can change one part safely | AE-09 |
| D5 | Ice Race's server: no version or origin check, no limits for each address, and an error in one race can end the server | Fine for tests among friends, not beyond | AE-08 |
| D6 | Arctic Leap has two sets of materials | Double work, and a WebGL 2 picture that differs | GM-01 |
| D7 | The code of the 3D Factory has moved out of Arctic Leap, but it still reads revisions, candidates and the approval list there | New characters of other games have no place yet | AF-R04 |
| D8 | 2D artwork checks import a file of the 3D Factory | A mistake in that file turns every pull request red | CI-01 |
| D9 | 24 nearly equal review workflows. Ten more, which needed expiring artifacts, are [removed](../../3d-factory/docs/extraction-plan.md#originals-to-keep) | Every move has to edit them | CI-01 |
| D10 | Code in Arctic Leap that is built but not in play | It ages without anybody noticing. Keep the tests, decide at the end of the programme | GM-01 |
| D11 | Factory objects are large: about 177 MB in the Ice Race trial build ([#949](https://github.com/wvsever/IceCrisis/issues/949)) | Loading; not a problem during development | Arctic Factory |
| D12 | Stages exist for one bear and in an empty registry | The lifecycle is policy more than practice | AF-R04 |

## Regressions

Nothing has moved, so nothing here is caused by the refactoring. These known faults from before must not be mistaken for new ones.

| Game | Known before the refactoring | Issue |
|---|---|---|
| Arctic Leap | Dense spray, grey sky, pale landing marker, two slow runs. To be checked again after later fixes | [#813](https://github.com/wvsever/IceCrisis/issues/813) to [#816](https://github.com/wvsever/IceCrisis/issues/816) |
| Arctic Leap | Jagged bright edges against dark water; about 56 frames per second | [#948](https://github.com/wvsever/IceCrisis/issues/948) |
| Ice Race | Around 300 long frames in 40 seconds on both player courses | [#942](https://github.com/wvsever/IceCrisis/issues/942) |
| Last Ice | Level 2 at about 26 frames per second at 1280×720 | [#947](https://github.com/wvsever/IceCrisis/issues/947) |
| Last Bear Standing | 43 to 53 frames per second | [#945](https://github.com/wvsever/IceCrisis/issues/945) |
| Arctic Rescue | Lowers its own resolution; speed not known | [#946](https://github.com/wvsever/IceCrisis/issues/946) |
| Games on foot | Light rays follow the sun of Ice Race | [#941](https://github.com/wvsever/IceCrisis/issues/941) |
| Last Bear Standing | Browser check "the same bear after the graphics were lost" failed once on a slow runner and passed on the next run | [#956](https://github.com/wvsever/IceCrisis/pull/956#issuecomment-8263655410), CI-01 |
| Last Ice | Browser check "WebGPU and fallback in software (start)" ran out of time once and passed on a re-run | [#956](https://github.com/wvsever/IceCrisis/pull/956#issuecomment-8264051641), CI-01 |

All speeds were measured on one laptop with Intel Arc integrated graphics.

New regressions get a row with: first bad commit, game, view or test, owner, state.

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
