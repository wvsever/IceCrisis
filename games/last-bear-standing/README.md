# Last Bear Standing

**Status: planning only; no playable build, deployment or release approval.**

A standalone competitive desktop browser game in IceCrisis. Up to eight polar bears leap, run and swim between drifting, shrinking and fracturing sea-ice platforms. The last surviving bear wins; a simultaneous final elimination produces a draw. No weapons, direct combat or paid advantages.

Unlike [Ice Race](../ice-race/README.md), which races boats, this game is on foot. It is also separate from the [Arctic Leap](../arctic-leap/README.md) and [Last Ice](../last-ice/README.md) games. Reuse qualified components and approved assets rather than copying entire games.

## Planning index

- [Game design](docs/game-design.md)
- [Technical architecture and reuse](docs/architecture.md)
- [Authoritative simulation and balancing](docs/simulation.md)
- [Multiplayer protocol and security](docs/multiplayer.md)
- [Rendering and asset strategy](docs/rendering.md)
- [Interface, audio and accessibility](docs/interface.md)
- [Verification and acceptance](docs/qualification.md)
- [Roadmap, ownership and dependencies](docs/roadmap.md)
- [Decision and risk register](docs/decisions.md)
- [Agent instructions](AGENTS.md)

The source directories are planning boundaries only: [simulation](src/sim/README.md), [network](src/net/README.md), [view](src/view/README.md), [UI](src/ui/README.md), [server](server/README.md), [unit/integration tests](tests/README.md), [browser tests](e2e/README.md), [assets](assets/README.md). No npm scripts or executable scaffolding are claimed until LBS-01 establishes them. Initial baseline inspected: 9589bbab3cea5fd9d438529b570bec822a3bdde6.
