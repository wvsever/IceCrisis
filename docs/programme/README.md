# Refactoring programme

One page for the state of the refactoring: which work there is, who owns which folder, what waits for what, and how far it is. [The architecture](../architecture/README.md) says what we are building; the [statements](statements/) are complete instructions for one agent each.

**State.** REFAC-00, this specification, was merged on 31 December 2026 and the work has begun. The table shows how far each workstream is.

- [What exists today](inventory.md): implementations, duplicates, imports between games
- [Registers](registers.md): contracts, compatibility, technical debt, regressions, risks, questions for the owner

## Workstreams

Nothing waits for pictures from before or for an approval ([decision 0007](../architecture/decisions/0007-nothing-is-approved-yet.md)). "Waits for" names the files that somebody else moves first. If they are on an open branch, build on that branch.

| ID | What | Waits for | State |
|---|---|---|---|
| REFAC-00 | Architecture, plans and statements | - | Merged: [#956](https://github.com/wvsever/IceCrisis/pull/956) |
| [CI-01](statements/CI-01.md) | Checks that cover the new folders and stop wasting runners | REFAC-00 | In progress: steps 1 and 2 and the trial of step 3 merged, steps 4 and 5 and light checks on pull requests in [#972](https://github.com/wvsever/IceCrisis/pull/972) |
| [AE-01](statements/AE-01.md) | Engine boundaries, contracts, first move | - | Merged: package, contracts and import check in [#965](https://github.com/wvsever/IceCrisis/pull/965), first drawing files in [#973](https://github.com/wvsever/IceCrisis/pull/973) |
| [AE-02](statements/AE-02.md) | Opening WebGPU, limits, compute, loss of the device | - | In progress |
| [AE-03](statements/AE-03.md) | Shared TSL functions | - | Merged: optics, noise, film, haze, finishes and shared values, used by the games ([#978](https://github.com/wvsever/IceCrisis/pull/978), [#985](https://github.com/wvsever/IceCrisis/pull/985), [#988](https://github.com/wvsever/IceCrisis/pull/988), [#991](https://github.com/wvsever/IceCrisis/pull/991), [#1001](https://github.com/wvsever/IceCrisis/pull/1001), [#1004](https://github.com/wvsever/IceCrisis/pull/1004)) |
| [AE-04A](statements/AE-04A.md) | Water, reflections, foam, spray | AE-03 for optics only | Under way: surface, mirrors, live water and the sea of the games on foot are in the engine. Foam and spray of Ice Race are next |
| [AE-04B](statements/AE-04B.md) | Ice, snow, land, falling snow | AE-03 for optics only | Ready |
| [AE-05A](statements/AE-05A.md) | One last pass | - | In progress: a last pass for each renderer merged in [#982](https://github.com/wvsever/IceCrisis/pull/982); [trial with Last Ice](../../arctic-engine/picture/README.md#trial-with-last-ice) done. Open: timing on a real graphics card, then the speed ideas of #941 |
| [AE-05B](statements/AE-05B.md) | Sky, weather, sun, shadows, lamps | AE-03 for scattering only | Ready |
| [AE-06](statements/AE-06.md) | Fur, movement, feet on the ice | AE-02 for compute only | In progress: movement and coat of Arctic Leap ([#981](https://github.com/wvsever/IceCrisis/pull/981)), one driver ([#997](https://github.com/wvsever/IceCrisis/pull/997)) and the bear of the games on foot are in the engine. Next: one coat, also for Ice Race |
| [AE-08](statements/AE-08.md) | Networking, rooms, shared rules core (with AE-07) | AE-01: the package | In progress: steps 1 and 2, the move, in [#970](https://github.com/wvsever/IceCrisis/pull/970) |
| [AE-09](statements/AE-09.md) | Client shell, sound, input, camera, loading | AE-01 | In progress: step 1, the client of the games on foot in parts; next: one loader and one Vite plugin for models |
| [AE-10](statements/AE-10.md) | Baselines, timers, capture, performance | REFAC-00 | In progress: step 1, the [baseline](baselines/README.md), closed by the owner; step 2 merged; steps 3 to 6 open |
| [AF-R01](statements/AF-R01.md) | Move the 3D Factory | REFAC-00; step 4: CI-01 step 1 | Steps 0 to 4b merged, the code is in `3d-factory/`. Left: step 7 of the [plan](../../3d-factory/docs/extraction-plan.md#steps), after AF-R03 and AF-R04 |
| [AF-R03](statements/AF-R03.md) | One catalogue (with the rest of AF-R02) | REFAC-00; step 3: AF-R01, AE-09 | Steps 1 and 2 merged, [the index](../../tools/assets/README.md); step 3 waits for AE-09 |
| [AF-R04](statements/AF-R04.md) | The lifecycle for more than one bear | - | In progress |
| [AF-R05](statements/AF-R05.md) | Remote requests that really run | - | In progress: gateway switched on, with a second route, in [#962](https://github.com/wvsever/IceCrisis/pull/962); the first real request is open |
| [GM-04](statements/GM-04.md) | Last Bear Standing and Arctic Rescue | AE-09 step 1 for the client only | In progress: scenery and imports merged in [#983](https://github.com/wvsever/IceCrisis/pull/983); the rest of `games/common/` follows its movers |
| [GM-02](statements/GM-02.md) | Ice Race | AE-08 step 3 | Waiting |
| [GM-03](statements/GM-03.md) | Last Ice | AE-02, AE-03, AE-09 step 2 | Waiting |
| [GM-01](statements/GM-01.md) | Arctic Leap | AF-R01, modules proven by two games | In progress: the live water of the engine in [#1003](https://github.com/wvsever/IceCrisis/pull/1003) |
| [INT-01](statements/INT-01.md) | Independent integration and acceptance | First merged move | Waiting |

States: ready, waiting, in progress with a link to the pull request, merged, done. "Done" needs the evidence named in the statement. Merged is not done.

### What changed from the list in the assignment

| Change | Why |
|---|---|
| AE-07 goes into AE-08 | The five games have no common physics beyond a small core. It sits in the same folder as the networking |
| AF-R02 goes into REFAC-00 and AF-R03 | It was a decision about ownership, which is [written down](../architecture/factories.md). What is left concerns the catalogue |
| AE-04 is split into water and ice | Too much for one agent, and hardly any files in common. Particles had no owner and are divided between them |
| AE-05 is split into last pass and sky | The last pass touches every material and is needed early |
| CI-01 is new | Without it, moved code loses its checks |
| AE-10 holds nobody up | It makes tools. The owner wants no pictures from before the refactoring |

## What waits for what

```mermaid
graph LR
  R[REFAC-00] --> CI[CI-01]
  R --> AE10[AE-10 tools]
  R --> AFR1[AF-R01]
  R --> AFR3[AF-R03 index]
  R --> AFR5[AF-R05]
  CI --> AE1[AE-01]
  CI --> AFR1
  AE1 --> AE2[AE-02]
  AE1 --> AE3[AE-03]
  AE1 --> AE5A[AE-05A]
  AE1 --> AE8[AE-08]
  AE1 --> AE9[AE-09]
  AE3 --> AE4A[AE-04A]
  AE3 --> AE4B[AE-04B]
  AE3 --> AE5B[AE-05B]
  AE2 --> AE6[AE-06]
  AE8 --> GM4[GM-04]
  AE9 --> GM4
  AE8 --> GM2[GM-02]
  AE2 --> GM3[GM-03]
  AE3 --> GM3
  AE9 --> GM3
  AFR1 --> GM1[GM-01]
  AFR1 --> AFR4[AF-R04]
  AFR3 --> AFR4
  GM4 --> INT[INT-01 final]
  GM2 --> INT
  GM3 --> INT
  GM1 --> INT
```

The arrows show what is needed to finish. Most statements say what can begin earlier.

## Who owns which folder

One workstream writes in a folder at a time. Others ask by a comment on the pull request or an issue, or wait.

| Folder | During the programme | Afterwards |
|---|---|---|
| `AGENTS.md`, `docs/architecture/`, `docs/programme/` | Programme coordination. Each workstream updates its own row and registers | The same |
| `.github/workflows/`, `tools/ci/` | CI-01. A workstream changes path lines for its own part | CI-01's successor |
| `arctic-engine/gpu/`, `tsl/`, `picture/` | AE-02, AE-03, AE-05A | Engine maintenance |
| `arctic-engine/water/` · `ice/`, `land/` · `sky/`, `light/` | AE-04A · AE-04B · AE-05B | Engine maintenance |
| `arctic-engine/creatures/` · `visibility/`, `debug/` | AE-06 · AE-10 | Engine maintenance |
| `arctic-engine/core/`, `sim/`, `net/`, `server/` | AE-08 | Engine maintenance |
| `arctic-engine/audio/`, `input/`, `camera/`, `assets/` | AE-09 | Engine maintenance |
| `arctic-engine/` otherwise | AE-01 | Engine maintenance |
| `games/ice-race/` | GM-02. AE owners may move files out and leave forwarding files | Ice Race |
| `games/last-ice/` | GM-03 | Last Ice |
| `games/last-bear-standing/`, `games/arctic-rescue/`, `games/common/` | GM-04. AE-08 and AE-09 for the files they move | Each game |
| `games/arctic-leap/game/` | GM-01 | Arctic Leap |
| `games/arctic-leap/factory/`, `3d-factory/`, `tools/blender_archive.py` | AF-R01, then AF-R04 for stages | 3D Factory |
| `games/arctic-leap/development/`, `test/`, `production/` | Bear work (PB, FR2); records are frozen | 3D Factory |
| `arctic-factory/` | Its own workstreams (AF-ARCH and others). AF-R03 and AF-R04 in `contracts/` | Arctic Factory |
| `remote-factory/` | AF-R05 with the REF numbers | Remote Factory |
| `tools/assets/` | AF-R03 | Both factories |
| `assets/`, `candidates/`, `references/`, `validation/`, manifests, artwork tools | 2D artwork. **Outside this programme** | The same |

## Older workstreams

Their numbers stay valid for what they started. New work in this programme uses the new numbers and names the old ones it continues.

| Numbers | Where it goes on |
|---|---|
| GPU-01 to 10, WG-01 to 10, VQ-01 to 14, AR-01 to 14 | Merged. General parts go to AE-02 to AE-10; open acceptance to INT-01; faults of Arctic Leap to GM-01 |
| PB-01 to 12, FR2-01 to 12 | Go on in the 3D Factory's development lane. AE-06 owns fur in the engine, they own the model |
| VPT-01A to L | AE-10 for tools, AF-R05 for remote captures |
| REF-01 to 08 | AF-R05 |
| V0 to V11 of the games on foot, LBS, ARC | V0 and VA are built. V2 to V8 are done in the AE workstreams; V9, the cub, in the 3D Factory; V1 and V10 in AE-10 |
| AF-ARCH to AF-PERF, G0 to G5 | Go on in the Arctic Factory |
| Release authority of the 3D Factory (#60 to #70) | Parked until a release is planned |

## Pull requests

GitHub keeps the list: [open](https://github.com/wvsever/IceCrisis/pulls), [merged since the start](https://github.com/wvsever/IceCrisis/pulls?q=is%3Apr+is%3Amerged+merged%3A%3E%3D2026-12-31). There is no table here, because every agent would change the same lines. Name the workstream and step in the title, and link the pull request in your own row above.

## How it is coordinated

- **Starting:** the coordinator gives one statement to one agent and writes "in progress" with a link here when a pull request exists, not before.
- **How many at once:** as many as have files of their own. At most two whose changes start Arctic Leap's browser suites. That suite and its graphics checks take about 70% of the runner time, and 20 jobs can run at a time.
- **Merging:** agents merge their own pull requests, as the root [AGENTS.md](../../AGENTS.md) says. The evidence named in the statement is in the description. Nothing waits for an approval ([decision 0007](../architecture/decisions/0007-nothing-is-approved-yet.md)).
- **Conflicts about an interface:** the owner of the module decides, writes it in the module's README, and tells its users. A change that breaks a second module needs a [decision](../architecture/decisions/README.md).
- **After each wave:** INT-01 looks at all games, this page is brought up to date, and the next wave starts.

### Budget

No paid service, runner, or key for an AI service is needed anywhere in the programme. The limits are the waiting time for runners and the tokens of agents:

- Read the statement and the files it names. The rest of the repository has more than 250,000 words of documentation, much of it about past moments.
- Do not render or capture what exists for the same commit.
- Start expensive work, such as Blender renders and full browser suites, once at the end and not after each small change.
- No workstream exists only to manage another one.
