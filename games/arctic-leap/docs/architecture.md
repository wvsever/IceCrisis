# Technical architecture

Status: stack confirmed in M0; M1 uses it with placeholder shapes. The game is a standalone browser application in this repository (owner decision, 27 December 2026; Keystone has no engine). Dependencies and their licenses are listed in the [game README](../game/README.md).

## Stack and separation
TypeScript, Three.js with native WebGPU first and WebGL 2 as fallback, Vite for the development server and static build, GLB/glTF 2.0 models and skeletal animation. Owner decision, 28 December 2026: retain Three.js as the rendering foundation; invest in a specialized graphics layer rather than migrate to Babylon.js or build a replacement engine. WebGPU is implemented and on by default in development builds, without independent qualification; WebGL 2 is the compatibility path. The [rendering strategy](rendering-strategy.md) governs both. General modules move to the [Arctic Engine](../../../arctic-engine/docs/architecture.md); this page describes what is special to Arctic Leap. Pin exact dependency versions with a lockfile and bundle everything; no runtime CDN or external service.

Physics starts as a small fixed-step simulation written for this game: ballistic jumps, moving convex floes, swept contact and water level. That is enough for M1, is easy to test deterministically and needs no WASM. Adopt Rapier only if a later milestone shows a concrete need, such as buoyancy or colliding ice.

Game code lives in `games/arctic-leap/game/` with its own package file and its own CI workflow. At run time it imports no factory code; build tools use the stage resolver only. It does not write to `candidates/` or `assets/`.

## Runtime module boundaries
- Input/camera: scoped keyboard/mouse, focus, pause, orbit, aim and accessibility.
- Simulation: fixed-step physics (initial target 60 Hz), collision layers, moving floe state, bear state machine and fish trajectories. Interpolate render transforms; cap catch-up steps after tab suspension.
- World: seeded generation, bounded active chunks and deterministic spawn rules. Use actual reachable envelopes.
- Rendering: PBR, sky/environment lighting, procedural ocean shader, water/ice effects, LODs, pooled objects, quality profiles.
- Game session: score, run lifecycle, recovery, local prototype results. Future server-side leaderboard contract must validate submitted scores.
- Host adapter: one small interface for start, stop, asset base URL and optional identity. The standalone page implements it first; a Keystone version is added in M4. Game code never calls Keystone directly.
- Assets: a single loader that maps canonical asset IDs to placeholder shapes, local draft files or accepted files, so models can be swapped without changing game logic.

## Physics contract
Use metres, seconds, Y-up, consistent model scale. Map authored forward direction explicitly. Use a simple stable bear collider rather than skinned mesh collision. Compute platform-relative motion and launch inheritance consistently; detect swept contact for fast jumps/fish. Separate gameplay physics from decorative water waves; share the authoritative water-height definition where gameplay needs it. Animation follows state, not the other way around (unless root motion explicitly validated).

## Client GPU and evidence-led performance
Owner decision, 27 December 2026: use the player's available hardware GPU for rendering wherever the browser and operating system permit. Keystone serves the static build over the VPN; it must not render frames or require a GPU. The Factory and all mandatory CI jobs must remain executable on standard GitHub Free CPU runners, including software-rendered browser tests. Paid or dedicated GPU runners, remote GPU services and Factory GPU requirements are out of scope.

Request the high-performance graphics adapter where supported (already requested by the WebGL renderer); this is a preference, not a guarantee of dedicated GPU selection. Detect capabilities and context initialization failure; distinguish confirmed hardware acceleration, identified software rendering and unknown status without relying solely on GPU names. Do not collect or transmit hardware fingerprints. Preserve manual quality selection and graceful degradation; investigate adaptive render scale, reflections, shadows, LODs, instancing, shaders and GPU-driven decorative effects. WebGPU must preserve visual and gameplay correctness, CSP, offline asset delivery and resource disposal. Handle unavailable or lost graphics contexts without corrupting game state. Keep authoritative physics, collisions, scoring and seeded simulation independent of the rendering backend.

No numerical FPS, resolution, frame-time, memory or asset-payload performance targets are established in advance. Establish baselines on representative physical laptops (integrated and discrete GPUs where available), with exact build and asset revisions, browser/OS/adapter information, renderer backend, seed, camera, viewport, quality, warm-up, sample counts and repeatable playback. Record frame-time distributions, CPU preparation time, actual GPU timings where supported, draw calls, triangles by pass, loading/transfer data and memory observations; label estimates, unavailable metrics and software-rendered CI separately. Derive and review performance targets only after evidence exists. Existing executable browser checks (250k main-view triangles on low and medium, 300k on high, and 200 combined draw calls) are historical structural regression guardrails, not hardware performance targets; do not silently remove or relax them. The limit on high was raised from 250k by the owner on 27 December 2026, for the bear's coat; frame times on physical laptops are still to be measured. Any replacement must be evidence-backed and reviewed. Pause on hidden tabs and dispose of GPU/WASM resources on exit.

## Layout
```
games/arctic-leap/game/
  package.json  index.html
  src/
    simulation/ world/ session/        no rendering or browser imports
    input/ camera/ rendering/ animation/ assets/ host/
  tests/
```
The simulation runs in Node without a browser, so its tests are fast and reproducible. Create folders when they are needed, not in advance.

## Draft and accepted assets
The [producer](producer.md) writes draft assets outside the repository. A local development build may read that output folder through the asset loader. Do not commit draft binaries with the game or include them in a released build: the production stop in [AGENTS.md](../AGENTS.md) and issue #70 still apply. The one exception is the [eight models approved by the owner](owner-approved-models.md), which are part of every build.

Older factory documents refer to a "private engine" for runtime compatibility and performance. For Arctic Leap that engine is now this game. The runtime acceptance gate itself is unchanged and still needs measured evidence and an independent reviewer.

## Scenery composition and rendering boundary
Implement scenery as a presentation layer over the authoritative seeded world. Use a versioned composition seed and independently derived random stream, so decoration changes do not perturb gameplay generation or simulation. Derive playable visuals from authoritative floe transforms and collision metadata; decorative geometry has no physics role unless explicitly designed and tested. Keep water level authoritative even when shaders add waves. Use bounded placement/exclusion zones, chunk streaming or pooling, instancing, frustum culling and measured LOD transitions. Package local assets only through the asset loader; no factory code imports, external requests or unapproved GLB extensions. Use shared PBR material intent and capability-appropriate implementations as specified in the [rendering strategy](rendering-strategy.md). Expensive refraction, fur, volumetrics and particles remain subject to measured budgets and quality fallbacks.

Record seed, profile, asset revision closure, renderer configuration, camera, viewport, build commit and hardware/browser in comparative runtime evidence. Keep Blender Factory previews separate from actual browser evidence. Keystone hosts the static build; it is not the renderer. See [scenery](scenery.md).
