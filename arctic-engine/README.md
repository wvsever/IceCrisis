# Arctic Engine

Shared runtime modules for the 3D games of this repository: TypeScript on Three.js, native WebGPU and TSL.

**Status, 31 December 2026:** Ice Race, Last Bear Standing and Arctic Rescue draw through `gpu/`, `tsl/`, `ice/`, `land/`, `water/`, `sky/`, `built/`, `effects/` and `picture/`, which came from Ice Race. The multiplayer games use `core/`, `sim/`, `net/` and `server/`. All but Arctic Leap load their models with `assets/` and take sound and keys from `audio/` and `input/`. The rest still lives inside the games, mostly in Ice Race and Arctic Leap. [`client/`](client/README.md) runs the two games on foot.

- [Architecture and modules](docs/architecture.md)
- [Instructions for agents](AGENTS.md)
- [How the parts of the repository fit together](../docs/architecture/README.md)
- [The programme and its workstreams](../docs/programme/README.md)

It is a set of modules, not a framework. A game picks the modules it needs, keeps its own rules, world and look, and decides itself how a frame is put together.

## Working on it

`npm ci`, then `npm run types` and `npm test` in this folder. That installation is only for the engine's own tests: a game imports a file by its path, such as `../../../../arctic-engine/tsl/noise.ts`, and uses its own `three`.

- [`e2e/`](e2e/README.md) is what the browser checks of the games share. It is not for the games themselves.
- One folder for each module, with a short `README.md`. Tests are in `tests/<module>/`.
- [`tests/boundaries.test.ts`](tests/boundaries.test.ts) says who may import what: the layers, rules without drawing or clocks, no legacy rendering, and no imports between games. The imports between games that exist today are in [`tests/known.ts`](tests/known.ts). Take out the lines of those that you remove, and add none.
- TypeScript that Node can strip: no `enum`, no parameter properties, and `import type` for types.
