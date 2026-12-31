# gpu

`renderer.ts`, `prepare.ts` and `order.ts` are used by Ice Race, Last Bear Standing and Arctic Rescue, `renderer.ts` also by Last Ice, the rest by Arctic Leap and `creatures/`.

- [`renderer.ts`](renderer.ts): `openGraphics` starts native WebGPU with every useful feature and limit, or WebGL 2 where that is not there. What it opened is one record: backend, what was asked for, the reason, the card, features and limits. `describe` gives it as plain data, and the canvas carries the main parts in its `data-` attributes. It also tells when the card is lost and what it refuses. A game that puts only finished pictures on the canvas, as Last Ice does, says `bare`.
- [`recovery.ts`](recovery.ts): counts how often a tab has lost its graphics card and says whether a reload makes sense, and when to pass over WebGPU. Four games use it: Ice Race, Last Ice, Last Bear Standing and Arctic Rescue. The game does the reload, and decides what to keep.
- [`prepare.ts`](prepare.ts): sends pictures to the card and builds programs before something is shown.
- [`three-internals.ts`](three-internals.ts): all that the engine uses of three.js without a promise in its documentation or types. Its test fails when an update takes one of them away.
- [`order.ts`](order.ts): draws what is large and often hidden last.
- [`breathe.ts`](breathe.ts): lets the page draw and answer between the steps of long work.
- [`capabilities.ts`](capabilities.ts): which backend a renderer really has, and whether it offers what a shader needs.
- [`compute/`](compute/): work on the graphics card that is not drawing. `NativeCompute` is the one owner of it on a device: it counts the memory against a limit, checks sizes, runs steps in order (`ComputeSchedule`), measures them when asked, and releases everything on close and on loss. From Arctic Leap, unchanged; its [description](../../games/arctic-leap/docs/native-compute.md) still holds.
- [`recent.ts`](recent.ts): the last measurements in a fixed amount of memory.

A game opens its [last pass](../picture/README.md) in the `opened` setting of `openGraphics`; the renderer knows nothing about it.
