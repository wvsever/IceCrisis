# Arctic Rescue agent instructions

Read [root instructions](../../AGENTS.md), [roadmap](docs/roadmap.md), and relevant plans. Start from latest main, record revision and reconcile relevant open issues/PRs. Use scoped PRs; coordinate shared interface changes with ARC-01 and affected game owners. ARC prefix deliberately avoids the Arctic Leap AR rendering programme.

- Native WebGPU-first Three.js WebGPURenderer and TSL; qualified WebGL 2 compatibility only. No competing renderer or new legacy shaders. Follow [Arctic Leap rendering strategy](../arctic-leap/docs/rendering-strategy.md).
- Pure fixed-step authoritative simulation; rendering, client prediction and UI cannot decide rescue results, hazards, NPC behavior or resources.
- Inspect Ice Race room/transport and qualified Last Bear Standing shared work; never assume planned LBS components exist. Reuse common contracts where proven; no duplicated game engine or coupling to race state.
- The game is in development and no release is planned. The target is a [photographic picture](../../docs/programme/photographic-visuals.md) that uses native WebGPU and the Arctic Factory fully. Development builds may use Factory content and models from the development lanes, at an exact revision with hashes; any model may be replaced in an ordinary pull request ([decision 0007](../../docs/architecture/decisions/0007-nothing-is-approved-yet.md)).
- Keep CI on standard GitHub Free CPU runners. Distinguish software and physical-device WebGPU; record exact head, case, actual backend and capture hashes. No mandatory paid services.
- Each owner records tests, limitations and handoffs. ARC-10 is independent; implementers must not self-certify.
- These plans authorize no deployment, no release, no change of required checks. Routine merges follow the [root rule](../../AGENTS.md#repository-structure-and-where-to-read-on).
- The game now exists. Rules of this game live here; what both games on foot need lives in [`games/common`](../common/README.md) and moves to the [Arctic Engine](../../arctic-engine/docs/architecture.md) in [GM-04](../../docs/programme/statements/GM-04.md). A change there needs the tests of both games. Add no imports from Ice Race or Arctic Leap.
