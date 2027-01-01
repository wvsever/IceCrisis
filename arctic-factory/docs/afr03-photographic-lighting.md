# AFR-03 — Photographic lighting baseline and comparisons

DEV work, 2 January 2027. Follow [CPU-first production](cpu-cloud-improvement.md), [engine light ownership](../../arctic-engine/light/README.md) and [the headquarters photo review](aguilonius-photo-review.md).

## Baseline

Source checkout `01e98b0d3157df5b2ad52fc6856b3cc368484f9c`. The [REF request commit](https://github.com/wvsever/IceCrisis/commit/3fa906ef9abd63dfe9e571f858cb56f93a9d6648) contains four bounded requests (not completed capture evidence):

| Scene | Case | Request ID |
| --- | --- | --- |
| AF-LANDSCAPE-006 | office-front:clear-daylight | rf-31b7e9a1-84c6-4f20-9b2d-ff11ec903001 |
| AF-LANDSCAPE-006 | office-front:neutral-overcast | rf-31b7e9a1-84c6-4f20-9b2d-ff11ec903002 |
| AF-LANDSCAPE-006 | office-front:golden-hour | rf-31b7e9a1-84c6-4f20-9b2d-ff11ec903003 |
| AF-LANDSCAPE-001 | fjord-overview:clear-daylight | rf-31b7e9a1-84c6-4f20-9b2d-ff11ec903004 |

Original PNGs, receipt, actual adapter, dimensions, hashes and visual observations remain pending. The existing remote operation accepts only these three named lighting profiles. Do not equate golden hour with a verified sunrise and sunset pair. Blue hour and polar night are not implemented as dedicated recipes.

## Compare the same photographic inputs

Use the existing `scenes/review_landscape.py` CPU review loop. Example at a clean checkout with the documented Blender Python and runtime dependencies installed:

```sh
"$AF_BLENDER_PYTHON" arctic-factory/scenes/review_landscape.py \
  --scene AF-LANDSCAPE-006 --out /tmp/afr03-before \
  --cases office-front:clear-daylight,office-front:neutral-overcast,office-front:golden-hour \
  --size 1920x1080 --samples 48
```

Repeat at the candidate revision with the same arguments, a new output directory and `--before /tmp/afr03-before`. Keep Cycles CPU reference renders and actual software WebGPU screenshots separate. The review records complete authored camera and lighting inputs for each picture, and comparison status:

- `matched-inputs`: same authored camera, lighting, scene, size and (for Cycles) sample count. This alone does not guarantee identical scene geometry, backend/device, renderer version or photographic quality; inspect the original receipts and dependency hashes.
- `changed-lighting-inputs`: a deliberately different exposure, sun or sky recipe can still be compared, but it is not a matched-input renderer comparison.
- `incompatible-camera`, `incompatible-scene-or-size`, `incompatible-samples`: do not generate misleading pixel differences.
- `unverified-inputs`: older manifests lack complete inputs; any displayed difference is exploratory only.
- `no-baseline`: no case with that renderer and name exists in the earlier review.

Inspect actual images and existing source photos, not AI enhancements or only difference metrics. Preserve original bytes and receipts under the large-file policy. Coordinate camera changes with AFR-10 and surface/glazing changes with AFR-01/02.

## Next lighting experiments, not completed

1. Inspect baseline front, street and snow-contact details for diffuse fill, overly blue shade, black-brick legibility, cladding highlight detail and shadow detachment.
2. Add explicit sunrise, sunset, blue-hour and polar-night descriptors and compatible CPU/Cycles and WebGPU interpretation. No direct solar illumination below the horizon. Keep exposure separate from material values and record artificial lamp assumptions.
3. Compare scene-dependent reflected snow/ice light against the current fixed surrounding-albedo approximation; investigate reuse of engine contact/soft-shadow and indirect-light contracts. Do not introduce a second game renderer or claim physical GI from sky-only IBL.
4. Repeat matched views with original PNGs; separate physical GPU performance from CPU software WebGPU. Preserve existing gameplay and DEV stage.

This first change concerns comparison provenance only. It does not alter rendered lighting or establish visual improvement. Three focused dependency-free comparison tests passed locally; full runtime, browser and Blender checks remain unverified in this session.
