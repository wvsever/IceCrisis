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

## FR2-10B — regional lighting diagnostics

At main `c8bdf2e26c285190f280a2d653c3a8221e1142d3`, DEV and TST are still unregistered. #777 and #785 own the forthcoming daylight and automatic adult captures; no shared workflow edits here. Add a review-only offline Python tool using the repository's existing Pillow dependency. It checks case identity, original byte count and SHA-256, decodes the original PNG, checks viewport dimensions, requires opaque in-bounds manually selected regions, and reports display RGB, luma mean and tails, channel endpoints, and signed region-to-region code differences. Run upstream VPT provenance and matched-frame validation first. This tool neither authenticates the receipt nor validates the relationship between separate captures. No automatic artistic threshold or segmentation.

From game directory, with original evidence extracted and verified:

```sh
python ci/fr2_lighting_regions.py capture-run.json engine-spawn engine-spawn.png regions.json
python -m unittest discover -s ci -p test_fr2_lighting_regions.py
```

For the historical engine-spawn 1920x1080 camera only, the manually selected half-open pixel rectangles are:
```json
{"regions":{"coat":[1105,665,1135,710],"snow":[1180,620,1210,650],"shadow":[965,720,995,750]},"pairs":[["coat","snow"],["shadow","snow"]]}
```

Reused original PNGs from both archives above. Local execution with Pillow 12.3.0 verified the receipt hashes; synthetic positive and negative tests passed (2 tests, including malformed/out-of-bounds regions, missing case, corrupted PNG and wrong dimensions). The legacy baseline measurements are:

| Region / contrast | WebGPU | WebGL2 |
| --- | ---: | ---: |
| Coat mean luma code | 160.40 | 156.26 |
| Snow mean luma code | 206.88 | 203.52 |
| Shadow mean luma code | 159.84 | 148.74 |
| Coat minus snow | -46.48 | -47.26 |
| Shadow minus snow | -47.04 | -54.78 |

The selected coat patch is darker than adjacent snow, rather than identically bright; regional differences do not quantify silhouette contrast along its actual contour. The shadow patch differs more across these two backends than the coat/snow separation does; this is a reason to compare shadow profiles, not proof of a shadow-filter fault. Reviewers must choose and verify new regions when Frost geometry or camera framing changes. No claim of scene-linear irradiance, HDR clipping or a visual improvement.

For the initial controlled lighting axis use **medium for every profile** (daylight, overcast, golden hour, aurora); the high/low daylight pair is a distinct quality-axis comparison. Do not mix quality levels to attribute a difference to lighting. Keep neutral references separate, and record actual exposure. No new runtime modifications or current Frost screenshots in this increment; CI pending.


## FR2-10C — immutable DEV controlled lighting witness

#788 registered Frost and its adult comparator. At main `c6e1f86b2d8852da7cc5ad1241e75a40f1bcfd32`, DEV selects `51af657afaad8ab5760dc554696909d59b331854398c84f97a3f0104eb1f588d`, GLB SHA-256 `c74c44f436088cd3c6719153b7c65e1b439c453170a4c6a274091a4359ec6711`, levels SHA-256 `30b4d3642f036560bb3c0045f68a06e34d2ebe9c6c5b13f4fe4a32f522d990`. TST remains empty. This supersedes the earlier missing DEV pointer blocker, but does not establish a rendered frame.

The existing controlled PB-10 node fixture now accepts explicit review-only DEV selection via ENV-03's byte verifier, including the registered same-snapshot levels rather than regenerated or legacy derivatives. The loopback Vite test middleware serves only the two verified model files; other model requests fail closed. Browser response bodies must match their exact selected hashes. Evidence records stage, selection commit and revision. Unconfigured legacy tests are unchanged; partial, PRD/TST or mixed preview configuration is rejected for the new route. For adult frames, the old cheek/flank rectangles and brightness-improvement assertion are deliberately not reused. All existing fixed-exposure profiles, component ablations and dry/wet controls still capture; manual review must choose adult-specific regions. This is a controlled fixture, not an actual playable static-build capture; its camera is bounds-relative and cross-model pixel equality is not asserted.

From a full clean game checkout with the immutable selection objects available and Chromium installed, after the normal legacy build:

```sh
PB10_BEAR_STAGE=DEV \
PB10_BEAR_COMMIT=5fd2f275a2cc4d26b00f5947756de7ddf5f0a9de \
PB10_BEAR_REVISION=51af657afaad8ab5760dc554696909d59b331854398c84f97a3f0104eb1f588d \
GPU_CI_BACKEND=webgpu HEAD_SHA=$(git rev-parse HEAD) \
npx playwright test --config playwright.gpu-ci.config.mjs gpu-ci/pb10-presentation.spec.mjs
```

Repeat with webgl2. For the adult comparator use selection commit `2e43a99cc0e387e6ce86aeea8786e547edb80121` and revision `4af7d06f4fa18c1ca75cf15b9adf00dfae74fd0992ba7d024be0d1e21f327682`. Keep outputs separate. #777 and #785 retain workflow and playable capture ownership; ordinary sparse software lanes do not yet enable this opt-in route. No new workflow dispatch capability, actual DEV browser render, local browser test or physical GPU measurement is claimed. Preserve neutral profile and all runtime lighting coefficients until inspected evidence supports a change.


## FR2-10D — isolated optional CI qualification

#842 merged; all seven exact-head workflows completed successfully, including [software graphics 52912786133](https://github.com/wvsever/IceCrisis/actions/runs/52912786133). Those software lanes were legacy, not Frost. #777 and #785 are merged; their final PR runs 52925393488 and 52923673287 retained engine-witness artifacts, not the registered DEV lighting matrix.

Add **Arctic Leap Frost lighting review (optional)** for the controlled PB-10 fixture only. It runs on its own narrowly scoped PR paths or explicit dispatch with full game commit, reachable DEV selection commit and expected revision. PR qualification resolves the actual exact-head DEV pointer; no empty-stage or legacy fallback. Sparse working tree with full Git history supplies the immutable Factory references. Two CPU/software lanes use the existing Chromium launch flags and independent actual-backend checks. Reuse the PB-10 test and avoid its mandatory full-suite coverage reporter and static preview server, which are inappropriate for this single-fixture invocation. Ordinary software capability CI remains intact.

Each successful lane retains 16 original 640×360 PNGs, a standalone model-bound receipt and Playwright diagnostics for seven days. The verifier checks the committed stage pointer, GLB and derivative response digests, actual backend, exact original inventory, PNG SHA-256 and dimensions. Failed runs retain available diagnostics, not acceptance. PNG headers/hashes do not establish full decode or visual inspection. Software launch configuration does not establish physical acceleration. This is not a playable VPT capture or a matched visual improvement.

Use the new isolated config instead of the full capability config when running the opt-in commands above: `npx playwright test --config playwright.frost-lighting.config.mjs`. No new light values, model, stage or runtime changes. Exact-head new workflow execution, original screenshot review and runtime corrections remain pending; VPT-01A/E retain playable evidence and AR-08 retains directional shadow ownership.


## FR2-10E — verified first registered Frost lighting captures

All eight #866 exact-head workflows passed. Retrieved both original [run 52934519854](https://github.com/wvsever/IceCrisis/actions/runs/52934519854) archives at checkout/selection `ee5f304d4acb2f3665f8147111f3ac32a92febbc`. Archive hashes independently match GitHub metadata; CRC checks clean, all 32 original PNGs match their receipt SHA-256, decode to 640×360 and were inspected in contact sheets. Ignore duplicate Playwright attachment copies when counting originals.

| Backend / original artifact | ZIP SHA-256 |
| --- | --- |
| [WebGPU 18318035234](https://github.com/wvsever/IceCrisis/actions/runs/52934519854/artifacts/18318035234) | `2d22ff4bb0aeae656464905d9d806b7643e824d800e8595d6010fe3f2b818dce` |
| [WebGL 2 18317077890](https://github.com/wvsever/IceCrisis/actions/runs/52934519854/artifacts/18317077890) | `38d1ee1f7e1a94af778f5ca8926daeccefb26d0b6930f47e8fe7a7f368724ec0` |

Both receipts bind the registered adult DEV revision `51af657afaad8ab5760dc554696909d59b331854398c84f97a3f0104eb1f588d` and GLB/levels hashes documented above; actual requested backend, fixed exposure 2.2, medium quality, same rest pose and camera world matrix, nine shell layers. Projection matrices have expected different depth conventions. Neither software backend is a physical device qualification. #886 is a separate upcoming coat revision; do not silently reuse the current patch coordinates for it.

Manually checked interior cheek [247,131,267,146], flank [346,146,366,171] and snow [440,150,460,175] (half-open top-left rectangles) against the original neutral image. Same camera and bounds for this revision; these are sampled display-code measurements, not masks or linear radiance. All sampled WebGL 2 mean codes differ from WebGPU by at most 0.21 in the following cases.

| WebGPU case | Cheek mean | Flank mean | Snow mean |
| --- | ---: | ---: | ---: |
| neutral dry | 142.43 | 142.63 | 215.37 |
| daylight dry | 137.79 | 131.16 | 213.76 |
| daylight no bounce | 94.24 | 105.92 | 213.76 |
| daylight snow rich | 151.87 | 140.87 | 213.76 |
| daylight wet | 114.58 | 121.05 | 213.76 |
| overcast dry | 135.40 | 149.59 | 197.10 |
| golden hour dry | 78.65 | 79.55 | 136.83 |
| polar night dry | 20.79 | 13.86 | 58.77 |

Findings:
- Daylight reflected-snow input materially lifts both selected coat patches without changing the sampled snow plane. Snow-rich is +14.08 cheek / +9.71 flank versus normal dry. Do not globally increase fur albedo or remove the existing spatial bound on this basis. Wet reduces selected coat codes; matched water-entry recovery remains outstanding.
- Neutral and overcast images reveal persistent directional texture/coat relief; the low-resolution rest view does not identify whether individual marks are guard cards, normals, or atlas coverage. Coordinate FR2-08/09/01 and #886 rather than hiding these using light.
- Daylight and golden-hour cast shadows are long and sharply defined in this historical fixture. Recent AR-08 profile-aware shadow changes postdate the capture; use current playable matched high/low captures for shadow assessment, not an arbitrary change to this fixture.
- Night side coat is very dark at fixed 2.2 exposure. The fixture lacks playable scene camera-relative night lighting and other scene context; its dry image is **not** evidence that the actual game at exposure 5.5 has the same readability defect. Preserve the fixed night frame as an exposure-controlled reference.

### Next qualification increment

Add one DEV-only polar-night gameplay-exposure capture per backend, same isolated scene, same model, same pose and same light/bounce/coat inputs, but use the existing AURORA profile exposure (5.5). Verify exact exposure mode, distinct readback and original PNG hashes, unchanged camera and illumination receipts, and restoration of the fixed exposure/readback afterward. This is an exposure-only ablation, not full gameplay illumination. Legacy case inventory remains 16; the staged inventory becomes 17 per backend. Historical 16-case archives remain verifiable with the #866 pinned verifier. The new tests and resulting screenshots have not run yet. No runtime exposure, light, shadow or material coefficients changed; do not claim new cinematic improvement until the actual pair is inspected.
