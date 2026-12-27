# Technical architecture

Status: stack confirmed in M0; M1 uses it with placeholder shapes. The game is a standalone browser application in this repository (owner decision, 27 December 2026; Keystone has no engine). Dependencies and their licenses are listed in the [game README](../game/README.md).

## Stack and separation
TypeScript, Three.js with WebGL 2 baseline, Vite for the development server and static build, GLB/glTF 2.0 models and skeletal animation. WebGPU optional only after baseline validation. Pin exact dependency versions with a lockfile and bundle everything; no runtime CDN or external service.

Physics starts as a small fixed-step simulation written for this game: ballistic jumps, moving convex floes, swept contact and water level. That is enough for M1, is easy to test deterministically and needs no WASM. Adopt Rapier only if a later milestone shows a concrete need, such as buoyancy or colliding ice.

Game code lives in `games/arctic-leap/game/` with its own package file and its own CI workflow. It does not import factory code and does not write to `candidates/` or `assets/`.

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

## Performance hypotheses
Target 60 FPS at 1080p on a representative office laptop; 30 FPS minimum on the supported low profile, measured rather than assumed. Initial scene budget: <= 250k visible triangles on low and medium, <= 300k on high, and <= 200 draw calls (owner decisions, 27 December 2026: the higher limit on high is for the bear's coat; "visible" counts the view itself; shadow and reflection passes are reported beside it and count towards the draw calls), initial compressed asset payload <= 25 MiB. Tune after profiling. Provide low/medium/high presets and render-scale adjustment. Pause on hidden tabs and dispose of GPU/WASM resources on exit.

## Proposed layout (created from M0)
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
The [producer](producer.md) writes draft assets outside the repository. A local development build may read that output folder through the asset loader. Do not commit draft binaries with the game or include them in a released build: the production stop in [AGENTS.md](../AGENTS.md) and issue #70 still apply.

Older factory documents refer to a "private engine" for runtime compatibility and performance. For Arctic Leap that engine is now this game. The runtime acceptance gate itself is unchanged and still needs measured evidence and an independent reviewer.

## Scenery composition and rendering boundary
Implement scenery as a presentation layer over the authoritative seeded world. Use a versioned composition seed and independently derived random stream, so decoration changes do not perturb gameplay generation or simulation. Derive playable visuals from authoritative floe transforms and collision metadata; decorative geometry has no physics role unless explicitly designed and tested. Keep water level authoritative even when shaders add waves. Use bounded placement/exclusion zones, chunk streaming or pooling, instancing, frustum culling and measured LOD transitions. Package local assets only through the asset loader; no factory code imports, external requests or unapproved GLB extensions. Use WebGL 2-compatible PBR, fog and affordable approximations with quality fallbacks; expensive refraction, fur, volumetrics and particles are optional pending measured budgets.

Record seed, profile, asset revision closure, renderer configuration, camera, viewport, build commit and hardware/browser in comparative runtime evidence. Keep Blender Factory previews separate from actual browser evidence. Keystone hosts the static build; it is not the renderer. See [scenery](scenery.md).
