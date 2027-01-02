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

## Iteration 3 — measured daylight result and close-view shadow detail

PR #1294 merged as `4349b741ad6c835f78fdf1f974e158be4a2c7c38`; all three workflows succeeded. [Candidate capture run 53218232683](https://github.com/wvsever/IceCrisis/actions/runs/53218232683), artifact 18433642396, ZIP SHA-256 `94d656a5468b53c6ce2e2b7da1e2a278d435a80335d793dc4c87d7b7ffc29736`, exact candidate head `10e7d5dafc1410a8a5283c2354e8753bae0b5cac`, scene revision `r-0a871ac8d22d860ac5be1ec5fac542cc`. Verified all five PNG and receipt hashes against the manifest and inspected the original front view; actual WebGPU, 1920x1080. The front PNG SHA-256 is `76b1c8aa8f34c7fb683a2fe0e24986eaf64f8a5a2c55a8da4754171e3954f49f`. The historical baseline and candidate use the same camera and authored EV100; their scene revisions differ. In the fixed pixel rectangle x=[729,787), y=[561,658) the median encoded Rec.709 luma rose from 69.0722 to 72.8596 (+5.48%). The lift is modest and the facade remains flat. This is not a calibrated luminance measurement or isolated proof of causality. Golden hour and overcast after-captures are still needed.

The fjord baseline also succeeded: [run 53217414093](https://github.com/wvsever/IceCrisis/actions/runs/53217414093), artifact 18432637433, ZIP SHA-256 `1145c2f3ab4abcf98fb82e128d57a08d8cf16148ccb304a3bf9d28a0a086b06d`, original PNG SHA-256 `7d27e946f6057aaa7109258a8fc3ddb86d9d3754ac8629180d74bb46b68a6fe7`. Exact baseline commit `01e98b0d3157df5b2ad52fc6856b3cc368484f9c`, actual software WebGPU, 1920x1080. Hashes match the trusted receipt.

Current-main baseline requests for office-front and office-chargers were submitted before this change, at `a13c2ac21df96e1d50d2b3daa40b108bac4392d1`: [request commit](https://github.com/wvsever/IceCrisis/commit/fb766f2c3b5209c95f0c76bcd17bcd1406285db0), IDs rf-807c8353-5b13-49a6-97bc-d7232ac93001 and rf-807c8353-5b13-49a6-97bc-d7232ac93002. Pending originals.

The existing four-cascade viewer uses a fixed first split (about 65.28 m for the usual 12 km shadow range and 4 m split start), even when a charger or entrance is the subject only 5–10 m away. A texel-based receiver offset then becomes unnecessarily large in metres. Tighten only the nearest split to at most 1.5 times the camera target distance, with a 12 m floor and a near-plane guard. Preserve the 12% fade and all later split endpoints, map resolution, cascade count, bias in texels, existing filter and mirror sharing. For office-front (target distance 25.60 m), the predicted first split changes from 65.28 m to 38.40 m; for office-chargers (8.76 m), to 13.13 m. Distant fjord views keep their old splits. The second cascade spans a wider interval; this may reduce midground quality. No new renderer, gameplay or geometry changes. Actual split distances and fitted texel sizes are reported in screenshot receipts; the existing architectural PR capture now also runs on shadow changes.

Three dependency-free tests passed locally on Node 22.16.0. A Three.js integration regression test was added; it and browser captures have not been run locally. Inspect candidate PNGs for shadow acne, detachment, cascade transitions and lost midground detail before claiming visual improvement. This is a shadow-map allocation experiment, not ambient occlusion or physically exact penumbra simulation.

## Iteration 4 — shadow receipts and photographic time-of-day profiles

PR #1326 merged, all five workflows passed. [Capture run 53263593854](https://github.com/wvsever/IceCrisis/actions/runs/53263593854), artifact 18453051145, exact head `0948a7f22fa4d0e6fccd698db26f5f5a6c638dc7`, scene revision `r-15c2816282be9543fe7950e7615268ba`. All eleven original PNG and receipt SHA-256 values match the capture manifest. Actual software WebGPU. The two exact-current-main baseline requests were rejected with DAILY_REQUEST_LIMIT, so the earlier PR #1294 captures are comparison references, not an isolated shadow-only baseline. HQ front first split 38.39795 m, fitted texel 0.035556 m; chargers 13.13335 m, 0.012585 m. Original charger view inspected against #1294: clearer shadow beneath the first sill, other material/scene differences visible. No isolated quantitative shadow-quality claim.

Add four optional profiles to HQ and fjord descriptors, preserving existing IDs and values. Sunrise and sunset reuse the golden sky recipe with differing azimuth, elevation, illuminance, tint and exposure; blue hour (-6 degrees) and moonless polar-night approximation (-15 degrees) use low-luminance analytic skies in both WebGPU and Cycles. Values are artistic starting estimates, not measured location/time-specific weather. The latter two have zero direct solar energy; no artificial building lights, moon, stars or aurora are added. Cycles uses the existing analytic world path for these profiles rather than a below-horizon Nishita sun. Preserve sub-lux receipt values and correct the low-light cloud chromaticity normalization; do not introduce a new renderer. The existing PR workflow adds four original HQ captures only when lighting.js differs from its PR base, keeping the normal eleven-view and single-view REF bounds. No remote quota or operation allowlist changes. Candidate captures and full Blender/Cycles verification pending; numerical Python/JS parity and new sub-horizon tests added.

## Iteration 5 — reduce clipped glazing proxies in night photography

[PR #1358 capture run 53281604394](https://github.com/wvsever/IceCrisis/actions/runs/53281604394), artifact 18460131474, exact commit `e641cd6f6ac04bc370dcf1e83414518ab3ae0719`, scene revision `r-36484378e43c3cadf5dbf25a17727ce4`: all 15 PNG and JSON receipt SHA-256 digests match the capture manifest, actual software WebGPU. All five CI workflows passed. Original four time-of-day images inspected. The blue-hour and polar-night receipts report zero direct sun and green-channel horizontal sky illuminance 6.79215 and 0.0114732 lux. Sunrise/sunset are rather similar and need future differentiation. Polar-night illuminated windows show almost featureless white panes. In a fixed region of the upper-left window (x=[465,570), y=[427,505), including railing), 78.25% of polar-night pixels have all encoded RGB channels >=250; blue hour 0.073%. Median Rec.709 encoded luma 254.7152 and 233.3278 respectively. These are image-space statistics, not calibrated luminance.

The existing material uses 420 cd/m² nominal lamp emission times the landscape exposure (before the per-pane wear, backing, room and attenuation factors). At EV100 -3 this gives nominal pre-exposed strength 2800 and saturates almost all lit panes. Add optional `lampExposureEv100` to authored lighting profiles; if absent, it equals `exposureEv100` exactly. Blue hour uses lamp EV100 6 (nominal exposed strength 5.46875 instead of 30.9359); polar night uses 6.5 (3.86699 instead of 2800). These are artistic exposure brackets for existing emissive glass proxies, not physical lamp intensity changes or a calibrated HDR camera model. They affect the existing emissive glass channel, including lamps/signals where present. The standalone viewer and Cycles use the same scalar, with both exposures reported. Existing day profiles and host/game structure-lighting API remain unchanged; sky, sun, geometry, camera and environment exposure are unchanged. The Cycles emission contribution may differ because this is an artistic proxy, not a physical light source. Actual local illumination/spill, fixture photometry, and real room reconstruction remain separate work. Candidate screenshot and Cycles review pending. Numeric parity and regression tests added.

## Iteration 6 — retained night-window detail and fixture light spill

PR #1409 merged as `d9df3d912df035a1ac4aa0affcd26c9d92d5dbb3`, three workflows succeeded. [Capture run 53293142999](https://github.com/wvsever/IceCrisis/actions/runs/53293142999), artifact 18465121883, exact head `00f1a66d249f6a426e26f041aaf06a20dd3e0729`, scene revision `r-7e2ba24534ae5ddb4b4c2eba6560cf58`. Verified all 15 PNG and JSON receipt hashes. Compared with original #1358 artifact 18460131474 at fixed ROI x=[465,570), y=[427,505): polar-night near-white (all channels >=250) pixels fell from 78.25397% to 0%; median encoded luma 254.7152 to 162.5834. Blue-hour near-white 0.07326% to 0%, median 233.3278 to 178.6596. Identical authored sky and environment exposures, different scene revisions; inspected candidate polar-night original retains warm window colour and visible detail. No calibrated photometry or isolated causality claim.

The scene already has four verified AF-LANDMARK-001/yard_lamp instances. Attach a downward spotlight to each aperture using the instance's column-major transform (local y=4.35 m, z=-0.41 m, slightly below the lens), matching the existing yard lamp geometry in landmark.py. Twilight/night only; no new geometry, game lights or changes to daytime. Nominal 300 cd, 48-degree half-angle, 35% soft edge, linear warm RGB [1,.78,.56], WebGPU inverse-square attenuation with 14 m cutoff, pre-exposed with the existing artistic lamp bracket. At polar-night bracket EV100 6.5 the peak exposed intensity is approximately 2.76, blue-hour EV100 6 gives 3.91. The bracket is not physically calibrated lamp photometry. Maximum eight fixtures, no WebGPU shadow maps (possible light leakage/occlusion errors). Cycles uses a corresponding spot with cone-flux approximation and native shadows; no identical distance cutoff or photometric equivalence is claimed. Both report the plan. Normal daytime rendering and game integration remain unchanged. Two overview night/twilight PR screenshots are added only when yard-lights.js changes; no new REF requests or quota changes. Numerical placement/parity tests added; candidate pictures and Cycles rendering still to be inspected.

## Iteration 7 — entrance glazing spill

PR #1435 merged as `17fc2e569df343a0eb836cc52c2470fadfd84469`; all five workflows passed. [Capture run 53309130747](https://github.com/wvsever/IceCrisis/actions/runs/53309130747), artifact 18470503481, commit `c717be624ccd596e3cee8d535179ad489be58fb3`, scene revision `r-15d77ad33f4f2f7d43531a9930d284ea`. Independently verified all 13 original PNG and JSON receipt SHA-256 digests. Inspected night overview and daylight entrance. Night overview shows small warm pools near existing yard lamps; receipt confirms four lights, actual SwiftShader WebGPU and no local shadow maps. No matched earlier night overview without lamps exists in the retrieved captures, so no numerical before/after claim.

The exact headquarters definition has a 3.8 m wide, 2.4 m tall lit glass return at local x=1, centre z=10.6, bottom y=.1; its paving extends to x=3.2. No documented exterior entrance fixture. Approximate outgoing room light using two outward/downward cones just beyond that existing opening, never invent a visible fixture. Anchors are derived from the exact authored office dimensions, not measured building photometry. Both renderers share the transform and plan; nominal 60 cd per proxy, 38-degree half-angle, 65% softened edge, 4.5 m WebGPU range, existing lamp exposure bracket. The entire cone points outward from the return wall. Combined budget remains eight, current HQ six. No daytime or game changes. This is a bounded photographic approximation of transmitted illumination, not actual transmission, area-light transport or occlusion; adjacent wall leakage remains possible in WebGPU, Cycles native shadows and falloff differ. The exact-office anchor values must be maintained with YAML geometry changes; reusable arbitrary structure metadata is future work. Capture both night and blue-hour entrance views in the existing lighting PR workflow alongside two overview views. Numerical tests added, candidate captures and actual Cycles review pending.
