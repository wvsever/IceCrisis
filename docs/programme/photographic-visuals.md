# Photographic visuals for the games on foot

Owner direction, 31 December 2026: "It's all development phase for the moment. I have no release plans. I want photographic visuals that make full use of WebGPU and the Artic Factory. No limits. Update all the plans."

This is the plan for the look of [Last Bear Standing](../../games/last-bear-standing/README.md) and [Arctic Rescue](../../games/arctic-rescue/README.md). It is a plan: nothing below is built unless the first table says so.

## Goal
A picture from the game camera, during play, that someone takes for a photograph or a nature film. Not a beautiful still that the game cannot show.

- There is no ceiling on effects, detail, memory or download size while the games are in development. WebGPU decides what is possible; nothing is left out because WebGL 2 or an old laptop cannot do it. Those get a simpler picture.
- Speed is measured, not assumed. The full picture must stay playable on a real graphics card; quality levels come after the best picture, not before it.
- Three things stay as they are: the server decides what is ice and who is where; cracks, edges and gaps stay readable in every weather; and we say honestly what was drawn on which graphics.

## Where we are

| Part | Today | Why it does not look like a photograph |
|---|---|---|
| Bear | Approved model. Fur shells on every bear | No strands |
| Ice | Floes on the server's shapes with drawn snow, old ice, broken edges and hummocks; everything lies in the swell | Little real relief, little light that travels through the ice |
| Water | Its own wave picture, a mirror image of the scene, the edge of the ice known to the water, and rings from bears and splashes where the card can compute them | No spectrum of waves, little visible under water |
| Sky and light | Sky with clouds of Ice Race, one shadow map | Clouds without volume, little contact shadow, no light bounced from snow |
| Weather | Haze, falling snow, snow that streams over the ice in wind | It does not settle |
| Land | Mountains, glacier, icebergs and drift ice made in code; a coast and a station in Arctic Rescue. A development build can have an Arctic Factory landscape instead | Rock and snow far away have little detail |
| Traces | Drops and foam, tracks of every bear in the snow, movement of the water behind swimmers | Tracks fade by a timer, not by snow that settles in them |
| Cub | The approved bear, smaller | Wrong proportions, no coat of a cub |

## What we build on
Check main and the open pull requests again before each package. "On main" means that the code exists, not that it works in these games, and not even that Arctic Leap shows it to players: its strand ribbons, fur dynamics on the graphics card, FFT ocean, ambient occlusion, temporal reprojection, spindrift and GPU culling are [built but not in play](inventory.md#built-but-not-in-play).

| Source | On main | Use here |
|---|---|---|
| Arctic Leap advanced rendering, AR-01 to AR-12 | Compute foundation, strand ribbons skinned on the GPU, fur dynamics, fibre light, spectral ocean (FFT), volumetric overcast, sun transmittance, sea mist, soft shadows, rough reflections, wet and powder snow, GPU snowfall and bursts, motion vectors and temporal lifecycle, GPU culling, GPU timestamps | The [engine workstreams](README.md) move what is general. Do not write a second one |
| Arctic Factory | Producers for fjord terrain, rock, glacier, sea ice, shore, structures and PBR surfaces with levels of detail; WebGPU runtime with physical light, cascaded shadows, planar water, AgX; a panorama tool | Land, shore, shelters, ice surfaces, distant pictures |
| [#883](https://github.com/wvsever/IceCrisis/pull/883), merged on 31 December 2026 | Ice Race: water with its own wave picture (`water.ts`, `water-waves.ts`), a mirror image of the scene (`mirror.ts`), a sky with clouds, weathered old ice (`frozen.ts`), glacier, mountains, houses, ships, animals. Factory: fractured glacier front, seven shapes of iceberg and growler, four patches of brash, floes with ridges and a foot under water, a foreshore with worn rock, snowed-in houses, ships and harbour parts | The sky is already in both games. Mirror, waves and old ice are the first things to bring over; they are made for the course of Ice Race and need a general form. Factory bergs, brash, glacier and foreshore fill the landscape |

## The picture we want
1. **Light first.** Physical sun and sky in lux with exposure in EV, AgX, low Arctic sun by default. Clear, golden hour, overcast, whiteout and night with aurora as light states that the weather of the match moves between.
2. **Snow and ice.** Sastrugi, wind crust, powder that glitters, wet rims, brine channels and layers in broken edges, blue where light has a long way through the ice. Light travels through thin edges.
3. **Water.** A spectrum of waves instead of one noise; reflections of ice, bears and land; the foot of the floe visible below the surface; slush, grease ice and foam where ice meets sea; wakes of swimmers.
4. **Bears.** Strand fur near the camera for every bear, shells further off; wet clumped fur after a swim, drops, a shake; snow on the back in a storm; breath; paws that sink in and leave prints.
5. **Place.** A real landscape around the arena: fjord walls, a glacier front, bergs of the right size, drift ice far out.
6. **Air.** Volumetric cloud and snow haze that catches the sun, spindrift streaming over the ice, crystals in clear cold.
7. **Lens.** Temporal anti-aliasing at full resolution, ambient occlusion and one bounce of light, a little bloom and grain, motion blur and depth of field only in replays, menu and photo mode, never while someone has to judge a jump.

## Using the Arctic Factory
The owner allows Factory content in development builds of all 3D games. How:

- Build from an exact commit with the Factory's own commands; the game package names the asset, revision and SHA-256 of every file it takes. Generated files stay out of Git; exceptions go through the lossless transfer in the root AGENTS.md.
- The release guard refuses any mention of the Factory in the code of `games/`. A development build is the one exception: marked, in `dist-development/`, with every file checked by hash. [How to make one](../../games/common/README.md#landscape-of-a-development-build).
- The Factory runtime is read, not copied: what games need from its materials, light and level-of-detail code goes to the [Arctic Engine](../../arctic-engine/docs/architecture.md) once. No second engine.
- **Scenery never pretends to be ground.** Bears stand only on ice that the server knows. Factory sea ice inside or near the play area is used as surface and edge detail on the server's shapes, not as extra floes. Drift ice as scenery begins where no bear can swim to, and looks different: brash, ridges, bergs.

| Needed asset | Factory ID or category | For |
|---|---|---|
| Fjord walls and mountains around the arena | AF-LANDSCAPE-001, new compositions for each game | both |
| Glacier front that calves in the distance | AF-GLACIER-001 | both |
| Bergs, at least eight, with waterline | AF-SEAICE-001 has `iceberg_14` to `_16`, `growler_17` to `_20` and brash `raft_21` to `_24`; more shapes in AF-05 | both |
| Snow, sea ice, broken edge, wet rim, slush surfaces | AF-MATERIAL-001 and new recipes | both |
| Ridge and edge kits that follow any floe outline | AF-06 | both |
| Rocky shore with snow, the safe place | Start from the foreshore of AF-TERRAIN-001; own shape in AF-08 | Arctic Rescue |
| Snow shelter and ice hollow | AF-09 | Arctic Rescue |
| Remains of an expedition camp as a landmark | AF-10 | Arctic Rescue |
| Drift field and pressure ridges far out | AF-SEAICE-001 | both |
| Light recipes for the five light states | AF-12 | both |

The cub is not a Factory asset: the Factory makes no characters. It is made with the 3D Factory of Arctic Leap, in its development lane.

## Packages
Each is one or more small pull requests with before and after pictures from the same camera and tick.

| ID | Package | Done when | Needs |
|---|---|---|---|
| V0 | Factory route: development build switch, guard with tests, manifest with hashes, loader adapter | One berg from the Factory stands in both games in a development build, and a release build refuses it | - |
| VA | Repair what is wrong now: P1 to P7 of the [findings](review-findings.md), the vein pattern, readable cracks, a storm that is one | The faults named there are gone in matched pictures | - |
| V1 | Baseline: fixed cameras and ticks for both games, pictures and GPU time on a real card | A table that every later package adds to | - |
| V2 | Light: physical exposure, AgX, cascaded shadows, light states, environment from the same sky | Snow keeps its texture in full sun, and shadow has blue sky light in it | V1 |
| V3 | Ice: surfaces and edges from Factory recipes on the server's shapes, displacement, light through ice, cracks as real relief | A floe fills the picture at two metres and holds up; the browser check that drawn ice is the ice of the rules still passes | V0, V2 |
| V4 | Water: spectral waves, reflection, refraction, rim ice, wakes. The sea that lifts floes and swimmers stays the same function for picture and pose | No visible repeat, bears and ice mirrored, foot of the floe visible | V2, AR-05, mirror and waves of Ice Race |
| V5 | Bears: strands, shells and dynamics for all bears, wet and snowy coat, breath, better blends, feet on the ice | Eight bears with fur on one screen, no smooth bear nearer than 25 m | V1, AR-02/03/04/11 |
| V6 | Land: composed landscape for each game with levels of detail, distant pictures only beyond real geometry | No copy recognisable, right scale beside a bear | V0, V2 |
| V7 | Weather: volumetric cloud and haze, GPU snowfall, spindrift, snow that settles, footprints and slide marks | The storm of Arctic Rescue feels dangerous, and every crack is still seen in time | V2, AR-06/07/10 |
| V8 | Image: temporal anti-aliasing, ambient occlusion, bounced light, bloom, grain | No crawling edges on ice and fur, no ghosts behind bears | V2 to V5, AR-08/09 |
| V9 | Cub: own model, rig, coat and movement | Approved by the owner from pictures | 3D Factory |
| V10 | Speed: GPU culling, levels of detail, compressed textures, async pipelines, quality levels made from the best picture | Measured on integrated and discrete cards; the targets are set from V1 numbers | all |
| V11 | Photo mode and replay camera | Free camera, light and lens on a stopped match, full-size PNG | V8 |

State on 31 December 2026: V0 is built, with the whole landscape instead of one berg. VA is built but for the points left in the findings. The water already mirrors the scene and answers to bears, a first part of V4, and each game has its place in AF-LANDSCAPE-001, a first part of V6. All of it was seen only in software WebGPU: what it costs on a graphics card is not known. The landscape casts and receives no shadows beyond the play area, and its level of detail does not follow the player.

Order: VA first, then V0 and V1. The quickest gain from the Factory is the four finished fjord pictures as a horizon: they come with V0 and give way to real land in V6. Then V2, then V3, V4 and V6 side by side, V5 and V9 beside them. V7 and V8 follow; V10 runs through all of them; V11 last.

## Who decides whether it is good
- Every package shows original full-size PNGs: same seed, tick, camera, light and backend, before and after, with commit and hash.
- Fixed cases: open floe in sun, bear at two metres, eight bears together, bear leaving the water, crack about to break, storm, golden hour, night, shore with cub, menu.
- The test is a comparison with real photographs of the same subject. They are looked at, never copied into the repository or used as texture, unless their licence allows it and is recorded.
- Pictures from software WebGPU show faults in shape and light. Speed and the final look are judged on a real graphics card.
- An agent can say that a picture has a fault. Only the owner says that it is good.
