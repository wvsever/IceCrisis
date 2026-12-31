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
Load the factory's draft bear, fish, floes and ocean through the asset loader in local builds, and feed what looks wrong in play back into the producer. Independent review and publication of the assets proceed separately under #70 and block release, not this integration work. Eight models ship already, as an [exception by the owner](owner-approved-models.md). With the actual exported models, confirm scale and collision alignment, continuous gait/jump/swim and no distracting clipping. Capture exact-build gameplay footage and performance measurements on representative hardware. Collect reproducible physical-laptop baselines before proposing any numerical runtime performance targets; review them using the evidence-led GPU architecture.

## M3 — Gameplay polish
Difficulty progression, readable fish cues, procedural courses, safe spawn logic, tuned jump/catch windows, sound and quality presets. Add tests for boundary conditions, impossible jumps, double catches and resource cleanup.

## Client GPU work within M2–M3
Retain Three.js and develop WebGPU first, with the current WebGL 2 path retained during qualification. Follow the [rendering strategy and delivery plan](rendering-strategy.md#delivery-and-acceptance). Compare identical gameplay on physical integrated/discrete GPU laptops and software CI where appropriate. Preserve deterministic gameplay and visual readability across backends and profiles. Do not establish numerical performance targets before collecting and reviewing actual hardware measurements. Keep all mandatory CI and Factory workflows compatible with GitHub Free CPU runners; no GPU infrastructure or Keystone rendering service.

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

## M2/M3 — VPT-01 screenshot-driven visual development

Implement the [visual playtesting protocol](visual-playtesting.md) as a shared iterative feedback loop, starting with polar bear neutral full-body, facial and daylight gameplay captures. Expand to animation, weather/lighting and scenery after validating agent access to the actual original screenshots. Demonstrate exact-head, actual-backend, actual-model evidence and a matched independently reviewed before/after correction. This is development infrastructure, not release readiness or a replacement for physical GPU qualification.

## REF — connector-driven execution

Follow the repository-wide [REF programme](../../../remote-factory/docs/implementation-plan.md). Phase 0 documentation, Phase 1 parallel workstreams, Phase 2 integration, Phase 3 independent live acceptance and Phase 4 owner-approved rollout. First milestone: an agent commits a typed Frost DEV capture request using the standard GitHub connector, observes a real correlated Actions run and retrieves/displays original actual WebGPU and WebGL 2 screenshots. This is separate from artistic and production acceptance. No implementation or completion implied by this roadmap entry.

## Owner direction, 31 December 2026

No release is planned. M4 and M5 wait; the photographic picture in M2 and M3 is the main work, with the [advanced rendering programme](advanced-rendering-programme.md) and the [Arctic Factory](../../../arctic-factory/docs/roadmap.md).
