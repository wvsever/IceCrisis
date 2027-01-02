# AFR-22 — Research-station photographic review

## Baseline status

The canonical station layout has not been changed by AFR-22. Remote Factory landscape.capture now includes AF-LANDSCAPE-005, but request rf-e1cf706a-411b-49fa-9f31-d5baf817f57c for the clear-daylight home-overview at 4deb449994f4d3f715d66287bf0fc7ace86f40b0 was rejected with DAILY_REQUEST_LIMIT. The earlier office/fjord baseline requests also failed quota admission. Do not retry the same request, expand limits or infer visual defects from missing images.

Station-specific composition pull requests now use the same bounded photographic CI as other supported Factory landscapes. The exact PR head is rendered in software WebGPU using three existing cameras, one light, one shared package:

| Camera | Review purpose |
| --- | --- |
| home-overview | Overall spatial relationships, depth, settlement and surrounding coast |
| home-sea | Foreground/shore transitions and natural distribution |
| home-ice | Low approaching perspective and visible routes |

The isolated station review selector leaves mixed-scope PRs on the existing fallback and does not change REF dispatch or its admission budget. PR #1484 did not establish the baseline: its workflow contained a duplicated YAML block, and run 53327896068 failed before starting any jobs. Commit 4310bbdfbc6571308c516e7c5e885d3703b48b35 repaired the workflow while retaining station routing; the subsequent Cycles pilot (#1495) retained it too. The repair run 53331378359 captured AF-LANDSCAPE-006, not the station. The subsequent station-only review in PR #1521 successfully established the unchanged baseline (see verified record below). Use the resulting run artifact, actual PNGs and receipts; retain provenance and hashes. Do not mark the baseline complete merely because the workflow is merged. The local Cycles CPU reference route remains available via [candidate review](afr22-decoration-candidate-review.md).

## First composition experiment

Original capture inspection changed the priority: the terrain already has dense rock detail, so additional foreground rocks are not justified yet. First investigate physically plausible access connections between the existing buildings, using the terrain-sampled AFR-18 route planner rather than creating a competing generator. Keep buildings, fills, existing rock placements, floes and protected routes intact. Choose regions from the photographs and actual built terrain, rather than assuming a source-coordinate gap is an artistic defect. Compare matching cameras and lighting after a meaningful change. No images, tests, or improved realism are claimed from this document alone.

The three original software WebGPU screenshots have now been downloaded and opened. A local full producer build and Blender execution are still unavailable.

## Baseline evidence record

- Scene: AF-LANDSCAPE-005; source layout unchanged by AFR-22.
- Review profile: home-overview, home-sea, home-ice; clear-daylight; software WebGPU.
- Capture origin: [run 53335323943](https://github.com/wvsever/IceCrisis/actions/runs/53335323943), [artifact 18479839472](https://github.com/wvsever/IceCrisis/actions/runs/53335323943/artifacts/18479839472), expires 16 January 2027.
- Exact producer commit: `f87be06849d74ec20228a8e8b04879f2e46e14dd`; scene revision `r-9b171948db24e9f95008a25af0e8f4b5`. Layout blob `11e7840b3822aeb83127ba5e9212e0987bbe123b` also matches the current authoring main `538ed98b6722f78a424479a2a8d37e4a1c842e85`.
- Archive SHA-256 `a4d194b5bd962fb3e1164da312d733f4fd13f4d359a846b0b9d36c00a51724e5`. ZIP CRC, all PNG and receipt SHA-256 values and 1920 × 1080 dimensions verified locally. All three original PNGs opened. No image bytes committed to Git.

| Original PNG | SHA-256 |
| --- | --- |
| home-overview--clear-daylight.png | 47be7a398570dc197326f9a7f056509eee15876f658c888c4c7affc362786f95 |
| home-sea--clear-daylight.png | 1e60b8198331f77ed50477c1f4dbe9d8a57b36d7e1056230bdb17f89e1124a69 |
| home-ice--clear-daylight.png | 39b5c2ab8cad299ba88a3fe92d38c21eb226bc0302d6ead4e8d6e86049e614c2 |
- The three captures are intended to establish the composition baseline, not to assert an improvement. The optional CPU Cycles preview is a separate renderer; compare like with like.

## Findings and first terrain-grounded composition experiment

- **home-overview:** settlement colors and varied architecture read well against the dramatic coastal terrain. The eastern raised station is clipped and the links between platforms are difficult to discern. Preserve this baseline camera for matched comparisons; consider a separately composed wide review view later.
- **home-ice:** the individual houses have recognizable silhouettes, but the rough rock between them makes access difficult to read. Adding more large rocks could worsen this. Prioritize credible connections instead.
- **home-sea:** this is a seaward ice-and-water view, not a close view of the buildings. It is valuable as an unchanged environmental control.

Reference descriptions and photographic collections: [Tiilerilaaq, 2015 photographs](https://theorangeexplorer.com/stories/tiniteqilaaq/) describe timber buildings, rough rock and access steps; [East Greenland landscape photography](https://martinbaileyphotography.com/2016/09/05/east-greenland-part-1-tasiilaq-glaciers-icebergs-podcast-539/) documents coastal settlements and roads. These inform the choice of terrain-adapted paths and small-scale connections, not an exact real-world reconstruction. No external reference images are copied into Git.

Reuse [AFR-18's pedestrian geometry and terrain route planner](afr-18-pedestrian-geometry.md). For the first actual terrain sampling, the station-only PR capture job now probes two short exploratory corridors across the frontage:

| Candidate | Start x,z (m) | End x,z (m) |
| --- | --- | --- |
| Quarters toward station | 1863,356 | 1889,356 |
| Station toward east | 1889,356 | 1919,356 |

These are exploratory grid points inferred from the existing layout, not surveyed door positions or approved game routes. Each uses 2 m grid spacing and a 10 m search margin. The output artifact records both reports and exact commit; null routes are valid results. Inspect actual ground elevations, constraints and the screenshots before converting feasible sections into YAML-defined timber decks or stairs. Do not treat the route report as a complete collision or support check; the existing planner has conservative footprint sampling and does not include every fill and gameplay corridor. Preserve all authored placements and gameplay authority. No environment geometry is changed in this measurement increment. End-to-end execution of the new route probes is unverified.
