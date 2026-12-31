# 0001 One engine, two factories, one remote route

Owner direction, 31 December 2026.

**Context.** Each game grew its own renderer, water, sky, snow and fur. Two games on foot borrow files from inside Ice Race and Arctic Leap. The 3D Factory sits inside one game although its models are used by all five.

**Decision.** Shared runtime code goes to `arctic-engine/`. Characters and props come from `3d-factory/`, land and scenery from `arctic-factory/`. Remote runs go through `remote-factory/`. Games stay independent. Three.js stays; there is no second engine, factory or authority beside these.

**Consequences.** `games/common/` ends. `arctic-factory/runtime/` stays a preview. A second implementation of something the engine has needs a reason written in the pull request.
