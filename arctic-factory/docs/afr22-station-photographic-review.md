# AFR-22 — Research-station photographic review

## Baseline status

The canonical station layout has not been changed by AFR-22. Remote Factory landscape.capture now includes AF-LANDSCAPE-005, but request rf-e1cf706a-411b-49fa-9f31-d5baf817f57c for the clear-daylight home-overview at 4deb449994f4d3f715d66287bf0fc7ace86f40b0 was rejected with DAILY_REQUEST_LIMIT. The earlier office/fjord baseline requests also failed quota admission. Do not retry the same request, expand limits or infer visual defects from missing images.

Station-specific composition pull requests now use the same bounded photographic CI as other supported Factory landscapes. The exact PR head is rendered in software WebGPU using three existing cameras, one light, one shared package:

| Camera | Review purpose |
| --- | --- |
| home-overview | Overall spatial relationships, depth, settlement and surrounding coast |
| home-sea | Foreground/shore transitions and natural distribution |
| home-ice | Low approaching perspective and visible routes |

The isolated station review selector leaves mixed-scope PRs on the existing fallback and does not change REF dispatch or its admission budget. This documentation-and-workflow PR establishes the unchanged station baseline for the new CI profile. Use the existing run artifact, actual PNGs and receipts; retain provenance and hashes. The local Cycles CPU reference route remains available via [candidate review](afr22-decoration-candidate-review.md).

## First composition experiment

After inspecting original captures, use the geometry-backed preview and baseline-bound decoration plan to evaluate small rock clusters in the coastal foreground. Keep buildings, fills, existing rock placements, floes and protected routes intact. Choose regions from the photographs and actual built terrain, rather than assuming a source-coordinate gap is an artistic defect. Compare matching cameras and lighting after a meaningful change. No images, tests, or improved realism are claimed from this document alone.

Current local connector session has no repository checkout or Blender executable. No original station capture has been inspected.
