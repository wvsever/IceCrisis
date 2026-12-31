# Arctic Engine

Shared runtime modules for the 3D games of this repository: TypeScript on Three.js, native WebGPU and TSL.

**Status, 31 December 2026: specification only. There is no code here yet.** The code that will move here works today inside the games, mostly in Ice Race, Arctic Leap and `games/common/`.

- [Architecture and modules](docs/architecture.md)
- [Instructions for agents](AGENTS.md)
- [How the parts of the repository fit together](../docs/architecture/README.md)
- [The programme and its workstreams](../docs/programme/README.md)

It is a set of modules, not a framework. A game picks the modules it needs, keeps its own rules, world and look, and decides itself how a frame is put together.
