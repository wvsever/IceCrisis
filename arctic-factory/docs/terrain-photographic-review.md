# AFR-07 — Terrain photographic review

DEV workstream within AF-PROD and AF-LOD; coordinate snow with AFR-05, vegetation with AFR-06 and coast with AFR-08. Follow [CPU-first production](cpu-cloud-improvement.md), [scene commands](../scenes/README.md) and [engine ownership](../../arctic-engine/docs/architecture.md).

## Baseline (2 January 2027, CET)

Pinned source: [01e98b0d3157df5b2ad52fc6856b3cc368484f9c](https://github.com/wvsever/IceCrisis/commit/01e98b0d3157df5b2ad52fc6856b3cc368484f9c). REF accepted a DEV software WebGPU capture of AF-LANDSCAPE-001, fjord-overview, clear-daylight: [request](https://github.com/wvsever/IceCrisis/blob/remote-factory/requests/afr07-terrain-baseline-20270102/factory-requests/rf-8e88be6d-391d-4c09-9c32-5bc03f7e611a.json), [response](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-8e88be6d-391d-4c09-9c32-5bc03f7e611a.json). At the time of writing its status is ACCEPTED; no original PNG has been retrieved or inspected. This is not a visual result.

The existing producer already implements drainage, glacial erosion, couloirs, variable strata, fault offsets, faceted rock, talus, snow masks and mixed-LOD border locking. The README documents quantitative comparisons with four Greenland DEM tiles and deliberately steep near-water relief. The generated geography is synthetic, not surveyed. No visual defect or photographic improvement is established by code inspection alone.

## Photographic references

Use these as visual reference links, not texture sources or input data. They do not grant asset redistribution rights. Record the particular photograph, photographer and view used for each actual comparison.

| Region | Reference | Inspect |
| --- | --- | --- |
| Norway | [Geirangerfjord](https://www.visitnorway.com/places-to-go/fjord-norway/the-geirangerfjord/) | Glacial valley cross-section, truncated spurs, steep walls and tributary valleys |
| Greenland | [Ilulissat Icefjord](https://visitgreenland.com/activities/ilulissat-icefjord/) | Ice-to-rock scale, waterline, glacier and icebergs |
| Iceland | [Stuðlagil canyon](https://www.visiticeland.com/article/studlagil-canyon/), [Snæfellsjökull](https://www.visiticeland.com/article/snaefellsjokull-national-park/) | Localized basalt jointing, volcanic silhouette and coastal rock; do not make all Arctic rock columnar |
| Svalbard | [Geology](https://www.visitsvalbard.com/en/about-svalbard/wildlife/geology), [glaciers](https://www.visitsvalbard.com/en/about-svalbard/wildlife/glaciers-and-ice-caves) | Bedded slopes, ice caps, valley glaciers and exposed rock |

## Matched review

Use the full producer profile for appearance, not fixture geometry. Start on CPU-only Linux from an exact revision with the overhead camera present (omit that case on the earlier pinned baseline), using the existing setup and capture runner:

```sh
cd arctic-factory/scenes
source ~/.local/share/arctic-factory/env.sh
CASES=fjord-overview:clear-daylight,fjord-bear:neutral-overcast,fjord-coast:neutral-overcast,fjord-ridge:clear-daylight,fjord-seam:neutral-overcast,fjord-glacier:clear-daylight,fjord-overhead:neutral-overcast
"$AF_BLENDER_PYTHON" review_landscape.py --out /tmp/afr07-before --scene AF-LANDSCAPE-001 --cases "$CASES" --size 1280x720 --samples 48
# Only after inspecting originals and making a scoped candidate change:
"$AF_BLENDER_PYTHON" review_landscape.py --out /tmp/afr07-after --before /tmp/afr07-before --scene AF-LANDSCAPE-001 --cases "$CASES" --size 1280x720 --samples 48 --allow-dirty
```

The existing camera IDs cover elevated overview, ground level, distant ridges, shoreline, glacier and a near tile join. The review-coverage increment adds `fjord-overhead` to the layout and REF allowlist. It is a near-nadir inspection camera (2.9° off vertical, avoiding a degenerate Y-up look-at), not an orthographic or exact nadir image. The original eight camera transforms are unchanged; older eight-camera revisions remain valid. Include `fjord-overhead:neutral-overcast` in matched comparisons only when both packages contain this camera. Actual rendering and clearance remain to be verified. For LOD transitions use matched distances and explicitly record the level selection in addition to fixed seam views. Inspect the original PNGs, not only the comparison sheet, and compare Cycles CPU with Cycles CPU and software WebGPU with software WebGPU. Keep exact render settings, actual backend, source revision, seed, camera, lighting and SHA-256 receipts; do not use AI-enhanced imagery.

## Candidate correction order (subject to baseline)

1. Silhouette and large-scale relief: identify repetitive horns, evenly spaced spurs or unnatural ridge profiles in the originals. Prefer targeted high-ground corrections and render-only detail rather than global height changes.
2. Mid-scale rock: inspect whether bedding, fracture orientation and talus match the selected lithology. Vary geology spatially, not by adding uncorrelated noise; coordinate material scale with AF-MAT.
3. Near ground: inspect rock size distribution, snow-to-rock transitions and waterline continuity. Preserve anchors, channel and settlement clearances. Coordinate with AFR-05/06/08.
4. LOD: inspect mixed levels and temporal transitions; retain the shared borders, deterministic masks and measured geometric errors. Runtime streaming remains Arctic Engine responsibility.

Only implement defects evidenced by the original baseline. Keep game-owned collision and course geometry unchanged; do not silently regenerate pinned game packages. For producer geometry changes verify determinism, finite vertices/normals, mixed-LOD seam closure, anchor/clearance invariants and GLB validation using the existing producer tests. Rebuild AF-LANDSCAPE-002 and -005 if foreshore relief changes, as specified by the producer README. Run affected local checks before merging; fixture success is not photographic evidence.

## First original baseline and candidate (2 January 2027)

The original 1920×1080 software WebGPU fjord overview was retrieved from [run 53218834491](https://github.com/wvsever/IceCrisis/actions/runs/53218834491), artifact 18434115371. ZIP SHA-256 `003e8813cd8e3236e8b20719ac173d9ca776f8fda9ce47b38b61b3716d452d13`; PNG SHA-256 `7d27e946f6057aaa7109258a8fc3ddb86d9d3754ac8629180d74bb46b68a6fe7`. Both digests independently matched, and the original was opened and inspected. Source and camera are the pinned baseline above; no image processing or enhancement was applied.

The silhouette and large glacial trough are convincing from this viewpoint. The most visible terrain concern is that the rock on both walls is predominantly the same grey with fine detail repeated over much larger formations; lithological boundaries are difficult to distinguish. Geological context: [GEUS Greenland Map Series 4, fig. 14 (Bredefjord)](https://cdn1.gopublic.dk/geusold/media/13277/map4_p1-32.pdf#page=26) describes pale granite cutting darker sedimentary rocks; [Norwegian Polar Institute Kongsfjorden](https://cruise-handbook.npolar.no/en/kongsfjorden/geology-and-landscape.html) identifies contrasting bedrock and formations. These are source descriptions and photographic captions, not an assertion that the reference photograph pixels were inspected; the GEUS PDF screenshot could not be opened. No surveyed correspondence is claimed.

The first candidate strengthens bounded, low-saturation formation-scale linear RGB variation in the existing rock shader, using the existing 2800 m and 560 m fields and a small bedding contribution. Talus retains 40% of formation contrast; placed rock retains the former tint. No new texture reads, changes to authoritative height, collision, snow masks, LODs, or scene geometry. The synthetic lithological palette is an artistic estimate, not measured spectral reflectance. The same expression passed all three lightweight arithmetic regression tests on Node 22.16.0 (the two local test/module Git blob hashes matched the branch blobs). These check endpoint range and contrast, continuous monotonic transitions, bedding response and reduced talus contrast. This does not establish GPU execution.

Next comparison: exact candidate revision with the original `fjord-overview:clear-daylight` at 1920×1080 software WebGPU, then ridge, shoreline and overhead views. Verify original PNG and inspect coherence, local contrast and no excessive colour patches; reject or tune if worse. No after-render or photographic improvement is claimed yet.


## Integrated runtime witness and overhead coverage (2 January 2027)

PR [#1322](https://github.com/wvsever/IceCrisis/pull/1322) merged after [CI run 53262951342](https://github.com/wvsever/IceCrisis/actions/runs/53262951342) passed producer, contracts/scenes and software WebGPU jobs. The runtime archive 18451168472 contains three original 960×540 synthetic fixture PNGs at exact PR head `71e0b8e5dec8e241e2dac6f52b2900418a4bf7cc`. All three were opened and their SHA-256 digests independently matched the capture manifest:

| View | PNG SHA-256 |
| --- | --- |
| Overview / overcast | `b83156a6b4614467f723620690b8e25064a71fd10afe9d559e629411e088b355` |
| Waterline / clear | `40ec874574b3ec13a16b5a75f381f508bc66a82c5074c6a433990e21d6ec3b45` |
| Glacier / golden hour | `52b17044d2e52a211154a58fbb08ae612f4eebe50887faf6d90ca76c48b85bfc` |

The fixture's coarse geometry and synthetic maps show repetitive diagonal bands. They are not equivalent to the full landscape and must not be used to infer a full-scene regression or improvement. The full-resolution exact-parent [control request](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-d1539589-7be6-4f20-a614-f7244f8e009a.json) was rejected with DAILY_REQUEST_LIMIT. No duplicate request or quota change was made; preserve the earlier original and wait for an available bounded capture route before drawing further artistic conclusions.

This increment adds the previously omitted overhead view to the existing manual full-scene visual matrix and the existing synthetic runtime fixture capture/receipt regression. The fixture camera is 1450 m above sea level, within its own 1500 m extent; the full camera remains 1950 m. The existing views and timeouts are retained. The capture verifier receives the same expanded case list as the capture command. No additional job, workflow, REF request, geometry or material modification is introduced. One extra view per existing fixture run, and one per selected profile in the manually triggered full-scene run, will consume some additional compute; the actual cost is not measured. The new overhead runtime case has not yet been executed.

## Targeted full-resolution comparison (2 January 2027)

[PR #1350](https://github.com/wvsever/IceCrisis/pull/1350) merged; [run 53269217806](https://github.com/wvsever/IceCrisis/actions/runs/53269217806) passed all four synthetic WebGPU cases. All four PNG and receipt SHA-256 digests independently matched the manifest. Original overhead PNG from artifact 18453139472, 960×540, SHA-256 `3145d9e99682e694247e7cd26ea65c9b47d0e5d1299a7fae291fcdb135e67ec5` (inspected), exact head `fc47fecbfe500091ccf3c9c87adaaa47fb4e1539`. Its snow and rock show diagonal stripes. The fixture's syntheticMaterials function explicitly writes diagonal sine-wave albedo and normal maps; this is a confounding test pattern, not evidence that the full producer has the same defect. Preserve the fixture rather than concealing the pattern. No new terrain or shader modification was made.

For an isolated #1322 comparison, the [exact parent-to-candidate diff](https://github.com/wvsever/IceCrisis/compare/a13c2ac21df96e1d50d2b3daa40b108bac4392d1...71e0b8e5dec8e241e2dac6f52b2900418a4bf7cc) changes only the rock shader, helper, tests and review notes. Both SHAs are ancestors of main at the time of this review. The existing manual [Arctic Factory visual capture](https://github.com/wvsever/IceCrisis/actions/workflows/arctic-factory-visual.yml) workflow supports a pinned main-ancestor SHA and a single camera; dispatch from main once per row:

| View | commit | camera | lighting | size |
| --- | --- | --- | --- | --- |
| Before | `a13c2ac21df96e1d50d2b3daa40b108bac4392d1` | fjord-overview | clear-daylight | 1920x1080 |
| After | `71e0b8e5dec8e241e2dac6f52b2900418a4bf7cc` | fjord-overview | clear-daylight | 1920x1080 |

This selects one original full-quality WebGPU PNG per run instead of 27. The existing manual defaults remain all cameras and all lighting profiles; the camera inventory comes from the actual checked-out layout, so historical eight-camera revisions still work. An unknown camera or non-main pinned commit fails before the full build. The capture and final receipt verifier use the same validated camera list. Seven local jq selection checks passed (all, single, unknown, empty, duplicate, malformed and legacy inventories); workflow execution is unverified. This does not change REF quotas or automatically dispatch work. Manual dispatch is unavailable through the current connector; matched full images are still missing. No speed or visual improvement is claimed.

## Terrain LOD error correction (2 January 2027)

[PR #1408](https://github.com/wvsever/IceCrisis/pull/1408) merged; its [Arctic Factory CI](https://github.com/wvsever/IceCrisis/actions/runs/53293137708), Arctic Engine and large-file checks passed. The manual full capture has not been dispatched through the connector; no new matched full-scene images were retrieved.

An independently reproducible numerical defect was found in the terrain LOD error measurement: both its pattern-search pruning bound and its exact triangle search previously included other tiles. For a 10 m peak removed from a flat tile next to a rising slope, the previous algorithm reported 2.941742 m (nearest adjacent slope) instead of 10 m (owning tile). The corrected terrain call limits both searches to the owning tile, and the fixture regression measures emitted terrain triangles by tile rather than as one union. The glacier retains the existing shared-surface route because front shells may overlap tiles. No mesh generation, borders, normals, texture, masks, cameras, thresholds, or game geometry are modified. Only new terrain error metadata may increase; runtime selection may therefore retain a finer tile where appropriate. Existing accepted asset revisions are unchanged.

The numerical counterexample was executed locally using the relevant GridLod methods and distance routines extracted from the implementation, with a brute-force triangle oracle: 2.941742 m shared versus 10.000000 m tile-local. This is a reduced numerical witness, not a complete canonical Blender producer run. The added repository regression, emitted-fixture assertions and integration checks must run in CI. No native GPU performance or photographic improvement is claimed; measure the effect in matched LOD-transition views once full captures are available.

## Lens-aware terrain detail for photographic review (2 January 2027)

[PR #1433](https://github.com/wvsever/IceCrisis/pull/1433) merged after [Arctic Factory CI 53302956684](https://github.com/wvsever/IceCrisis/actions/runs/53302956684) and large-file checks succeeded. Inspection of the actual producer fixture artifact 18470565467 found 144 terrain tiles. Its composed distance policies use the layout reference of 1080 pixels at 50 degrees and 2.5 pixels maximum error. At 1080p the 25-degree ridge lens magnifies the same world-space error by tan(25°)/tan(12.5°) = 2.1034 relative to the reference. This is a geometric projection issue, not evidence that the full landscape has visible popping.

The isolated Factory runtime now applies a 2.5-pixel review ceiling to distance-policy AF-TERRAIN-001 instances using the actual camera FOV and viewport height times DPR. It selects a finer level only if needed, never a coarser one than the descriptor, and records the originally selected level and whether the review refined it. Fixed policies, policy-free selection, other assets, game adapter, meshes, collision and existing revisions are unchanged. The ceiling is an estimated projected vertex-to-surface error, not a strict image-space bound. Rendering more triangles may cost software-WebGPU time; actual costs and photographic impact need matched full captures. No new full-resolution pair is available through the current connector.

All five focused Node 22.16.0 tests passed locally, with the local module and test Git blob hashes matching the branch. They cover reference view, telephoto refinement, increased physical viewport height, no coarsening beyond the descriptor and unchanged fixed/policy-free/non-terrain selections. Integrated browser execution remains to be verified.

## Verify lens-aware refinement with faithful fixture triangle errors (2 January 2027)

[PR #1460](https://github.com/wvsever/IceCrisis/pull/1460) merged; its final exact-head [CI run 53321070987](https://github.com/wvsever/IceCrisis/actions/runs/53321070987) passed. Downloaded runtime artifact 18474418093 at `88af7ccf925580c77e5c0f997088f52d585900b6`; independently verified all four original PNG and receipt SHA-256 digests against the manifest. The WebGPU receipts show refinement on 11/16 overview tiles, 12/16 waterline tiles, 8/16 glacier-view tiles and 9/16 overhead tiles. Every selected terrain tile is LOD0, with zero measured simplification error, and no selected level coarser than its descriptor. These coarse synthetic grids are not representative of full-quality geometry or its cost. Original overhead PNG SHA-256 `ed14c24388f4de2a6775e04255da3e507d26a7bc71e85b63c059bec2ce1fdc99`.

The runtime fixture previously estimated each coarse cell's vertical deviation from a bilinear patch, although its GLB contains two planar triangles with the b-c diagonal. A bilinear saddle with corner heights 0,10,10,0 has a centre height of 5 m; the actual coarse triangle edge is at 10 m. Thus the old estimate can report zero instead of a 5 m vertical deviation. The fixture now evaluates the actual emitted coarse triangle at each fine-grid vertex, including the boundary; the result is a conservative vertical upper bound on nearest-triangle vertex distance, not the canonical producer's exact Euclidean measurement. This changes fixture error metadata only. The canonical producer, game packages, geometry, masks, cameras, thresholds and existing revisions are unchanged.

Five focused Node 22.16.0 tests passed locally (both halves and diagonal, saddle, planar grid, changed coarse boundary, invalid subdivisions); module and test Git blob hashes matched the branch exactly. Full fixture package generation and WebGPU CI still need to run against this change. No new full-resolution matched images or visual improvement claim.

## Cliff bedding texture filtering (2 January 2027)

[PR #1505](https://github.com/wvsever/IceCrisis/pull/1505) merged after [CI run 53327079144](https://github.com/wvsever/IceCrisis/actions/runs/53327079144) passed the canonical producer, contracts and software WebGPU jobs. Runtime artifact 18476749833 at exact head `30e85f651ff4e22569d88a04d2f118cfd93b933b` was downloaded; all four original PNG and receipt SHA-256 digests matched their manifest. Refinement counts remained 11, 12, 8 and 9 out of 16 tiles (overview, waterline, glacier, overhead); all selected terrain LOD0. Mixed-LOD photographic coverage therefore remains limited.

The broad cliff bedding texture uses a two-dimensional UV, with the second coordinate equal to world Z / 21000. Its explicit sample gradients supplied zero for this second coordinate, even when the pixel footprint traversed the fjord axis. For a Z-only displacement of 210 m, the true linear footprint is (0, 0.01) rather than (0, 0). Supply both components of the analytic gradient to the first bedding sample; retain the constant second coordinate of the narrower second sample. The slow noise warp is held constant over each footprint as before; this is not the complete warped-map derivative. Coordinate mapping, texture sample count, palette, other material terms, geometry and LOD selection are unchanged. The shared rock material may also be used for placed rocks. Correct gradients should reduce undersampling of distant bedding in grazing views, but this is an isolated filtering correction, not a measured improvement in image quality or rendering time.

Six focused Node 22.16.0 tests passed locally, including three new tests for positive/negative Z footprints, finite differences of both UV components at fixed warp, and unchanged position/warp mapping. The module and test Git blob hashes matched the branch (15b2bffc27e03b5c25f0a160088196428d300a60 and 7a854be7de68cf35f2ea4493ad4e5f2138a52cbf). Shader compilation and full-resolution matched photographic review remain outstanding. No new REF request or quota change was made.
