# IceCrisis: Arctic Leap

## Rendering direction

WebGPU is the mandatory default target under the [repository-wide policy](../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games). Normal development startup prefers actual WebGPU on admitted devices; WebGL 2 is compatibility-only. Follow the [rendering strategy](docs/rendering-strategy.md) for current admission and qualification boundaries. Policy does not imply release qualification.

Status: a [greybox prototype](game/README.md) with eight [models listed under the owner's exception](docs/owner-approved-models.md) and most of M2 (lighting, sky, ocean, effects, sound and scenery) is playable (M0 and M1; the owner's fun check is open), and the baseline asset Factory is implemented. No independently accepted 3D assets are established. See the [agent instructions](AGENTS.md) and exact-head readiness inventory.

A realistic, desktop-only, third-person 3D arcade game, built in this repository and later offered in Keystone: a natural polar bear leaps between drifting Arctic ice floes and intercepts fish in mid-air. Nightrunner remains a distinct 2D game.

## Documents
- [Game design](docs/game-design.md)
- [Technical architecture](docs/architecture.md)
- [Rendering strategy — Three.js / WebGPU](docs/rendering-strategy.md)
- [Art direction](docs/art-direction.md)
- [Adult polar bear — improvement plan and Frost reference links](docs/adult-polar-bear.md)
- [Polar bear DEV, TST and PRD lifecycle](docs/polar-bear-lifecycle.md)
- [VPT-01 — Screenshot-driven visual playtesting](docs/visual-playtesting.md)
- [Asset pipeline and acceptance](docs/asset-pipeline.md)
- [Asset producer](docs/producer.md)
- [Roadmap and acceptance criteria](docs/roadmap.md)
- [Keystone integration](docs/keystone-integration.md)
- [Asset directory guide](assets/README.md)
- [Canonical asset inventory](../../3d-factory/manifest.json)
- [Agent instructions](AGENTS.md)
- [Operational readiness](docs/operational-readiness.md)

## Boundaries
Keystone has no game engine, so the owner decided on 27 December 2026 that Arctic Leap is implemented here, as a self-contained browser game under `games/arctic-leap/game/`. Keystone is only the place that will host the finished build. The factory and the game stay separate: neither imports the other's code, and the game reads factory output only as data. Existing 2D assets, manifest and validation contracts remain intact. The scoped 3D candidate and final directories are not part of the current 2D release manifest. Local development builds may load draft factory output; no build containing 3D assets may be released until those assets are accepted and promoted, apart from the [five models approved by the owner](docs/owner-approved-models.md).

Working title: Arctic Leap. Realistic 3D and desktop-only VPN access are requirements; client-side GPU acceleration is required wherever available; Factory and mandatory CI remain GPU-independent on GitHub Free. Numerical runtime performance targets are deferred until representative physical-hardware measurements have been collected and reviewed. See [client GPU architecture](docs/architecture.md#client-gpu-and-evidence-led-performance).
