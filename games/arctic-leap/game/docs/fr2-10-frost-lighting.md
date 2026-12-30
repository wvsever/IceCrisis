# FR2-10 — Frost lighting: runtime evidence and corrective review

Status: legacy gameplay baseline inspected; Frost-specific visual correction blocked by #727. Base `58e83e04b453603c9f70f34dc1bb27e0ca7abcb1`. Reconciles PB-10 #502/#527/#613, VPT-01E #729/#748 and ongoing #758/#762/#763. The latter touch shared capture/scene interfaces; this record does not modify them.

## Actual gameplay evidence retrieved and checked

[Run 52779846436](https://github.com/wvsever/IceCrisis/actions/runs/52779846436), checkout `3c4119ad60349cf21daabb44368ef04e66477217`, static build digest `f0ba3484f08aff86e699228ad960f4aa1a8a3813a10a5d6221dfb7ad3b7eb33a`. The two engine-witness archives were retrieved, decoded, and all eight PNGs (including repeated contexts) matched their respective capture-run.json SHA-256. Also retrieved the environmental archive, matched its documented archive digest, decoded and verified all three original PNG hashes against the VPT-01E record, and inspected those images. Engine spawn images on both backends were visually inspected. These are historical software captures, not current main or integrated Frost.

| Artifact | Archive SHA-256 |
| --- | --- |
| [WebGPU engine 18253301021](https://github.com/wvsever/IceCrisis/actions/runs/52779846436/artifacts/18253301021) | `fea1414188442874fce09a65c29f9ffa29bae18d1736479a27451258ed14efc9` |
| [WebGL2 engine 18251819560](https://github.com/wvsever/IceCrisis/actions/runs/52779846436/artifacts/18251819560) | `7c01e4b654fe9ef0b14bbf966e0077320324d7b5914914fe4a248f11a6266255` |
| [WebGL2 environment 18252829994](https://github.com/wvsever/IceCrisis/actions/runs/52779846436/artifacts/18252829994) | `1aca707478bdac03aa4449d2257271bbd09463da01ba6bd94ea98f75ffe1015b` |

Engine pair: seed 20261227, steady camera, daylight, low, 1920x1080 DPR 1, same course/tape/build/model and state hashes per tick. Both receipts report the requested actual backend. Stage is **legacy-approved**, revision `9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad`, GLB SHA-256 `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a`.

| Original (vpt/first/ and vpt/second/) | WebGPU PNG SHA-256 | WebGL2 PNG SHA-256 |
| --- | --- | --- |
| engine-spawn.png | `9b55daf2480f208e5cf72a90451b09ce179d8837b7c6ed06452f9f3be9952f2e` | `00da72e37f2ac1efcedf8cdcbb7714eede8d9c4136f50fffa3a9c6166922e419` |
| engine-tick-2.png | `c4eed3bc82b724cc7cb7ad2491f207f1aea3d7f6e3d3282faa2b834397f9345d` | `2eb548a8657a7c06819ef4c96dda970dbc8aa9a8b5abe86f186fc4941bf6a279` |

Repeated context images are byte-identical within each backend. This is repeatability at two fixed ticks, not temporal stability during locomotion or cross-backend pixel equivalence. The resolved world camera transforms match, but at tick 2 the bear NDC depth is 0.9724896489 WebGPU vs 0.9449792979 WebGL2 (consistent with the different clip-depth conventions). Full camera-record equality is therefore not established. Route this concrete comparator concern to VPT-01E/F: verify projection conventions and normalize only the declared backend-specific depth field in backend-axis comparisons; retain exact transforms, FOV, XY, physical depth, visibility and same-backend checks. Do not waive camera validation.

## Lighting findings (legacy context only)

- FR2-L01: both engine-spawn images show a warm/off-white rear coat against a bright cool floe, with limited tonal separation in the upper back (roughly x56–62%, y55–73% of frame). The silhouette remains recognizable. Inspect high/medium and overcast before changing exposure, albedo or irradiance. Ownership FR2-10 with FR2-09 and GPU-06.
- FR2-L02: the long blue cast shadow is visually prominent and its broad edge looks comparatively hard against the ice; the paws meet a darker contact region. Do not infer missing AO or incorrect contact geometry from this low-quality view. Compare the same camera at higher shadow quality, and neutral bare/groomed paw views. Ownership GPU-06/WG-04 with FR2-06/10.
- FR2-L03: rear coat appears somewhat uneven in tone and surface relief. This image cannot isolate guard cards, anatomical shape, normals, coat transport or illumination. Keep neutral reference and cards-off comparisons; route geometry/groom/material hypotheses to FR2-03/06/08/09. Do not hide them through rim lighting or a camera change.

The environmental wide-camera slice corroborates L01/L02 but is not a matched backend-axis pair with the steady engine witness. No facial, eye, wet-fur, night, aurora, temporal or hardware judgement follows. Prior PB-10 snow reflection evidence is retained: fixture improvement on the approved legacy asset and bounded spatial gameplay bounce, not a calibrated measurement of actual Frost. Preserve existing daytime coverage cap and temporal smoothing until new evidence identifies a specific defect.

## Frost recapture and correction gate

Both [DEV manifest](../../development/assets/polar-bear-cub/manifest.json) and [TST manifest](../../test/assets/polar-bear-cub/manifest.json) have null revisions at the inspected base. Issue #727 and FR2-01 own immutable integration/registration; do not substitute the approved legacy model. No workflow dispatch action is available in this connector session. Request VPT-01A/L to capture the registered baseline and corrected Frost with actual software WebGPU primary and WebGL2 compatibility. VPT-01E owns environmental catalogue, VPT-01F/G provenance and original evidence; FR2-10 owns lighting review, not their workflow or renderer selection.

Use one registered revision and compatible game checkout for the initial single-axis lighting matrix. Start with fixed neutral full-body front/rear/side and groom-disabled views, then `environment:landscape-daylight-high`, `environment:landscape-overcast-medium`, `environment:landscape-golden-hour-medium`, `environment:landscape-aurora-medium` on each supported actual backend (verify exact registry IDs at checkout). Hold model/LOD, quality, camera, pose, replay and exposure constant for profile comparisons except explicitly authored gameplay exposure; separate fixed-exposure diagnostic night from native-exposure gameplay night. Aurora and independent non-aurora night are distinct; mark unsupported if no independent control. Use neutral fixed illumination unchanged as the anatomy reference. Obtain same-tick dry/wet or snow/no-snow controls where available; do not label a simulation state as a material ablation. Use existing recovery and drift sequences for temporal examination rather than adding heavy mandatory jobs.

Retain exact run/artifact, model and derivative digests, actual backend, camera, film and light profile, state/tick, original PNG hashes, and quality. Review original image regions, not contact-sheet thumbnails alone. Evaluate silhouette against adjacent snow and ice, coat detail and highlight retention, shadow transition and paw contact, eyes/nose readability, indirect sky/ground response, water/wetness and motion stability. If numeric region readings are useful, define inspected interior and adjacent background regions per fixed camera; display-code luma is not linear radiance or an artistic score. No arbitrary brightness threshold or universal fixed pixel patch across changed anatomy.

Prioritize source-isolated corrections: shadow filter/bias and contact cues only after quality comparison; inspect sky/ground response separately from direct light, use existing PB-10 ablations, and coordinate actual coat optics with FR2-09. Any candidate must preserve neutral inspection, simulation, model selection, shared renderer and approved assets; compare unchanged-camera before/after on the same Frost revision and both backends, plus visual checks for regressions in all affected profiles. Measure software timings only as diagnostic and obtain representative hardware timings for performance claims.

No rendering coefficients, geometry, material, assets, production record or workflow changed in this increment. No newly executed CI, current Frost screenshot, artistic correction or independent acceptance claimed. Follow up only once registered Frost evidence is available.
