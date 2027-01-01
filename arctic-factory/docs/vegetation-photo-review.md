# AFR-06 — Vegetation photographic review (DEV)

## Original evidence and limits

On 2 January 2027, downloaded the original five-view archive from [run 53186123798](https://github.com/wvsever/IceCrisis/actions/runs/53186123798), artifact 18420462441, exact head `dc93f1676090e6e4817f7550c845c12427529b24`. ZIP SHA-256 `3013eaa4d4c3e03b4b567dba56eebfef02590feb69f031505a8393a39471f1e2`. All five PNG hashes match captures.json; actual backend WebGPU. Inspected original overview and street PNGs. The hedge producer blob `693ed79d1d17fe7afe7ce5ad79f8a104e6bc7fd8` is identical at that head and the new baseline source `01e98b0d3157df5b2ad52fc6856b3cc368484f9c`. The rest of the scene has changed, so this is historical diagnostic evidence, not an exact matched current-main baseline.

The overview shows repeated upright spruce silhouettes, flat-sided clipped hedges and conspicuously planar snow/foliage sprays. The street view shows angular low branches and a dark, straight-sided hedge mass. Preserve the existing snow openings and the winter scene. The supplied Belgian street-view photos are site references, not an Arctic winter vegetation reference; do not redistribute them.

A fresh, immutable baseline was requested before editing on [REF request branch](https://github.com/wvsever/IceCrisis/tree/remote-factory/requests/afr06-vegetation-baseline-20270102), request `rf-e93048a0-70bc-4dc0-a7a2-cd3b2c3406ab`, AF-LANDSCAPE-006 / office-yard / neutral-overcast / WebGPU, at source `01e98b0d3157df5b2ad52fc6856b3cc368484f9c`. The last observed response is ACCEPTED; no new PNG has been inspected.

## First candidate: clipped hedge silhouette

Replace the internal cuboid with a rounded, recessed, irregular closed crown core. Use the same seed-keyed low-frequency side displacement at all three LODs and for the leaf roots; fade it at segment joins. Retain the nominal four-metre length, buried foundation, original leaf counts, clipped crown snow coverage and scene placement. This does not change terrain, collision, shared lighting or the snow accumulation contract. The exact visual benefit and geometry cost are unmeasured.

Regression checks cover bounded seed variation, seam continuity, LOD-stable shape, finite vertices, recessed shoulders, buried roots and decreasing triangle count. Existing foliage and snow checks remain. No local full producer build or browser start was available in the connector-only environment; exact-head CI and matched capture must be inspected before reporting photographic improvement.

## Next comparison and correction cycle

- Compare the original office-yard baseline and candidate using the same camera, lighting, scene layout, resolution, seed and actual backend. Also retain the existing office overview and street cameras for distant inspection. Record originals and hashes; do not use AI-enhanced imagery.
- Add a dedicated shared-producer vegetation study of spruce (young and mature), birch/willow, hedges, winter grass and tundra; include close-up and distant cameras and clear/overcast conditions. Do not depict tall trees as native to the high Arctic above the treeline. Keep office landscaping separate from biome-specific placement.
- Candidate photographic references for inspection (not downloaded or used as textures): [Norway spruce branches, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Picea_abies_branch.jpg), [snow-covered spruce in Finland, CC BY-SA 3.0](https://commons.wikimedia.org/wiki/File:Spruces_with_snow.JPG), [winter beech and pine, CC BY-SA 2.5](https://commons.wikimedia.org/wiki/File:Winter_tree.jpg). Record author, licence and source receipt before acquiring any reference bytes. Add species-specific tundra and clipped evergreen hedge photos before claiming comparison of those families.
- Address repeated tree instances through deterministic variant identity and matched LOD geometry, not arbitrary transforms or new runtime ownership. Coordinate snow load with AFR-05, terrain placement with AFR-07 and lighting with AFR-03.
- Measure producer wall time, peak RSS, vertex/triangle counts and output size on representative seeds and compare original images. Use CPU-only Python, Blender Cycles CPU or verified software WebGPU. Physical GPU performance remains a separate question.

No TST nomination, PRD acceptance or public release.
