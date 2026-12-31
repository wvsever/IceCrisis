# gpu

Used by Ice Race, Last Bear Standing and Arctic Rescue. Moved from Ice Race unchanged; the old paths forward to here.

- [`renderer.ts`](renderer.ts): `openGraphics` starts native WebGPU with every useful feature and limit, or WebGL 2 where that is not there, and says which it was, why, and when the card is lost.
- [`prepare.ts`](prepare.ts): sends pictures to the card and builds programs before something is shown.
- [`order.ts`](order.ts): draws what is large and often hidden last.

A game opens its [last pass](../picture/README.md) in the `opened` setting of `openGraphics`; the renderer knows nothing about it.
