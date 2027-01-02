# Arctic Engine

Shared runtime modules for the 3D games of this repository: TypeScript on Three.js, native WebGPU and TSL.

**Status, 2 January 2027:** All seven games use Arctic Engine modules. Ice Race, Last Bear Standing and Arctic Rescue share the graphics modules and multiplayer core; [`client/`](client/README.md) runs the two games on foot. Last Ice and Arctic Leap adopt the modules that preserve their own look and behaviour, with justified game-specific implementations retained. Bear Left Rally uses shared car, ground, road and pace-note simulation, snowy terrain, sky and picture modules. Charge Rage uses the same car, ground, sky and picture, and the bears' coat and movement. See [INT-01](../docs/programme/reports/INT-01.md) for the original five games and the [rally checks](../games/bear-left-rally/README.md#checks) and [those of Charge Rage](../games/charge-rage/README.md) for the last two. Software rendering does not establish physical-GPU speed or final photographic quality.

- [Architecture and modules](docs/architecture.md)
- [Instructions for agents](AGENTS.md)
- [How the parts of the repository fit together](../docs/architecture/README.md)
- [The programme and its workstreams](../docs/programme/README.md)
- [PRG rendering implementation map](../docs/programme/photorealistic-rendering.md)

It is a set of modules, not a framework. A game picks the modules it needs, keeps its own rules, world and look, and decides itself how a frame is put together.

## Working on it

`npm ci`, then `npm run types` and `npm test` in this folder. That installation is only for the engine's own tests: a game imports a file by its path, such as `../../../../arctic-engine/tsl/noise.ts`, and uses its own `three`.

- [`e2e/`](e2e/README.md) is what the browser checks of the games share. It is not for the games themselves.
- One folder for each module, with a short `README.md`. Tests are in `tests/<module>/`.
- [`tests/boundaries.test.ts`](tests/boundaries.test.ts) says who may import what: the layers, rules without drawing or clocks, no legacy rendering, and no imports between games. [`tests/known.ts`](tests/known.ts) holds the lists of exceptions; both are empty. Add none.
- TypeScript that Node can strip: no `enum`, no parameter properties, and `import type` for types.
