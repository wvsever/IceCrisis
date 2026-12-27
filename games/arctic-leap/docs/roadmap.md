# Roadmap and acceptance criteria

The game is built in this repository under `games/arctic-leap/game/`. Keystone has no engine; it hosts the finished build from M4.

## M0 — Foundation
Confirm the stack in [architecture](architecture.md) and check dependency licenses. Set up the standalone page, development server, production build, test runner and a separate read-only CI workflow limited to the game folder.
Acceptance: one command starts the page locally, one runs the tests, one produces a static build; the page makes no external requests.

## M1 — Greybox gameplay
Implement a fixed-seed 3D playground using explicitly temporary primitive geometry: ten drifting floes, one bear proxy, one fish type, input/camera, charge/aim/release, landing, catching, swimming/climbing, score and restart.
Acceptance: repeated jumps land according to predicted platform movement within documented tolerance; reachable route generation; catch scores only once; missed jumps allow recovery; pause/focus/exit work; deterministic simulation tests pass; the owner has played it and judged whether jumping and catching are fun. No artistic claim.

Status: M0 and M1 are implemented in [`game/`](../game/README.md). The owner still has to play M1 and judge whether jumping and catching are fun.

## M2 — Realistic vertical slice
Load the factory's draft bear, fish, floes and ocean through the asset loader in local builds, and feed what looks wrong in play back into the producer. Independent review and publication of the assets proceed separately under #70 and block release, not this integration work. With the actual exported models, confirm scale and collision alignment, continuous gait/jump/swim and no distracting clipping. Capture exact-build gameplay footage and performance measurements on representative hardware. Define quantitative frame-time and memory budgets based on measured results.

## M3 — Gameplay polish
Difficulty progression, readable fish cues, procedural courses, safe spawn logic, tuned jump/catch windows, sound and quality presets. Add tests for boundary conditions, impossible jumps, double catches and resource cleanup.

## M4 — Hosting in Keystone
Serve the static build from Keystone through the host adapter: internal-only asset delivery, menu entry, access control and clean start/stop, agreed leaderboard validation and privacy. Test VPN deployment, CSP, permissions and regression of existing games. No production leaderboard before its trust model is approved.

## M5 — Release
Independent gameplay, visual, performance and integration acceptance. Record exact game and artwork revisions, known limitations, rollback and supported device/browser matrix. Later optional modes: timed fish challenge, seeded daily course, dynamic weather.

Each milestone is reviewable independently; no automatic asset acceptance or changes to the existing 2D corpus.
