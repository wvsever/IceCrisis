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

## Second iteration — spruce foliage planes and shading

PR #1276 merged; [Arctic Factory checks](https://github.com/wvsever/IceCrisis/actions/runs/53215382474), [capture](https://github.com/wvsever/IceCrisis/actions/runs/53215382393) and large-file checks succeeded. Downloaded its artifact 18432058256 (ZIP SHA-256 `dbaebd34a5afc5fe8ad1c4ac3b09f948da62216c514b2b2a33ad9f061e63f30a`, head `86c18e81996bb8320b8942d8bd4438215c7ce82a`, scene revision `r-ee4b6af28e882b8683db937b5b04e26e`); verified all five PNG and receipt hashes and inspected the original overview. The fresh pre-hedge yard baseline also succeeded: [run 53215859951](https://github.com/wvsever/IceCrisis/actions/runs/53215859951), artifact 18431053634, ZIP SHA-256 `a31fab46f9ef08283ff18d46a1352462107c9328c05d7a195a79cbd1bfd9e872`, original PNG SHA-256 `c7962a9a72dd8c03cbd29d7781c715e8ae7171122134965d7ae3a055079f8a91`, scene revision `r-e4836f1fdb021179d9f1eb72395bcdad`. Both captures are 1920x1080 actual software WebGPU. The yard baseline was inspected; conifer crowns remain repetitive, with sparse leaders and planar sprays. The two sets have different views/lighting; no isolated hedge improvement established.

Before editing, requested a new integrated-main yard baseline (same camera/lighting) at `0e22edd0846c86bb713015b23f13719bb8ff7404`, request `rf-f8b2df61-5f2e-41ab-ae24-01cb47808754`. Request submitted; no new result yet.

Source inspection identifies foliage shading normals that do not consistently follow the shoot plane, back normals that only flip the Y component, and the back face inheriting the default snow mask. Project shading normals onto the perpendicular frame with a deterministic fallback, reverse all normal components for back faces, explicitly set the underside snow mask to zero, and add a narrow perpendicular plane on eligible close shoots (at most one per four, no LOD1/2 increase). These are stylized volumetric sprays, not individual botanical needles. No branch layout, explicit snow cushion, light infrastructure, terrain, or scene-placement changes. The extra planes add at most 25% of shoot triangles at LOD0, not 25% of the entire tree; actual memory, render time and appearance remain unmeasured.

CPU regression tests exercise perpendicular frames, deterministic sampling, degeneracy, face winding, snow masks and bounded triangle counts. Compare exact-head original captures before judging the result; add a closer camera and genuinely matched before/after yard captures. Full local producer/browser verification has not been run in this session. No acceptance or release claim.

### LOD0 budget correction (PR #1293)

The producer CI fixture measured 124,792 triangles against its strict 110,000-triangle ceiling. Crossed planes now consume only the remaining per-tree LOD0 triangle budget after the existing trunk, branches, snow cushions and original double-sided shoots. Deterministic selection spreads the eligible extra planes across the shoot list; original shoots and coarse LODs are preserved. If the original geometry itself consumes the budget, no additional crossed planes are emitted. Regression coverage checks the remaining-budget boundaries without weakening the existing full-tree assertion. Corrected full producer CI and matched visual evidence remain pending.
