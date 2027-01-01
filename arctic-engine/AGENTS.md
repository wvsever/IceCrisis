# Arctic Engine agent instructions

Read the root [AGENTS.md](../AGENTS.md), the [engine architecture](docs/architecture.md) and the relevant workstream instructions. For AE/GM see [statements](../docs/programme/statements/); for photorealistic rendering use the [PRG-01–16 navigation](../docs/programme/photorealistic-rendering.md) and current module documentation. Work on the assigned module; reuse existing implementations rather than reopening historical migration tasks.

## Boundaries
- Import from the engine itself and from `three`. Never from `games/`, `3d-factory/`, `arctic-factory/` or `remote-factory/`. Never name a game or an asset.
- `core/`, `sim/`, `net/` and `server/` import no `three`, no DOM and no clock or chance that is not passed in. `server/` may use Node; `net/` may use WebSocket.
- The engine draws and calculates. What counts as a win, a hit or a level is the game's.
- No central game class, no plug-in system, no event bus, no wrapper around Three.js. A module is a few functions or one class that a game calls.
- Module state that others depend on is a fault waiting to happen. Pass it in. Where moved code still has it, write that in the module's README and remove it in a later step.

## Bringing code in
1. Two games use it, or one uses it and another has its own version that this replaces. A module for a future game is not a reason.
2. Take the best existing implementation and say why. Do not write a new one beside it.
3. Move it and leave a [forwarding file](../docs/architecture/decisions/0003-move-with-forwarding-files.md). Move its tests along.
4. Improve it, and start every game that uses it.
5. Delete a superseded version as soon as no game uses it.

## Drawing
- Native WebGPU first, through `WebGPURenderer` and TSL. No `WebGLRenderer`, `ShaderMaterial`, `RawShaderMaterial`, `onBeforeCompile` or GLSL. WGSL only where TSL cannot do it, with the reason in the code.
- Do not hold back a WebGPU feature because WebGL 2 lacks it. Say in the module's README what WebGL 2 gets instead.
- Functions of Three.js that its types do not list go in one file, `gpu/three-internals.ts`, so that an update can only break one place.
- Everything a module creates on the graphics card, it can release. Test that by opening and closing it twice.
- A forgotten step must fail loudly. A black screen without an error is a fault of the engine.

## Evidence
- Follow the root merge rule: build, unit tests and one short start of each affected game. Matched comparisons and physical benchmarks support explicit visual/performance claims; they are not additional routine merge gates.
- Software WebGPU says whether something is drawn. It says nothing about speed or the final look. Speed is measured on a real graphics card.
- The owner's rule: do not lower the visual quality to gain speed.
- New modules are DEV, without a record. [What the stages mean here](../docs/architecture/lifecycle.md). `development/` holds the records of modules that were nominated; the module itself goes on changing.
