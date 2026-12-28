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
Load the factory's draft bear, fish, floes and ocean through the asset loader in local builds, and feed what looks wrong in play back into the producer. Independent review and publication of the assets proceed separately under #70 and block release, not this integration work. Five models ship already, as an [exception by the owner](owner-approved-models.md). With the actual exported models, confirm scale and collision alignment, continuous gait/jump/swim and no distracting clipping. Capture exact-build gameplay footage and performance measurements on representative hardware. Collect reproducible physical-laptop baselines before proposing any numerical runtime performance targets; review them using the evidence-led GPU architecture.

## M3 — Gameplay polish
Difficulty progression, readable fish cues, procedural courses, safe spawn logic, tuned jump/catch windows, sound and quality presets. Add tests for boundary conditions, impossible jumps, double catches and resource cleanup.

## Client GPU work within M2–M3
Retain hardware-accelerated WebGL 2; verify adapter capability reporting, actual GPU timing where available, context recovery and resource cleanup. Retain Three.js; develop the advanced WebGPU tier in independently scoped increments while preserving the complete WebGL 2 compatibility tier. See [two-tier rendering strategy](architecture.md#two-tier-rendering-strategy-owner-decision-28-december-2026). Compare identical gameplay on physical integrated/discrete GPU laptops and software CI where appropriate. Preserve deterministic gameplay and visual readability across backends and profiles. Do not establish numerical performance targets before collecting and reviewing actual hardware measurements. Keep all mandatory CI and Factory workflows compatible with GitHub Free CPU runners; no GPU infrastructure or Keystone rendering service.

### Advanced graphics delivery (within M2–M3)

1. Establish the shared presentation boundary, capability/fallback behavior, deterministic replay and reproducible physical-GPU baselines. Inventory existing Three.js shader-chunk and GLSL dependencies.
2. Build a representative WebGPU vertical slice using the same game state, approved or permitted local draft assets, camera, ocean and moving ice; verify animation, contact, landing cues and browser cleanup against WebGL 2.
3. Extend character fur/wetness and natural motion, ice/snow detail, ocean reflections/refraction/foam, lighting and atmosphere, scalable particles and GPU-driven optimization in focused VP workstreams. Prefer visual gains at actual gameplay camera distances over infrastructure.
4. Qualify backend/profile selection and fallback through equivalent replay, visual, security, resource and physical-hardware evidence. Enable WebGPU by default on qualified devices only after review; keep the WebGL 2 tier playable and maintained.

These are planned engineering increments, not release claims or additional asset authorization. Keep all existing M4/M5 gates; no migration to Babylon.js is planned.

## M4 — Hosting in Keystone
Serve the static build from Keystone through the host adapter: internal-only asset delivery, menu entry, access control and clean start/stop, agreed leaderboard validation and privacy. Test VPN deployment, CSP, permissions and regression of existing games. No production leaderboard before its trust model is approved.

## M5 — Release
Independent gameplay, visual, performance and integration acceptance. Record exact game and artwork revisions, known limitations, rollback and supported device/browser matrix. Later optional modes: timed fish challenge, seeded daily course, dynamic weather.

Each milestone is reviewable independently; no automatic asset acceptance or changes to the existing 2D corpus.

## Scenery delivery within M2–M3
- M2a — daylight visual foundation: sky, lighting, ocean and quality controls; reconcile the actual implementation in PR #134 before adding work. No artistic acceptance of placeholder assets.
- M2b — natural ice and horizon: use existing canonical floe/iceberg revisions where available; add snow/ice material detail, distant layered glacial scenery, credible waterlines, and contact foam. Validate collision alignment and landing readability.
- M2c — integrated realism: exact-revision bear/fish/ice scenes, gameplay-camera composition, splash/footprints/breath where supported, stable framing and representative desktop performance evidence.
- M3 — deterministic scenery composition, approved asset variety and optional weather/lighting profiles. Extend inventory through reviewed manifest/schema changes only; do not make proposed variants mandatory in the baseline. Add decoration and environmental wildlife without changing simulation unless explicitly approved.

Acceptance for each increment: reproducible seed and profile, exact game and asset revisions, comparable before/after screenshots or footage, reachability and collision regression results, measured frame-time distributions and resource budgets, documented unsupported capabilities and independent review. See [scenery](scenery.md). M4 hosting and M5 release gates remain unchanged.

## M2/M3 — character-led visual and gameplay polish
Use the [visual and gameplay polish specification](visual-polish.md) for ten independently scoped workstreams and their acceptance evidence. First reconcile M2 PRs #197–201 (open at the 27 December inspected baseline), then prioritize quadruped animation, gameplay camera, organic but reachable course layout, synchronized bear/fish/ice interactions and real-browser performance. M3 adds optional route diversity, environmental progression and richer feedback; gameplay-changing hazards remain separate design decisions. Preserve M4/M5 gates and the production authority stop. These are planned increments, not claims that assets or runtime features are accepted.
