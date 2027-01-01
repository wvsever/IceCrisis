# Architecture

This was the plan. What was built is in the [README](../README.md).

See [repository architecture](../../../docs/architecture/README.md) and [factory contracts](../../../docs/architecture/factories.md).

Arctic Engine supplies reusable vehicle dynamics, collision, fixed-step simulation, controls, WebGPU rendering, surface response, particles, camera and resource management where available. Review existing shared APIs and Bear Left Rally before adding anything; migrate reusable code to the engine, never cross-import game internals. Keep the authoritative simulation independent of rendering, with deterministic seeds and fixed 60 Hz ticks as a proposed starting point.

Game-local modules own arena rules, charger health/state, donut qualification, score/combo, timer, replay input log and results. Cosmetic debris, slush and tire trails cannot alter scoring. Version simulation, challenge seed, arena/vehicle revisions and score rules. A replay validator should reproduce a run from a bounded input log and reject invalid scores.

Arctic Factory supplies original HQ exterior, fictional parking/road geometry, charger props, original pickup asset, snow/ice materials and authored lighting recipes using existing producers; resolve vehicle asset ownership with factory contracts rather than duplicate infrastructure. Record metric scale, Y-up axes, anchors, LODs, provenance, SHA-256, revision and dependencies. Use the existing development-content catalogue/loader and stage guards. Reference images never ship with the game. Factory generates actual renders via existing DEV workflows; no new image generator.

Proposed source directories after implementation: src/sim, src/game, src/render, src/ui, tests, e2e. No empty source stubs or build registration yet. Integration must use native WebGPU by default and report real backend and physical-GPU performance separately from software CI. Desktop Keystone/VPN access only initially.
