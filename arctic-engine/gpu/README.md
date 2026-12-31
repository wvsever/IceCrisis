# gpu

`renderer.ts`, `prepare.ts` and `order.ts` are used by Ice Race, Last Bear Standing and Arctic Rescue, the rest by Arctic Leap and `creatures/`. All of it was moved unchanged; the old paths forward to here.

- [`renderer.ts`](renderer.ts): `openGraphics` starts native WebGPU with every useful feature and limit, or WebGL 2 where that is not there, and says which it was, why, and when the card is lost.
- [`recovery.ts`](recovery.ts): counts how often a tab has lost its graphics card and says whether a reload makes sense, and when to pass over WebGPU. Four games use it: Ice Race, Last Ice, Last Bear Standing and Arctic Rescue. The game does the reload, and decides what to keep.
- [`prepare.ts`](prepare.ts): sends pictures to the card and builds programs before something is shown.
- [`order.ts`](order.ts): draws what is large and often hidden last.
- [`capabilities.ts`](capabilities.ts): which backend a renderer really has, and whether it offers what a shader needs.
- [`compute/`](compute/): work on the graphics card that is not drawing. `NativeCompute` is the one owner of it on a device: it counts the memory against a limit, checks sizes, runs steps in order (`ComputeSchedule`), measures them when asked, and releases everything on close and on loss. From Arctic Leap, unchanged; its [description](../../games/arctic-leap/docs/native-compute.md) still holds.
- [`recent.ts`](recent.ts): the last measurements in a fixed amount of memory.

**Still to do:** `renderer.ts` reads the global `PICTURE` and opens the last pass by itself. A game that then does not draw through it shows a black screen (AE-02, AE-05A). Imports against the layers are listed in [`tests/known.ts`](../tests/known.ts).
