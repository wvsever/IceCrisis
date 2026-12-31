# ice

Used by Ice Race, Last Bear Standing and Arctic Rescue. Moved from Ice Race unchanged; the old paths forward to here.

- [`ice.ts`](ice.ts): `iceMaterial`, for ice, snow and rock by their place in the world. Loose ice gets the waves that lift it in `floats`.
- [`frozen.ts`](frozen.ts): the surface of ice and snow.
- [`ice-shapes.ts`](ice-shapes.ts): plates, pancakes, chunks and remnants.

**Still to do:** The picture of clouds in `frozen.ts` is made once and shared (AE-04B). Imports against the layers are listed in [`tests/known.ts`](../tests/known.ts).
