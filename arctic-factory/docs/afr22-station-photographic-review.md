# AFR-22 — Research-station photographic review

## Baseline status

The canonical station layout has not been changed by AFR-22. Remote Factory landscape.capture now includes AF-LANDSCAPE-005, but request rf-e1cf706a-411b-49fa-9f31-d5baf817f57c for the clear-daylight home-overview at 4deb449994f4d3f715d66287bf0fc7ace86f40b0 was rejected with DAILY_REQUEST_LIMIT. The earlier office/fjord baseline requests also failed quota admission. Do not retry the same request, expand limits or infer visual defects from missing images.

Station-specific composition pull requests now use the same bounded photographic CI as other supported Factory landscapes. The exact PR head is rendered in software WebGPU using three existing cameras, one light, one shared package:

| Camera | Review purpose |
| --- | --- |
| home-overview | Overall spatial relationships, depth, settlement and surrounding coast |
| home-sea | Foreground/shore transitions and natural distribution |
| home-ice | Low approaching perspective and visible routes |

The isolated station review selector leaves mixed-scope PRs on the existing fallback and does not change REF dispatch or its admission budget. PR #1484 did not establish the baseline: its workflow contained a duplicated YAML block, and run 53327896068 failed before starting any jobs. Commit 4310bbdfbc6571308c516e7c5e885d3703b48b35 repaired the workflow while retaining station routing; the subsequent Cycles pilot (#1495) retained it too. The repair run 53331378359 captured AF-LANDSCAPE-006, not the station. A station-only review on the repaired workflow is needed to establish the unchanged baseline. Use the resulting run artifact, actual PNGs and receipts; retain provenance and hashes. Do not mark the baseline complete merely because the workflow is merged. The local Cycles CPU reference route remains available via [candidate review](afr22-decoration-candidate-review.md).

## First composition experiment

After inspecting original captures, use the geometry-backed preview and baseline-bound decoration plan to evaluate small rock clusters in the coastal foreground. Keep buildings, fills, existing rock placements, floes and protected routes intact. Choose regions from the photographs and actual built terrain, rather than assuming a source-coordinate gap is an artistic defect. Compare matching cameras and lighting after a meaningful change. No images, tests, or improved realism are claimed from this document alone.

Current local connector session has no repository checkout or Blender executable. No original station capture has been inspected.

## Baseline evidence record

- Scene: AF-LANDSCAPE-005; source layout unchanged by AFR-22.
- Review profile: home-overview, home-sea, home-ice; clear-daylight; software WebGPU.
- Capture origin: this station-only documentation correction triggers the existing bounded PR review profile at its exact head. No REF submission or change to the REF admission policy.
- Record the actual capture run ID, head SHA, scene revision, PNG paths and SHA-256 values after obtaining and opening the original artifact. Until then the evidence state is **not captured/inspected**.
- The three captures are intended to establish the composition baseline, not to assert an improvement. The optional CPU Cycles preview is a separate renderer; compare like with like.
