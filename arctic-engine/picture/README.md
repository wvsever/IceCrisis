# picture

Used by Ice Race, Last Bear Standing, Arctic Rescue and Last Ice.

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
- **More for a game that asks for it.** `light: 'linear'` for materials that leave their light as it is (they must not use `shownOf` or `finished`), `shine` for light in the air such as beams and the glow around lamps, `eye` for an eye that opens in the dark, `look.washes` for a soft picture in damp air, `film` for a film of its own, and `edges` to smooth stairs at bright edges in the finished picture. `draw` takes a `render` of its own, for a scene that is drawn in more than one go. Last Ice uses all of these.
- **Timing.** With `apart` each part has a compute pass with its name in the label: `computeGroup_Contact`, `computeGroup_Rays`, `computeGroup_Glare`, `computeGroup_Fog`, `computeGroup_Air`, `computeGroup_Eye`. The games take `?debug&apart`, and `?debug&contact=0` and so on to leave a part out. Rays share the pass of contact when both are on.
- `dispose` gives back its memory and leaves the renderer as it was.

## What is laid over the scene

Snow in the air is soft and thin, and so are the drops of a boat's spray. Drawn with the four samples of the scene it cost 12.5 ms of a storm on the laptop below, and with one sample 0.5. So with the setting `over`, `draw` takes things (`How.over`) that come after the scene into a picture of their own with one sample; the last pass lays that over the scene before it develops both. Such a material asks `Picture.reveals` whether it stands before the scene, and must not be thinner than about 1.5 to 2 points of the picture. `?debug&over=0` draws them in the scene again.

## Fewer points, several pictures (trial)

With the setting `steady` ([`steady.ts`](steady.ts)) a scene has one sample for each point in place of four, and a part of the width and height (`share`). Each is drawn a part of a point further on, and the whole picture is built from several of them: temporal anti-aliasing with upscaling. Off unless a game asks; today only Charge Rage does, behind its flag `steady`. WebGL 2 has no last pass and so none of this.

- **Motion.** What stands still is followed by the camera and its distance. What moves as one piece is named by the game with a box (`How.moving`, two at most). Anything else, such as powder, a walking bear or a shadow, has no motion of its own; the colours around a point keep out what has gone. Keep the boxes tight, and two for one object may be used: what lies inside a box but doesn't move with it smears, and what sticks out of it is torn. Where a named thing has just left, its old picture is dropped.
- **Fine bars.** Bars as wide as a point of the scene are all bar in one picture and all gap in the next, and would show broad bands. So the past may also be as bright as around a place in the last few pictures, unless what stood there has moved away since. A gap in a far fence is taken to move with the fence and not with the ground behind it, if the fence goes on at both sides. A place that had snow in front of it remembers no brightness, or each flake would leave a mark. The fourth value of the kept picture holds that brightness and the distance.
- **`over`** stays out of the history, or falling snow would fade away.
- **Hair** (`alphaToCoverage`) needs four samples. With one it is there by chance, and the pictures together make it as thick as it was.
- **Not solved:** lines much thinner than a point of the small scene fade, pictures of materials are a little softer because their levels are chosen for the small scene, and a still picture needs about 24 drawings before it is done.
- **Speed and look on a real card: not measured yet.** So far seen in software WebGPU only.

## What it costs

Milliseconds of a picture at 1920 x 1080 on a laptop with Intel Arc graphics (xe-lpg), 1 January 2027. The [pictures and numbers from before](https://github.com/wvsever/IceCrisis/issues/941) are for Last Bear Standing.

| Arctic Rescue, commit `30c68a88` | Calm play | Storm |
| --- | --- | --- |
| Whole picture | 16.4 | 27.2 |
| The last pass as a whole (`?debug&picture=0`) | 2.6 | 3.0 |
| of which contact with rays | 1.6 | 2.0 |
| of which glare | 0.3 | 0.4 |
| Half floats in place of 8 bits a colour (`?debug&fine`) | 2.2 more | 4.5 more |

In Ice Race (`316815dd`, `?debug&apart`): distance 1.2, glare 0.24, last drawing 0.7, scene 10. Without `fine` a scene on the curve of the film has 8 bits for each colour, and `withoutSteps` in `picture.ts` hides the steps under fine noise.

**Not timed yet:** fog in Icebreaker Passage, and Last Ice in the hall and the hold against its own steps from before (commit `6abb5c78`).

## What is left in Last Ice

`light-pipeline.ts` still works out how open each place is before it draws, because its materials need that and the distance for soft particles. WebGL 2 and low graphics have only the eye, film and edges there: no haze, beams or glow.

**Still to do:** exposure and the light of the horizon in `film.ts` come from the global `NOW` in `sky/` (AE-05B). The curves themselves are in [`tsl/`](../tsl/README.md). Imports against the layers are listed in [`tests/known.ts`](../tests/known.ts).

## Temporal reconstruction (PRG-13, DEV)

The AR-09 temporal sequence, clip reprojection (CPU reference and TSL node), and rigid motion history now live here. Existing consumers keep forwarding imports. The submission window is configurable (default two), and history eligibility still requires the exact preceding committed sample. The original consumer tests and native browser fixtures remain at their existing paths to guard the forwarding surface and GPU integration; engine tests exercise the reusable implementation directly.

This move does **not** enable temporal AA, jitter the live scene, allocate temporal history targets or change exposure, output transforms, WebGL 2 or gameplay. Native reprojection uses standard WebGPU depth and top-left UV; velocity is current minus previous UV. Static/rigid validity is not a disocclusion test. Sky, skinned or shader-deformed surfaces, fur, water and transparent particles must not be silently classified as static.

Next increments: depth/coverage rejection and neighborhood clipping in linear HDR, actual per-surface motion and reactive inputs, generation-scoped GPU history and isolated presentation jitter, then matched moving and stationary native screenshots. Coordinate those inputs with lighting, reflections, atmosphere, fur and performance owners. Keep photo mode native-resolution and gameplay blur opt-in only where it does not affect controls. No visual or hardware-performance claim follows from this source migration.

## Experimental native opaque GTAO

[`opaque-gtao.ts`](opaque-gtao.ts) reuses the AR-08 depth/normal pass and Three.js GTAO lighting context. The caller disposes consuming pipelines before the graph. Use only on actual native WebGPU; WebGL 2 remains unchanged. Full-resolution, no temporal jitter. Both depth/normal and lit passes exclude transparent draws; gameplay consumers must preserve opaque depth for transparent compositing and exclude mirrors and unsupported materials before activation. It is not a second final-picture pass or radiance transport solver. The existing AR-08 native browser witness exercises the shared graph, including direct-only and transparent-geometry negative controls. No gameplay or GPU-performance claim follows from the synthetic witness.

[`gtao-frame.ts`](gtao-frame.ts) is the opt-in frame integration: generate a standalone visibility texture, then draw into the caller's existing HDR target, with ordinary opaque/transparent depth ordering. Only opaque, depth-writing standard/physical materials without cutouts or custom masks participate; the renderer context and material visibility are restored in finally blocks. The caller draws reflections first. Native GTAO cost is included in the existing scene timing; separate timings and physical GPU cost remain unmeasured. No TAA or SSGI yet.

## Screen-space reflection intersection (PRG-04.03, DEV)

[`screen-reflection.ts`](screen-reflection.ts) provides a TSL geometric intersection for the picture pipeline. A view-space reflected ray is projected with the exact native projection; the caller provides resolved opaque view-depth in metres (zero for clear/invalid pixels). It requires a front-to-back crossing, refines it four times, rejects excessive depth separation and out-of-frustum samples, and fades confidence with edge distance, ray range and receiver roughness. At most 65 coarse depth reads and five refinement/confirmation reads; early exit on the first bracketed crossing. No allocation, capture, readback or renderer change. The shader comparison fixture uses analytic depth to test hits, sky misses and roughness; the settings tests reject unbounded work.

This is not yet a live SSR pass. A scene must explicitly supply the eligible receiver normal/roughness and bias, resolved opaque depth, linear radiance and a non-recursive composition before enabling it. The existing picture alpha is sky-light share in film mode, not a reflection mask. Do not treat depth-derived normals as valid for every material or add reflected beauty colour on top of existing specular light. PRG-03/13 retain ownership of indirect lighting and temporal validity; water retains its planar/coarse fallback. WebGL 2 remains unchanged in gameplay. Native and compatibility shader fixtures, runtime startup and hardware performance are not verified in this change's execution environment.
