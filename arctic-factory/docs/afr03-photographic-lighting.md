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

## Iteration 2 — verified baseline and surrounding-ground reflection

The three office-front requests succeeded on software WebGPU, at source commit `01e98b0d3157df5b2ad52fc6856b3cc368484f9c`, scene revision `r-e4836f1fdb021179d9f1eb72395bcdad`, 1920x1080. The archive SHA-256 and original PNG SHA-256 were independently matched to each trusted REF receipt before opening the originals.

| Lighting | Actions run | Artifact ID | Original PNG SHA-256 | Median brick luma |
| --- | --- | --- | --- | --- |
| Clear daylight | [53216362384](https://github.com/wvsever/IceCrisis/actions/runs/53216362384) | 18432411454 | 16ef36837aebdb40b70b3d00f34a688934d5c363368325a95921008597f51264 | 69.1 |
| Overcast | [53216814802](https://github.com/wvsever/IceCrisis/actions/runs/53216814802) | 18432233911 | f6f08a70961e4ae9efec9d3667c72dbf47aaed484122e19c273696041d8ec5b2 | 50.8 |
| Golden hour | [53217088708](https://github.com/wvsever/IceCrisis/actions/runs/53217088708) | 18432845689 | 6dcd46a86f2900b37743ada8dae42de796b4d457e6e0d3265121430794e03bf8 | 24.9 |

The same normalized rectangle x=[0.38,0.41), y=[0.52,0.61) was sampled in all images. Luma is median Rec.709-weighted encoded RGB (0–255), not a physical luminance measurement. The golden-hour facade appears very dark against the snow and the mountain. Contact shading is also weak. The existing constant surrounding albedo of 0.22 was intended for mostly dark water and partly snow, not a close view of a snowy car park.

Add an optional bounded `sky.parameters.groundAlbedo` value to the existing descriptor-driven WebGPU viewer. For the office scene use an artistic, unmeasured mean reflectance of 0.5, accounting for mixed snow, paving, structures and surrounding water. Legacy profiles still use 0.22. The Lambertian lower-hemisphere radiance remains E * albedo / pi, calculated in linear RGB before exposure; direct sun, sky luminance, geometry, material values, exposure, game code and camera positions are unchanged. This raises the approximate ground contribution by 2.27x for the HQ, **not** the final pixel brightness. Cycles already traces geometry-based indirect illumination and does not receive this additional artificial fill. This is not full GI and may over-light some enclosed or occluded surfaces. Contact shadow improvements remain separate.

The layout change triggers the existing office PR capture. Inspect the candidate clear-daylight original and request golden-hour/overcast after merge using exact revision; no visual improvement is claimed until candidate originals are inspected. The fjord baseline was queued when these observations were recorded. No new workflow or renderer, no hardware requirement. Do not compare changed scene dependencies as if they were identical.
