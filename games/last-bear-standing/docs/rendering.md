# Rendering and assets

The shared programme is [photographic visuals](../../../docs/programme/photographic-visuals.md); this page holds what is special to this game. The [root policy](../../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games) applies: native WebGPU first, one `WebGPURenderer`, TSL. WebGL 2 stays playable and may look simpler.

## The picture
- **Arena:** a sheltered bay in front of a glacier. Fjord walls stand on both sides, open sea with drift ice behind. All eight starts see an equally readable field; the landscape gives no start an advantage.
- **Five minutes, one story:** clear low sun at the start, cloud from the glacier in the second minute, wind and spindrift in the third, snow and dusk in the fourth, sudden death in the last blue light with the glow of the sun behind the cloud.
- **Hero moments:** a floe that breaks into two halves with real broken faces, a bear that lands and slides in powder, eight bears on the last ice, a tired bear going under without gore.
- **Break-up:** cracks open as dark water with depth, crumbs fall, slush closes the gap. Shapes, times and pieces stay those of the server.

## Rules for the picture
- It only reads the state of the server. Losing the graphics never changes a match; the page reloads and returns to the same bear.
- Every piece of ice that looks as if a bear could stand on it within reach is ice of the server, with the same outline. The browser check compares them.
- Cracks, edges and gaps are seen in time in every light, weather and quality level. Pretty weather gives way to that, not the other way round.
- Bears are told apart by name and sign, not by dyed fur.
- A forced WebGPU run fails when it falls back.

## Assets
- [Arctic Factory](../../../arctic-factory/README.md): land, glacier, bergs, drift field, surfaces and light, in development builds, at exact revisions with hashes. The list is in the shared plan.
- [Registered models](../../arctic-leap/docs/owner-approved-models.md) of Arctic Leap are read unchanged. Better revisions of the bear from its development lane may be tried in a development build under their own name and hash.
- Outside photographs are for comparison only.

## Pictures to take
Lobby, first arena, cracked floe, moment of the break, jump and landing, swimming, storm, watching, last bear, WebGL 2, return after loss. Each with commit, seed, tick, camera, light, backend, adapter, model hashes and the SHA-256 of the original PNG.

## As implemented
`WebGPURenderer` from Ice Race, TSL materials in `arctic-engine/client`, models read unchanged from Arctic Leap. What lies around the arena (fjord, glacier, icebergs, drift ice) is made in code in [`src/view`](../src/view/README.md), partly from the mountains and ice of Ice Race; the prerendered pictures of Arctic Leap are not used, as their light belongs to another sun. Cracks, shapes and sinking follow the ticks of the server. The pictures of the browser check come with `record.json`. Not there yet: reflections, quality settings by hand, neutral inspection light, and the full list of capture cases above.

Models as read at build time (SHA-256):

- `polar-bear-cub.glb` d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a
- `iceberg.glb` 0059caf64ace60e5cbd298e0a176985e6bd4a38254ed04f30349665048dd9f11
- `arctic-fish.glb` 41d83920da183074a540d5ffd44fce6d8c1afbad4029aba946800c132aced729
