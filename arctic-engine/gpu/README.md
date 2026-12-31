# gpu

Used by Ice Race, Last Bear Standing and Arctic Rescue. Moved from Ice Race unchanged; the old paths forward to here.

- [`renderer.ts`](renderer.ts): `openGraphics` starts native WebGPU with every useful feature and limit, or WebGL 2 where that is not there, and says which it was, why, and when the card is lost.
- [`prepare.ts`](prepare.ts): sends pictures to the card and builds programs before something is shown.
- [`order.ts`](order.ts): draws what is large and often hidden last.
- [`breathe.ts`](breathe.ts): lets the page draw and answer between the steps of long work.

**Still to do:** `renderer.ts` reads the global `PICTURE` and opens the last pass by itself. A game that then does not draw through it shows a black screen (AE-02, AE-05A). Imports against the layers are listed in [`tests/known.ts`](../tests/known.ts).
