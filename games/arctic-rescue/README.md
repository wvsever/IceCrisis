# Arctic Rescue

**Status: planning only; no playable build, deployment or release approval.**

Standalone cooperative third-person desktop browser game in IceCrisis. Two to four polar bears work together to locate stranded cubs, cross deteriorating ice and escort vulnerable bears to safety. The environment is the opponent; no weapons, PvP, individual elimination competition or paid advantage.

Separate from [Arctic Leap](../arctic-leap/README.md), [Ice Race](../ice-race/README.md), [Last Ice](../last-ice/README.md) and [Last Bear Standing](../last-bear-standing/README.md). Reuse qualified shared infrastructure and approved assets without copying binaries or inheriting game-specific rules.

## Planning index
- [Game design](docs/game-design.md)
- [Mission catalogue and authoring](docs/missions.md)
- [Technical architecture and reuse](docs/architecture.md)
- [Authoritative simulation](docs/simulation.md)
- [Cooperative multiplayer and security](docs/multiplayer.md)
- [WebGPU rendering and assets](docs/rendering.md)
- [Interface, audio and accessibility](docs/interface.md)
- [Verification and acceptance](docs/qualification.md)
- [Roadmap and ownership](docs/roadmap.md)
- [Decision and risk register](docs/decisions.md)
- [Agent instructions](AGENTS.md)

Reserved source boundaries: [simulation](src/sim/README.md), [mission data](src/missions/README.md), [network](src/net/README.md), [view](src/view/README.md), [UI](src/ui/README.md), [server](server/README.md), [tests](tests/README.md), [browser evidence](e2e/README.md), [assets](assets/README.md). No executable scaffold or npm commands exist until ARC-01 implements them. Initial inspected main: 70ba77696fcb2d68d2ad3308a19d1d3544cf99a6.
