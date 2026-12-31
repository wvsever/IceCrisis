# Ice Race agent instructions

Read the root [AGENTS.md](../../AGENTS.md) before work. Keep changes scoped to this game; preserve approved shared assets, existing gameplay contracts and exact-head verification. Reconcile open issues and PRs before editing.

## Mandatory rendering policy

Follow the [repository-wide WebGPU-first policy](../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games) and the [Arctic Leap rendering strategy](../arctic-leap/docs/rendering-strategy.md). Ice Race must automatically attempt actual WebGPU on qualified clients; WebGL 2 is compatibility-only. Use Three.js WebGPURenderer and shared TSL/node materials for new rendering work. Port existing GLSL and legacy rendering incrementally, without extending legacy features or silently falling back in explicit WebGPU tests. Preserve deterministic gameplay, existing approved assets, exact-head CI and matched screenshot evidence. Current runtime support must be verified, not inferred from policy.

## Migration and evidence

Inventory the existing WebGL/GLSL implementation and coordinate a bounded migration to the shared WebGPU-first architecture. Do not claim WebGPU support based on a standalone probe or WebGL screenshots. Document requested and actual backend, exact revision, capture settings, failures and unsupported coverage. Keep the existing playable compatibility path until replacement is verified; do not extend legacy rendering or alter other games without a coordinated scoped change. No new paid GPU or remote rendering dependency.

## Development phase and photographic target

Owner direction, 31 December 2026: all games are in development, no release is planned, and the target is a photographic picture that makes full use of native WebGPU and the [Arctic Factory](../../arctic-factory/README.md). The [root policy](../../AGENTS.md#development-phase-and-photographic-target) says what that changes and what it does not. The first round for this game is in main ([#883](https://github.com/wvsever/IceCrisis/pull/883)); its water, mirror, sky and film are also meant for the [games on foot](../common/docs/photographic-visuals.md), so agree on changes there.
