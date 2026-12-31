# picture

Used by Ice Race, Last Bear Standing and Arctic Rescue.

- [`picture.ts`](picture.ts): the last pass on WebGPU: contact shadow, rays, glare, fog and development. WebGL 2 has none of it.
- [`film.ts`](film.ts): the film curve, haze, and `finished`, with which materials develop their own colour, or leave their light for the last pass. The curves, the haze and that choice are in [`tsl/`](../tsl/README.md); this file fills in the light of the moment.

## Using it

```ts
const graphics = await openGraphics(canvas, 'auto', '', { smooth: false, opened: (r) => { openPicture(r, settings); } });
drawScene(graphics.renderer, scene, camera); // with the last pass if this renderer has one
```

- **Nothing is on by itself.** Opening the renderer does not open the last pass; a game asks for it in `opened`. An error in there makes `auto` go on with WebGL 2.
- **It belongs to a renderer.** Materials ask the renderer that builds their program (`asPass`, `passOf`), so it does not matter whether a material or the pass was made first.
- **Forgetting it fails.** With a last pass open, `renderer.render` to the screen throws. Drawing into a target of your own works as always.
- **Settings are values.** `parts` leaves out `contact`, `rays`, `glare` or `grade`. `air` gives the sun, the light of the far air and the shadows of clouds of that game; without it there are no rays. `look` says how far contact reaches and what spills over. The fog of a landscape is given for each picture, as a `Veil`.
- **Timing.** With `apart` each part has a compute pass with its name in the label: `computeGroup_Contact`, `computeGroup_Rays`, `computeGroup_Glare`, `computeGroup_Fog`. The games take `?debug&apart`, and `?debug&contact=0` and so on to leave a part out. Rays share the pass of contact when both are on.
- `dispose` gives back its memory and leaves the renderer as it was.

## Trial with Last Ice

31 December 2026, not merged: Last Ice drew through this pass at the shore and in the hall, on software WebGPU without errors.

- **What it took.** Last Ice's materials hand over linear light, and its glowing things add up as light. So the pass has to read light as it is, in place of `lightOf`. That is one more setting. Contact stays off, because Last Ice works out how open a place is before it lights it. Its materials need no change.
- **What it would lose.** The light in the air around the sun's beams and lamps, the eye that gets used to the dark, its own contact shadow, its softer film with darker corners and grain, and the smoothing of edges afterwards. The shore gets darker and harder, and the hall loses its haze.
- **Advice for GM-03.** Keep Last Ice's own pipeline for now. Move its air and its eye here as parts first, then switch.

**Still to do:** exposure and the light of the horizon in `film.ts` come from the global `NOW` in `sky/` (AE-05B). The curves themselves are in [`tsl/`](../tsl/README.md). Imports against the layers are listed in [`tests/known.ts`](../tests/known.ts).
