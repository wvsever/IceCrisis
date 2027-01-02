# Refactoring programme

One page for the state of the refactoring: which work there is, who owns which folder, what waits for what, and how far it is. [The architecture](../architecture/README.md) says what we are building; the [statements](statements/) are complete instructions for one agent each.

**State.** REFAC-00 was merged on 31 December 2026. All seven games now use shared engine modules; the [INT-01 report](reports/INT-01.md) records software verification of the original five. [Bear Left Rally](../../games/bear-left-rally/README.md) and [Charge Rage](../../games/charge-rage/README.md) came after it, each with its own checks. The migration is not PRD acceptance. How far a workstream is stands at the top of its own page, so that two agents never change the same line. `grep -h "State\." docs/programme/statements/*.md` shows them all.

- [Pre-refactoring inventory](inventory.md): historical implementations, duplicates and imports between games
- [Registers](registers.md): contracts, compatibility, technical debt, regressions, risks, questions for the owner
- [PRG-01–16 rendering navigation](photorealistic-rendering.md): shared rendering ownership, existing implementations and evidence boundaries
- [PERF-06 performance register](reports/PERF-06.md): independent DEV execution performance, measurements and evidence limitations

- [BLR-MOB smartphone programme](../../games/bear-left-rally/docs/mobile-development.md): single-player iPhone/Android playtesting, motion and touch controls, private Cloudflare DEV deployment, mobile WebGPU and independent verification; orchestrator assigns subagents.

## Workstreams

Nothing waits for pictures from before or for an approval ([decision 0007](../architecture/decisions/0007-nothing-is-approved-yet.md)). The dependency column records original migration prerequisites, not current work blockers. Check the linked statement and latest main before deciding what remains.

| ID | What | Waits for |
|---|---|---|
| REFAC-00 | Architecture, plans and statements. Merged: [#956](https://github.com/wvsever/IceCrisis/pull/956) | - |
| [CI-01](statements/CI-01.md) | Checks that cover the new folders and stop wasting runners. Finished: [#958](https://github.com/wvsever/IceCrisis/pull/958), [#969](https://github.com/wvsever/IceCrisis/pull/969), [#972](https://github.com/wvsever/IceCrisis/pull/972) | REFAC-00 |
| [AE-01](statements/AE-01.md) | Engine boundaries, contracts, first move | - |
| [AE-02](statements/AE-02.md) | Opening WebGPU, limits, compute, loss of the device | - |
| [AE-03](statements/AE-03.md) | Shared TSL functions | - |
| [AE-04A](statements/AE-04A.md) | Water, reflections, foam, spray | AE-03 for optics only |
| [AE-04B](statements/AE-04B.md) | Ice, snow, land, falling snow | AE-03 for optics only |
| [AE-05A](statements/AE-05A.md) | One last pass | - |
| [AE-05B](statements/AE-05B.md) | Sky, weather, sun, shadows, lamps | AE-03 for scattering only |
| [AE-06](statements/AE-06.md) | Fur, movement, feet on the ice | AE-02 for compute only |
| [AE-08](statements/AE-08.md) | Networking, rooms, shared rules core (with AE-07) | - |
| [AE-09](statements/AE-09.md) | Client shell, sound, input, camera, loading | AE-01 |
| [AE-10](statements/AE-10.md) | Baselines, timers, capture, performance | REFAC-00 |
| [AF-R01](statements/AF-R01.md) | Move the 3D Factory | REFAC-00; step 4: CI-01 step 1 |
| [AF-R03](statements/AF-R03.md) | One catalogue (with the rest of AF-R02) | REFAC-00; step 3: AF-R01, AE-09 |
| [AF-R04](statements/AF-R04.md) | The lifecycle for more than one bear | - |
| [AF-R05](statements/AF-R05.md) | Remote requests that really run. Works for Frost, a landscape and the views of all five games: [#960](https://github.com/wvsever/IceCrisis/pull/960), [#962](https://github.com/wvsever/IceCrisis/pull/962), [#1041](https://github.com/wvsever/IceCrisis/pull/1041), [#1053](https://github.com/wvsever/IceCrisis/pull/1053), [#1056](https://github.com/wvsever/IceCrisis/pull/1056), [evidence](https://github.com/wvsever/IceCrisis/issues/876#issuecomment-8270205879). All steps merged | - |
| [GM-04](statements/GM-04.md) | Last Bear Standing and Arctic Rescue | AE-09 step 1 for the client only |
| [GM-02](statements/GM-02.md) | Ice Race | AE-08 step 3 |
| [GM-03](statements/GM-03.md) | Last Ice | AE-02, AE-03, AE-09 step 2 |
| [GM-01](statements/GM-01.md) | Arctic Leap | AF-R01, modules proven by two games |
| [INT-01](statements/INT-01.md) | Independent integration and acceptance of the original five games | First merged move |
| GM-05 | [Bear Left Rally](../../games/bear-left-rally/README.md), shared vehicle simulation and snowy terrain under [decision 0008](../architecture/decisions/0008-a-rally-game.md) | New game; not an original migration dependency |

States on those pages: ready, waiting, in progress with a link to the pull request, merged, done.

### What changed from the list in the assignment

| Change | Why |
|---|---|
| AE-07 goes into AE-08 | The five games have no common physics beyond a small core. It sits in the same folder as the networking |
| AF-R02 goes into REFAC-00 and AF-R03 | It was a decision about ownership, which is [written down](../architecture/factories.md). What is left concerns the catalogue |
| AE-04 is split into water and ice | Too much for one agent, and hardly any files in common. Particles had no owner and are divided between them |
| AE-05 is split into last pass and sky | The last pass touches every material and is needed early |
| CI-01 is new | Without it, moved code loses its checks |
| AE-10 holds nobody up | It makes tools. The owner wants no pictures from before the refactoring |

## Original migration dependency graph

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

The arrows record extraction dependencies at programme launch; they do not mean the downstream workstreams are still blocked. Current status belongs in each statement.

## Who owns which folder

One workstream writes in a folder at a time. Others ask by a comment on the pull request or an issue, or wait.

| Folder | During the programme | Afterwards |
|---|---|---|
| `AGENTS.md`, `docs/architecture/`, `docs/programme/` | Programme coordination. Each workstream keeps its own statement and the registers true | The same |
| `.github/workflows/`, `tools/ci/` | CI-01. A workstream changes path lines for its own part | CI-01's successor |
| `arctic-engine/gpu/`, `tsl/`, `picture/` | AE-02, AE-03, AE-05A | Engine maintenance |
| `arctic-engine/water/` · `ice/`, `land/` · `sky/`, `light/` | AE-04A · AE-04B · AE-05B | Engine maintenance |
| `arctic-engine/creatures/` · `visibility/`, `debug/` | AE-06 · AE-10 | Engine maintenance |
| `arctic-engine/core/`, `sim/`, `net/`, `server/` | AE-08 | Engine maintenance |
| `arctic-engine/audio/`, `input/`, `camera/`, `assets/` | AE-09 | Engine maintenance |
| `arctic-engine/` otherwise | AE-01 | Engine maintenance |
| `games/ice-race/` | GM-02. AE owners may move files out and leave forwarding files | Ice Race |
| `games/last-ice/` | GM-03 | Last Ice |
| `games/last-bear-standing/`, `games/arctic-rescue/`, `arctic-engine/client/` | GM-04 | Each game |
| `games/arctic-leap/game/` | GM-01 | Arctic Leap |
| `games/bear-left-rally/` | GM-05 (see [game documentation](../../games/bear-left-rally/README.md) and [decision 0008](../architecture/decisions/0008-a-rally-game.md)) | Bear Left Rally |
| `3d-factory/`, `tools/blender_archive.py` | AF-R01, then AF-R04 for stages | 3D Factory |
| `games/arctic-leap/development/`, `test/`, `production/` | Bear work (PB, FR2); records are frozen | 3D Factory |
| `arctic-factory/` | Its own workstreams (AF-ARCH and others). AF-R03 and AF-R04 in `contracts/` | Arctic Factory |
| `remote-factory/` | AF-R05 with the REF numbers | Remote Factory |
| `tools/assets/` | AF-R03 | Both factories |
| `assets/`, `candidates/`, `references/`, `validation/`, manifests, artwork tools | 2D artwork. **Outside this programme** | The same |

## Older workstreams

Their numbers stay valid for what they started. New work in this programme uses the new numbers and names the old ones it continues.

| Numbers | Where it goes on |
|---|---|
| GPU-01 to 10, WG-01 to 10, VQ-01 to 14, AR-01 to 14 | Historical implementation and evidence; shared foundations are in AE-02 to AE-10. Continue photorealistic rendering through [PRG-01–16](photorealistic-rendering.md), game-specific faults through GM-01, and independent integration through INT-01/PRG-16 |
| PB-01 to 12, FR2-01 to 12 | Go on in the 3D Factory's development lane. AE-06 owns fur in the engine, they own the model |
| VPT-01A to L | AE-10 for tools, AF-R05 for remote captures |
| REF-01 to 08 | AF-R05 |
| V0 to V11 of the games on foot, LBS, ARC | V0 and VA are built. V2 to V8 are done in the AE workstreams; V9, the cub, in the 3D Factory; V1 and V10 in AE-10 |
| AF-ARCH to AF-PERF, G0 to G5 | Go on in the Arctic Factory |
| Release authority of the 3D Factory (#60 to #70) | Code removed, never activated. Starts afresh when a release is planned; Git history keeps the old code |

## Execution performance work

PERF-01–06 complement the existing AE-10 and AF-R05 work. PERF-01 owns scheduling, PERF-02 build preparation and exact-input reuse, PERF-03 browser/capture orchestration, PERF-04 GPU initialization and rendering resources, PERF-05 evidence packaging and retrieval, and PERF-06 independent benchmarking. Reuse existing shared tooling and coordinate overlapping files. The [performance register](reports/PERF-06.md) records measured outcomes and gaps; a fast workflow alone is not a successful REF receipt or proof of physical-GPU performance.

## Pull requests

GitHub keeps the list: [open](https://github.com/wvsever/IceCrisis/pulls), [merged since the start](https://github.com/wvsever/IceCrisis/pulls?q=is%3Apr+is%3Amerged+merged%3A%3E%3D2026-12-31). There is no table here, because every agent would change the same lines. Name the workstream and step in the title, and link the pull request in the state of your own statement.

## How it is coordinated

- **Starting:** the coordinator gives one statement to one agent and the agent writes "in progress" with a link in that statement when a pull request exists, not before.
- **How many at once:** as many as have files of their own. Pull requests run short checks only ([which ones](../architecture/ci-and-regression.md)). 20 jobs can run at a time.
- **Merging:** agents merge their own pull requests, as the root [AGENTS.md](../../AGENTS.md) says. Nothing waits for an approval ([decision 0007](../architecture/decisions/0007-nothing-is-approved-yet.md)).
- **Conflicts about an interface:** the owner of the module decides, writes it in the module's README, and tells its users. A change that breaks a second module needs a [decision](../architecture/decisions/README.md).
- **After each wave:** INT-01 looks at all games, this page is brought up to date, and the next wave starts.

### Budget

No paid service, runner, or key for an AI service is needed anywhere in the programme. The limits are the waiting time for runners and the tokens of agents:

- Read the statement and the files it names. The rest of the repository has more than 250,000 words of documentation, much of it about past moments.
- Do not render or capture what exists for the same commit.
- Start expensive work, such as Blender renders and full browser suites, once at the end and not after each small change.
- No workstream exists only to manage another one.
