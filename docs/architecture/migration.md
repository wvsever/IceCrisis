# Migration roadmap

No big rewrite. Working code moves in small steps, and every game builds, passes its tests and looks the same after each one.

## How one module moves

| Step | Who | What | Done when |
|---|---|---|---|
| 1. Move | AE owner | `git mv` into the engine, with its tests. A [forwarding file](decisions/0003-move-with-forwarding-files.md) at the old path | All games that use it pass their tests and start |
| 2. Switch | GM owner | The game imports from the engine. The forwarding file goes | Nothing in that game names the old path |
| 3. Merge | AE owner | The module takes over what other versions do better | Every game that uses it passes, starts and looks right |
| 4. Adopt | GM owner | A game with its own version changes to the module, one module per pull request | Its look is the same or better, and the pull request says what changed |
| 5. Remove | GM owner | The superseded version goes | See below |

Steps may share a pull request if it stays readable. If a move breaks something, repair it at once or undo it. No pictures from before are taken ([decision 0007](decisions/0007-nothing-is-approved-yet.md)).

## When old code may be removed

Both of these:

- no game, test, tool, factory or workflow uses it;
- every game that used it passes its tests and starts with the new one.

Deleting code from the tree is enough. Git keeps it. Code that is **built but not in play**, such as Arctic Leap's strands and FFT ocean, is not superseded and stays.

## Migration adapters and remaining exceptions

| Adapter | Why | Goes when |
|---|---|---|
| Forwarding files in `games/ice-race/` | Historical migration mechanism | Removed; see [GM-02](../programme/statements/GM-02.md) |
| Film curve of Ice Race as a finish | Its materials develop their own colour ([0005](decisions/0005-materials-give-light.md)) | Its last pass takes linear light, if that ever looks as good |
| Bear stage resolver behind the common contract | Frozen records | Stays as long as those records matter |

## Original migration waves

These waves record the original extraction order, not active scheduling gates. All five games now consume shared modules; see [INT-01](../programme/reports/INT-01.md). Waves show the rough order. A workstream starts as early as it can work on files of its own, also on the open branch of the one before it, and does not wait for a wave to finish. Prerequisites are in the [programme](../programme/README.md).

| Wave | Workstreams | At the end |
|---|---|---|
| 0 | REFAC-00 | This specification is on `main` |
| 1 | CI-01, AE-10, AE-01, AF-R01, AF-R03 (index), AF-R05 | The engine has its first code, used by three games. Checks cover the new folders. |
| 2 | AE-02, AE-05A, AE-08, AE-09 | One way to start graphics, one last pass, one server and client |
| 3 | GM-04, GM-02, AE-03, AE-04A, AE-04B, AE-05B, AE-06 | The games on foot and Ice Race import only from the engine. `games/common/` is gone |
| 4 | GM-03, GM-01, AF-R04, rest of AF-R03 | Last Ice and Arctic Leap use the shared modules that suit them |
| 5 | INT-01 (final), then the speed issues | One measurement, one verdict on the architecture |

Historically, the games on foot depended on Ice Race and moved together. Last Ice and Arctic Leap adopted shared modules selectively to preserve their look. Cross-game source imports have since been removed.

## Speed

The owner's order from [#950](https://github.com/wvsever/IceCrisis/issues/950): refactor first, then measure once, then make things faster without lowering the quality. Apply this per game to claims of runtime GPU speed improvements: use comparable measurements and do not lower photographic quality. The separate PERF-01–06 programme can improve and measure DEV execution scheduling, builds, browser capture and evidence retrieval without waiting for physical-GPU qualification; see [PERF-06](../programme/reports/PERF-06.md).

## Going back

Each step is one merge that can be reverted. A move with its forwarding file reverts cleanly as long as step 3 has not happened. Use the root development merge rule and affected local checks; no mandatory one-day soak or additional approval is required.
