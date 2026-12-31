# picture

Used by Ice Race, Last Bear Standing and Arctic Rescue. Moved from Ice Race unchanged; the old paths forward to here.

- [`picture.ts`](picture.ts): the last pass on WebGPU: contact shadow, rays, glare and development. WebGL 2 has none of it.
- [`film.ts`](film.ts): the film curve, haze, and `finished`, with which materials develop their own colour.

**Still to do:** `PICTURE` and `FILM` are globals: `FILM.open` has to be set before the first material is made (AE-05A). Imports against the layers are listed in [`tests/known.ts`](../tests/known.ts).
