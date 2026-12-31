# Migration roadmap

No big rewrite. Working code moves in small steps, and every game builds, passes its tests and looks the same after each one.

## How one module moves

| Step | Who | What | Done when |
|---|---|---|---|
| 1. Baseline | AE-10 | Pictures and timings of every game that uses it | They are stored with commit and settings |
| 2. Move | AE owner | `git mv` into the engine, unchanged, with its tests. A [forwarding file](decisions/0003-move-with-forwarding-files.md) at the old path | All games pass; pictures are the same |
| 3. Switch | GM owner | The game imports from the engine. The forwarding file goes | Nothing in that game names the old path |
| 4. Merge | AE owner | The module takes over what other versions do better | Matched pictures from every consumer |
| 5. Adopt | GM owner | A game with its own version changes to the module, one module per pull request | Its look is the same, or the change is shown and wanted |
| 6. Remove | GM owner | The superseded version goes | See below |

Steps 2 and 4 are never in one pull request. If a move turns out to change something, it is undone and not repaired on top.

## When old code may be removed

All of these:

- no game, test, tool, factory or workflow uses it;
- every game that used it has matched pictures, or for rules and networking equal replays, before and after;
- the new version has been on `main` for one round of the daily check of all games;
- anything the old version could do and the new one cannot is in the [registers](../programme/registers.md), with the reason.

Deleting code from the tree is enough. Git keeps it. Code that is **built but not in play**, such as Arctic Leap's strands and FFT ocean, is not superseded and stays.

## Adapters that exist for a while

| Adapter | Why | Goes when |
|---|---|---|
| Forwarding files in `games/ice-race/` and `games/common/` | Consumers switch at their own pace | GM-02 and GM-04 are done |
| Forwarding files in `games/arctic-leap/factory/` | Workflows, remote adapters and frozen review scripts | Nothing but frozen records names the path |
| `games/common/` itself | Holds what has not moved yet | It is empty (GM-04) |
| Film curve of Ice Race as a finish | Its materials develop their own colour ([0005](decisions/0005-materials-give-light.md)) | Its last pass takes linear light, if that ever looks as good |
| Bear stage resolver behind the common contract | Frozen records | Stays as long as those records matter |
| Arctic Leap's GLSL set for WebGL 2 | Players without WebGPU | Its node scene is proven on the WebGL 2 backend (GM-01) |

## Waves

Waves show what can run side by side. A workstream starts when its own prerequisites are met, not when a whole wave is finished. Prerequisites are in the [programme](../programme/README.md).

| Wave | Workstreams | At the end |
|---|---|---|
| 0 | REFAC-00 | This specification is on `main` |
| 1 | CI-01, AE-10 (baseline), AE-01, AF-R01, AF-R03 (index), AF-R05 | The engine has its first code, used by three games. Checks cover the new folders. Baselines exist |
| 2 | AE-02, AE-05A, AE-08, AE-09 | One way to start graphics, one last pass, one server and client |
| 3 | GM-04, GM-02, AE-03, AE-04A, AE-04B, AE-05B, AE-06 | The games on foot and Ice Race import only from the engine. `games/common/` is gone |
| 4 | GM-03, GM-01, AF-R04, rest of AF-R03 | Last Ice and Arctic Leap use the shared modules that suit them |
| 5 | INT-01 (final), then the speed issues | One measurement, one verdict on the architecture |

The order of the games follows from the code: the games on foot already depend on Ice Race, so those three move together. Last Ice and Arctic Leap share almost nothing yet and have the most to lose in their look, so they come last and in parts.

## Speed

The owner's order from [#950](https://github.com/wvsever/IceCrisis/issues/950): refactor first, then measure once, then make things faster without lowering the quality. This is applied per game. When a game has finished its GM workstream and has been measured, its speed issue may start; it does not wait for the other games.

## Going back

Each step is one merge that can be reverted. A move with its forwarding file reverts cleanly as long as step 3 has not happened. That is why a GM workstream waits until the module it switches to has stayed on `main` for a day without trouble.
