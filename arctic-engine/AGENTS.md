# Arctic Engine agent instructions

Read the root [AGENTS.md](../AGENTS.md), the [engine architecture](docs/architecture.md) and the statement of your workstream in [docs/programme/statements](../docs/programme/statements/). Work on the module your statement names.

## Boundaries
- Import from the engine itself and from `three`. Never from `games/`, `3d-factory/`, `arctic-factory/` or `remote-factory/`. Never name a game or an asset.
- `core/`, `sim/`, `net/` and `server/` import no `three`, no DOM and no clock or chance that is not passed in. `server/` may use Node; `net/` may use WebSocket.
- The engine draws and calculates. What counts as a win, a hit or a level is the game's.
- No central game class, no plug-in system, no event bus, no wrapper around Three.js. A module is a few functions or one class that a game calls.
- Module state that others depend on is a fault waiting to happen. Pass it in. Where moved code still has it, write that in the module's README and remove it in a later step.

## Bringing code in
1. Two games use it, or one uses it and another has its own version that this replaces. A module for a future game is not a reason.
2. Take the best existing implementation and say why. Do not write a new one beside it.
3. Move it unchanged and leave a [forwarding file](../docs/architecture/decisions/0003-move-with-forwarding-files.md). Move its tests along.
4. Improve it in the next pull request, with matched pictures or measurements from every game that uses it.
5. Delete a superseded version only when no game uses it and the pictures of all its consumers have been compared.

## Drawing
- Native WebGPU first, through `WebGPURenderer` and TSL. No `WebGLRenderer`, `ShaderMaterial`, `RawShaderMaterial`, `onBeforeCompile` or GLSL. WGSL only where TSL cannot do it, with the reason in the code.
- Do not hold back a WebGPU feature because WebGL 2 lacks it. Say in the module's README what WebGL 2 gets instead.
- Functions of Three.js that its types do not list go in one file, `gpu/three-internals.ts`, so that an update can only break one place.
- Everything a module creates on the graphics card, it can release. Test that by opening and closing it twice.
- A forgotten step must fail loudly. A black screen without an error is a fault of the engine.

## Evidence
- Behaviour that should not change is shown by the tests of every consumer and by matched pictures before and after: same seed, tick, camera, size and backend.
- Software WebGPU says whether something is drawn. It says nothing about speed or the final look. Speed is measured on a real graphics card, twice, old and new in turn.
- The owner's rule: do not lower the visual quality to gain speed.
- New modules are DEV, without a record. [What the stages mean here](../docs/architecture/lifecycle.md). `development/` holds the records of modules that were nominated; the module itself goes on changing.
