# Ice Race agent instructions

Read the root [AGENTS.md](../../AGENTS.md) before work. Keep changes scoped to this game; preserve existing gameplay contracts and exact-head verification. Reconcile open issues and PRs before editing.

## Mandatory rendering policy

Follow the [repository-wide WebGPU-first policy](../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games) and the [Arctic Leap rendering strategy](../arctic-leap/docs/rendering-strategy.md). Ice Race must automatically attempt actual WebGPU on qualified clients; WebGL 2 is compatibility-only. Use Three.js WebGPURenderer and shared TSL/node materials for new rendering work. The game has no GLSL and no legacy renderer left, and a test keeps it so. Never fall back silently in explicit WebGPU tests. Preserve deterministic gameplay, asset integrity and existing CI. Routine DEV merges follow root AGENTS.md; matched evidence is for comparisons or qualification, not an extra merge gate. Current runtime support must be verified, not inferred from policy.

## Shared code and evidence

The move to WebGPU is done in the source. The move to the [Arctic Engine](../../arctic-engine/docs/architecture.md) is implemented; [GM-02](../../docs/programme/statements/GM-02.md) records remaining work, including physical-GPU measurements. Do not claim WebGPU support based on a standalone probe or WebGL screenshots. Document requested and actual backend, exact revision, capture settings, failures and unsupported coverage. Keep the playable compatibility path. Do not alter other games without a coordinated scoped change. No new paid GPU or remote rendering dependency.

## Development phase and photographic target

Owner direction, 31 December 2026: all games are in development, no release is planned, and the target is a photographic picture that makes full use of native WebGPU and the [Arctic Factory](../../arctic-factory/README.md). The [root policy](../../AGENTS.md#development-phase-and-photographic-target) says what that changes and what it does not. The first round for this game is in main ([#883](https://github.com/wvsever/IceCrisis/pull/883)); the games on foot import nothing from this game any more. After a change in the engine, run the tests of the games that use it.
