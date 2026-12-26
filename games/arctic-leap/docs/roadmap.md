# Roadmap and acceptance criteria

## M0 — Design and integration discovery
Approve game identity and scope, inspect private engine integration points, representative hardware, browser policy, asset delivery constraints and licenses. No production changes.

## M1 — Greybox gameplay
Implement a fixed-seed 3D playground in the engine repo using explicitly temporary primitive geometry: ten drifting floes, one bear proxy, one fish type, input/camera, charge/aim/release, landing, catching, swimming/climbing, score and restart.
Acceptance: repeated jumps land according to predicted platform movement within documented tolerance; reachable route generation; catch scores only once; missed jumps allow recovery; pause/focus/exit work; deterministic simulation tests pass. No artistic claim.

## M2 — Realistic vertical slice
Produce independently reviewed rigged bear, fish, floes and ocean visuals. Integrate actual exported models; confirm scale and collision alignment, continuous gait/jump/swim and no distracting clipping. Capture exact-build gameplay footage and performance measurements on representative hardware. Define quantitative frame-time and memory budgets based on measured results.

## M3 — Gameplay polish
Difficulty progression, readable fish cues, procedural courses, safe spawn logic, tuned jump/catch windows, sound and quality presets. Add tests for boundary conditions, impossible jumps, double catches and resource cleanup.

## M4 — Keystone integration
Internal-only asset delivery, game menu entry, auth/lifecycle integration, agreed leaderboard validation and privacy. Test VPN deployment, CSP, WASM compatibility, permissions and regression of existing games. No production leaderboard before its trust model is approved.

## M5 — Release
Independent gameplay, visual, performance and integration acceptance. Record exact engine and artwork revisions, known limitations, rollback and supported device/browser matrix. Later optional modes: timed fish challenge, seeded daily course, dynamic weather.

Each milestone is reviewable independently; no automatic asset acceptance or changes to the existing 2D corpus.
