# Rendering and assets

The shared programme is [photographic visuals](../../../docs/programme/photographic-visuals.md); this page holds what is special to this game. The [root policy](../../../AGENTS.md#mandatory-webgpu-first-policy-for-all-3d-games) applies: native WebGPU first, one `WebGPURenderer`, TSL. WebGL 2 stays playable and may look simpler.

## The picture
- **The way home:** from an open drift field, past two shelters, to a rocky shore under a fjord wall. The shore is seen from the start as a far landmark and grows.
- **Fifteen minutes of weather:** still cold light during the search, haze, the first squall, a break in the clouds, then the storm. In the whiteout the route, the cub, teammates and cracks stay readable by contrast, contours and sound.
- **Hero moments:** the first sight of the cub against the light, calming it nose to nose, the pull out of the water, shelter in a hollow of blue ice, everyone on the shore.
- **The cub:** has its own model since 1 January 2027, `polar-bear-young` of the 3D Factory: round head, short legs, soft coat. It waits, walks and runs in its own way; its fear is still to be made (package V9).

## Rules for the picture
- It only reads the state of the server. Losing the graphics never changes a match; the page reloads and returns to the same bear.
- Every piece of ice that looks as if a bear could stand on it within reach is ice of the server, with the same outline. The browser check compares them.
- Cracks, edges and gaps are seen in time in every light, weather and quality level. Pretty weather gives way to that, not the other way round.
- Bears are told apart by name and sign, not by dyed fur.
- A forced WebGPU run fails when it falls back.

## Assets
- [Arctic Factory](../../../arctic-factory/README.md): land, glacier, bergs, shore, shelters, camp, drift field, surfaces and light, in development builds, at exact revisions with hashes. The list is in the shared plan.
- [Registered models](../../arctic-leap/docs/owner-approved-models.md) of Arctic Leap are read unchanged. Better revisions of the bear from its development lane may be tried in a development build under their own name and hash.
- Outside photographs are for comparison only.

## Pictures to take
Briefing, search, first sight of the cub, escort, help over the water, cracked floe, swimming, shelter, whiteout, shore, result, WebGL 2, return after loss. Each with commit, seed, tick, camera, light, backend, adapter, model hashes and the SHA-256 of the original PNG.

## As implemented
![Five moments before and after](before-after.jpg)

The same match, tick and camera in main (left) and in commit 54103e11 (right), native WebGPU on a software adapter, 1920x1080, made smaller here.

`WebGPURenderer` from Ice Race, TSL materials in `arctic-engine/client`, models read unchanged from Arctic Leap. The shore with the rescue station, the glacier, the mountains, the icebergs and the drift ice are made in code in [`src/view`](../src/view/README.md). On WebGPU the last pass of Ice Race adds contact shadows, glare and the colours of film; its rays stay off, as they follow another sun. Cracks, shapes and sinking follow the ticks of the server. The pictures of the browser check come with `record.json`. `node e2e/views.mjs` draws the same moments from the same places to compare, and with `--frames=300` it times them. Not there yet: quality settings by hand, neutral inspection light, and the full list of capture cases above.

Models as read at build time (SHA-256):

- `polar-bear-cub.glb` d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a
- `iceberg.glb` 0059caf64ace60e5cbd298e0a176985e6bd4a38254ed04f30349665048dd9f11
- `arctic-fish.glb` 41d83920da183074a540d5ffd44fce6d8c1afbad4029aba946800c132aced729
