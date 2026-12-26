# Technical architecture

Status: proposed, verify against the private Keystone engine before committing dependencies.

## Stack and separation
TypeScript, Three.js with WebGL 2 baseline, Rapier (WASM) as candidate physics library, GLB/glTF 2.0 models and skeletal animation. WebGPU optional only after baseline validation. Bundle dependencies and decoder binaries internally; no runtime CDN or external service. No game code in this artwork repository.

## Runtime module boundaries
- Input/camera: scoped keyboard/mouse, focus, pause, orbit, aim and accessibility.
- Simulation: fixed-step physics (initial target 60 Hz), collision layers, moving floe state, bear state machine and fish trajectories. Interpolate render transforms; cap catch-up steps after tab suspension.
- World: seeded generation, bounded active chunks and deterministic spawn rules. Use actual reachable envelopes.
- Rendering: PBR, sky/environment lighting, procedural ocean shader, water/ice effects, LODs, pooled objects, quality profiles.
- Game session: score, run lifecycle, recovery, local prototype results. Future server-side leaderboard contract must validate submitted scores.
- Integration adapter: Keystone lifecycle, authentication context if approved, routing, asset URLs, telemetry and cleanup. No coupling to Nightrunner internals.

## Physics contract
Use metres, seconds, Y-up, consistent model scale. Map authored forward direction explicitly. Use a simple stable bear collider rather than skinned mesh collision. Compute platform-relative motion and launch inheritance consistently; detect swept contact for fast jumps/fish. Separate gameplay physics from decorative water waves; share the authoritative water-height definition where gameplay needs it. Animation follows state, not the other way around (unless root motion explicitly validated).

## Performance hypotheses
Target 60 FPS at 1080p on a representative office laptop; 30 FPS minimum on the supported low profile, measured rather than assumed. Initial scene budget: <= 250k visible triangles and <= 200 draw calls on default, initial compressed asset payload <= 25 MiB. Tune after profiling. Provide low/medium/high presets and render-scale adjustment. Pause on hidden tabs and dispose of GPU/WASM resources on exit.

## Proposed engine layout (not created here)
```
games/arctic-leap/src/
  input/ camera/ simulation/ world/ rendering/
  animation/ session/ integration/
games/arctic-leap/tests/
```
Actual paths must follow the private engine conventions. Keep game code separate from master artwork.
