# land

Used by Ice Race, Bear Left Rally, Last Bear Standing and Arctic Rescue.

- [`rocks.ts`](rocks.ts): the surfaces of rock and of basalt, boulders, basalt columns.
- [`mountain.ts`](mountain.ts): mountains far away.
- [`tracks.ts`](tracks.ts), [`track-tiles.ts`](track-tiles.ts): `Tracks`, for the grooves of skis and runners and the marks of belts in land that stays where it is. They keep their depth and their thrown-up edges, in a fine picture where the game wants one and a coarse one for all land. Used by Ice Race. Paws on ice that drifts are in [`ice/prints.ts`](../ice/prints.ts).

- [`snow-ground.ts`](snow-ground.ts): `SnowGround`, snowy ground with the tracks that vehicles leave in it, fine near the camera and whole up to the sea around it. With [`snow-land.ts`](snow-land.ts) (what a game tells it: heights, the road, bare ice, wind), [`snow-lay.ts`](snow-lay.ts), [`snow-shape.ts`](snow-shape.ts), [`snow-surface.ts`](snow-surface.ts) and [`snow-wind.ts`](snow-wind.ts), which tells [`Powder`](../effects/powder.ts) where the ground is. It came from Ice Race. Used by Ice Race and Bear Left Rally.

- [`landscape.ts`](landscape.ts): puts a landscape from outside around a game, up to the horizon, with the sea that reaches it. The game passes in the function that opens the package. Used by Last Bear Standing, Arctic Rescue, Bear Left Rally, Charge Rage, Ice Race and Last Ice in their development builds. `far`, `simple`, `follow`, `shade` and `late` make it cheaper: see `LandscapeOptions`.
- [`backdrop.ts`](backdrop.ts): `Backdrop`, draws far land into a cube once and wears that picture on its coarse shape. For land that no camera comes near; Charge Rage, Ice Race, Last Ice and both games on foot use it. In software the picture of Last Bear Standing with its fjord went from 35.7 to 2.5 seconds at 640 x 360, as the water mirrors the land and its material was drawn twice. `lit` dims it under a storm. `turn` stands the land another way round under the same sun, `finish` lays a game's own haze over it, and `towards` gives the picture in a direction, for water that mirrors it or a game that wears it its own way.
- [`passing-land.ts`](passing-land.ts): land that is worked out in full only close by. `NearLand` cuts wide land into squares of 40 m and draws those around the eye with their own material; all land behind them wears a picture. That picture is the one of a `Backdrop`, for a game in one place such as Arctic Rescue, or a `PassingPicture`, which paints the next one a little with each frame from a place ahead, for Bear Left Rally. A mirror sees only the picture.

**Still to do:** Imports against the layers are listed in [`tests/known.ts`](../tests/known.ts).

## PRG-11: hierarchical terrain streaming (DEV, first slice)

[`terrain-residency.ts`](terrain-residency.ts) plans a bounded view-dependent hierarchy, requests asynchronous resources through an injected loader, and retains the parent until every child in a replacement cover is resident. It limits resident/in-flight tile count and concurrent loads, reports missing roots and failed loads, aborts obsolete work, and disposes resources returned after cancellation. The caller supplies projected geometric error and subtracts a double-precision world origin with `terrainLocalPosition` before GPU upload. No rendering backend, network, gameplay or Factory import is introduced.

This is not yet a streaming landscape renderer. The existing landscape adapter selects LOD once and the verified package loader reads all runtime files before decoding. Neither is silently replaced. The new controller is not yet called by games.

Integration sequence:

1. AF-ARCH/AF-LOD: derive a hierarchical index from the existing immutable descriptor closure: tile ID, parent/children, bounds, measured geometric error, shared boundary/normal samples, local origin, exact file/revision/hash and byte length. Prefer individually fetchable existing GLB derivatives; only the Factory produces geological heightfields, meshes, masks and material recipes. Validate complete child footprint coverage, edge consistency and decreasing errors offline.
2. AE-09 / Factory package adapter: split metadata/closure verification from on-demand verified local file retrieval, preserving stage isolation, same-origin paths, file size/hash checks and GLB inspection. Supply the controller with independently disposable decoded resources. Do not fetch live geography or infer authority from a missing file. Account for shared textures separately.
3. Land rendering: integrate into the existing landscape path used by both games on foot, select by nearest active eye and actual viewport/FOV, maintain one complete cover, synchronize mesh attachment/removal in a frame, and qualify adjacent mixed-LOD borders (stitching or geomorphs). Add hysteresis, velocity-aware prefetch, measured CPU/GPU byte budgets and device-loss reconstruction. Tile-count limits are not VRAM limits. Keep original coarse scenery until root readiness; never change authoritative collision.
4. PRG-02: pass visible tile bounds and geometric errors through game-owned frame inputs for GPU culling and indirect submission; no scene-layer cross-import. PRG-06 supplies snow/rock/ice surface recipes and displacement; PRG-07 supplies atmosphere, weather and distant haze. The same renderer handles static fallback geometry on WebGL 2.
5. Evaluate clipmap rings for dense near-field heightmaps, sparse quadtree tiles for mountains and cliffs, and texture-page residency/virtual texturing only when the package and GPU budgets support them. Retain mesh tiles for overhangs and glacial fronts that heightfields cannot represent. Preserve licensed source provenance; no new landscape generator in the runtime.
6. Start the existing landscape consumers and capture matched native-WebGPU fly-throughs (near tile join, coast, fjord, ridge, abrupt camera movement). Check holes, cracks, normal discontinuities, photographic detail, frame time, peak bytes, loading latency, and request churn. Evaluate integration with the existing Bear Left Rally landscape route as well; future settlement worlds are not yet consumers.

No game integration, GPU performance, native-WebGPU frame or photographic qualification is claimed for this first slice.
