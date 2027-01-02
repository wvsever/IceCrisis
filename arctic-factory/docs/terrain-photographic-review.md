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

Current result: baseline admitted, review protocol documented, no terrain algorithm or runtime code changed, no screenshots inspected, no regression or performance result claimed. The next implementation increment depends on actual baseline imagery.
