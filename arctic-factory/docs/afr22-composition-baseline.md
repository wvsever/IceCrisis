# AFR-22 — scene composition baseline audit

DEV only; source inspection on 2 January 2027 at main `a13c2ac21df96e1d50d2b3daa40b108bac4392d1`. Extends AF-COMP under the [CPU-first programme](cpu-cloud-improvement.md). This is an audit and evidence plan, not a visual finding or implementation.

## Baseline

Original captures requested through the existing REF landscape.capture operation, same main revision, clear-daylight, software WebGPU:

| Scene / camera | Request ID |
| --- | --- |
| AF-LANDSCAPE-006 / office-overview | rf-35f4f32e-805d-4778-b097-2f82457874c2 |
| AF-LANDSCAPE-001 / fjord-overview | rf-fb9b6f61-2e90-467a-9c52-6a22ea53c8a9 |

[Request branch](https://github.com/wvsever/IceCrisis/tree/remote-factory/requests/afr22-composition-baseline). Neither terminal receipt was available at the time of this audit. No screenshot was inspected. Retrieve and verify original PNGs using the existing [REF procedure](../../remote-factory/docs/agent-instructions.md). The landscape REF operation currently allows only scenes 001 and 006; do not submit unsupported parameters. For settlement, harbour, offshore industry and research station use the local CPU review pipeline.

## Source findings (not photographic conclusions)

- [compose.py](../scenes/af_scenes/compose.py) already resolves explicit structures, terrain-relative height from a 5 × 5 footprint sample, floe and beside placement, fill and LODs. [clearance.py](../scenes/af_scenes/clearance.py) checks geometry against LOD0 triangles. Reuse these systems rather than introducing a second scene composer.
- [002](../scenes/AF-LANDSCAPE-002.layout.json) has manually specified houses, maritime operations and offshore installations. Inspection candidates: functional access, shore-to-settlement transitions, utilitarian clustering and intentional open space.
- [005](../scenes/AF-LANDSCAPE-005.layout.json) has a research station, nearby boulders and floe ridges; inspect whether foreground rock clusters read as geological formations rather than isolated props.
- [006](../scenes/AF-LANDSCAPE-006.layout.json) has fixed office, parking, gates, chargers, regularly spaced fence runs, repeated snow-bank parts, and tree placements. Fence spacing is functional and should be preserved. Repetition of snow banks and individual tree silhouettes is a hypothesis to test with screenshots, not proof of a defect. Respect real headquarters references; do not invent exact surroundings or change course boundaries.
- Open AFR-04, AFR-05, AFR-06 and AFR-09 work touches geometry, snow, vegetation and props respectively; coordinate with AFR-18 settlement composition and AFR-15 harbour composition before touching scene layouts. AFR-10 owns camera work. Use existing assets; no generator duplication.

## Incremental implementation proposal after inspecting baseline

1. Keep explicit authored placement records and their IDs/transforms untouched by default. Add opt-in decoration-only composition in the existing scene pipeline, with stable local seeds per region/layer, asset part IDs, finite bounded candidate counts, density or cluster centres, allowed yaw ranges, footprint-based separation and exclusion zones. Prefer source-described, reviewable deterministic placements over a new runtime scattering system.
2. Reject invalid candidates before export: outside zone/extent, blocked access, overlapping footprints, missing support, excessive ground relief or non-finite terrain sample. Reuse existing ground/clearance code; don't treat decorative coverage as authoritative collision. Never jitter infrastructure merely to make it look natural.
3. Start with one visually demonstrated defect and one scene. Preserve fixed positions for office, gates, chargers, navigable water and gameplay anchors; coordinate material or asset changes with their owners. Use climate-appropriate assets (no generic spruce scattering across treeless Arctic terrain).
4. Regression checks: same seed/config yields identical ordered instances; different seeds affect only opt-in decorative layers; stable unrelated layers; finite bounded attempts; footprint and exclusion checks; missing terrain rejected; original explicit placements unchanged; existing scene layouts validate and resolve; compare actual game starts where affected.

## Matched photographic review

Use the existing [review pipeline](../scenes/README.md#look-correct-look-again), pinned Blender CPU interpreter, same scene, camera, light, seed, resolution, samples, backend and package inputs except the intended change. Example baseline commands from `arctic-factory/scenes`:

```sh
source ~/.local/share/arctic-factory/env.sh
"$AF_BLENDER_PYTHON" review_landscape.py --out /tmp/afr22-office-before --scene AF-LANDSCAPE-006 --cases office-overview:clear-daylight
"$AF_BLENDER_PYTHON" review_landscape.py --out /tmp/afr22-fjord-before --scene AF-LANDSCAPE-001 --cases fjord-overview:clear-daylight
"$AF_BLENDER_PYTHON" review_landscape.py --out /tmp/afr22-settlement-before --scene AF-LANDSCAPE-002 --cases settlement-overview:clear-daylight,settlement-harbour:clear-daylight,offshore-field:clear-daylight
"$AF_BLENDER_PYTHON" review_landscape.py --out /tmp/afr22-station-before --scene AF-LANDSCAPE-005 --cases home-overview:clear-daylight
```

For candidate, repeat with new output directory and corresponding `--before` directory (and `--allow-dirty` only for an explicitly recorded dirty worktree). Inspect unmodified original captures from both actual backends and compare to real photographic references with provenance. Judge intended focal point, depth, plausible functional spacing, variation, contextual scale and contact; retain genuinely empty space. Preserve source/renderer receipts and hashes; full evidence outside Git per decision 0006. Do not equate image-difference metrics, green CI or artificial references with photographic acceptance.

Local checkout and Blender execution were unavailable to this session. No code change, tests, original render, visual comparison or acceptance is claimed. This audit alone does not complete AFR-22.
