# PB-10 — Controlled adult bear lighting presentation

Base inspected: `0921502765c35076bc4a98b46bc9ed50f2953340`. See [adult bear plan](../../docs/adult-polar-bear.md), [GPU-06](gpu06-daylight.md), [VP-08](vp08-daylight.md).

## Diagnostic findings and ownership

The current scene instantiates the owner-approved `polar-bear-cub` asset ID (not proof of adult anatomy), binds the shared daylight/golden-hour/aurora profile to its environment and film transform, and supplies the coat with separate mode-dependent reflected-snow radiance. The WebGPU environment uses its own PMREM path; the legacy and node fur implementations consume the same bounce interface. Consequently a grey face could result from insufficient sky/ground irradiance, occlusion, coat scattering, material inputs or the film shoulder; the source inspection alone cannot distinguish them. Do not whiten the albedo or raise the global exposure to conceal those defects.

This increment establishes review-only character lighting profiles and an actual bundled-model witness. It changes no gameplay, approved asset, fur material, scene-wide lighting, camera behaviour, CI workflow or publication authority. GPU-06 / VP-08 retain the global light architecture; PB-04 / PB-09 own facial/coat material response. PB-12 can use this witness as an independent comparison, not acceptance.

## Controlled comparison

| Profile | Purpose |
| --- | --- |
| Neutral | Achromatic sky and key; compare anatomy, skin and fur without environmental tint. |
| Daylight | Shared authored Arctic sun/sky; inspect shaded muzzle, rim, eyes and paws. |
| Overcast | Bright neutral diffuse sky and weak directional light; expose flat shading. Approximation, not a cloud simulation. |
| Golden hour | Existing warm low sun and cool sky; no baked yellow albedo. |
| Polar night | Existing aurora profile at the same fixed daylight exposure; expected to be dark. Do not judge playability from this diagnostic. |

All use fixed 640×360, medium coat/shadow settings, the same authored rest pose, camera and film exposure. A fixed neutral stage and snow-like plane isolate character lighting; the plane is not an actual playable floe, and the sky is used for indirect illumination rather than a visible panorama. The authored coat receives the same `snowLight` and bounce API as the game. A no-bounce negative control separates its contribution. Wet daylight uses an explicit cosmetic wetness state, not actual swimming. A hidden-bear negative control establishes subject contribution. No artificial spotlights or bloom. The neutral/overcast values are provisional authored linear radiances, not calibrated lux. Shadow quality, eye highlights, AO and highlight retention must be assessed visually; differing image hashes prove only that captures changed.

Run from the game directory: `npm ci`, `npm run build`, `npm run test:browser -- e2e/pb10-presentation.spec.ts`. The Vite fixture is intentionally not shipped; the test binds its source checkout, exact fetched model/derivative bytes, camera, quality and exposure to original PNGs in the existing browser evidence. It does not attest production static build output. Capture failure is not an artistic pass. The initial lane exercises the legacy WebGL2 renderer, not WebGPU; do not infer native GPU support or performance. No numerical hardware budgets are proposed.

## Linked photo comparison

Use only the external links already catalogued in the [adult bear plan](../../docs/adult-polar-bear.md): [F01/F02, captioned 2013 Misha/Frost](https://theconversation.com/searching-for-misha-the-life-and-tragedies-of-the-worlds-most-famous-polar-bear-137344) for environmental colour and tonal separation, and [Queen Without Land gallery](https://www.articlight.com/queen-without-land) for supplementary light direction and white-fur detail (individual/capture dates uncertain for uncaptioned gallery stills). These are qualitative references only; no photo is embedded, fetched by CI, stored or used as a texture. No fresh photographic inspection is asserted by this increment.

## Open acceptance / coordination

- Review exact-head captures for clipped whites, dark eye sockets, nose specular, coat rim, paw contact, anatomical readability and no-bounce/wet differences. Record observations rather than converting whole-image hashes into an artistic score.
- PB-09/GPU-06: extend the same review profiles to the native WebGPU node coat and environment, use completed GPU readback and reject silent fallback; compare equivalent light transport and actual backend. Validate all profiles on representative physical hardware.
- PB-12: repeat front/side/rear and gameplay-distance, fur-disabled anatomy, snow/ice/water backgrounds, real dry/wet gameplay at exact replay ticks, and polar night at native gameplay exposure (separately labelled). Use the existing runtime replay/acceptance lane for production-build evidence; report camera, asset and build hashes, rendered frame evidence and available measured budgets.
- Do not adjust global exposure, scene lights, AO or fur response until the controlled captures identify a defect and its owner agrees. No adult-model replacement or release approval is implied.

## Native node-backend comparison increment

PR #502 was merged; its final head `0eb733b5c4ccbeabb576cd846ff9a30c291e42e4` passed [game QA](https://github.com/wvsever/IceCrisis/actions/runs/52564062578) and [software graphics QA](https://github.com/wvsever/IceCrisis/actions/runs/52564062404). No independent artistic judgement follows from those checks. Base for this increment: `7adf3218eb663af4ff638bd399861247b8ea8e07`.

The same stage now supports explicitly requested native WebGPU and Three's node-renderer WebGL2 backend. The legacy baseline remains available without the backend query. Native review uses the playable `Fur.grow(..., nodeHair)` route, not the experimental `NodeBearCoat` composition, and the shared node sky/PMREM and film functions. The controlled two-pass HDR-to-RGBA8 capture applies the same output-transform pattern as NodePresentation, awaits readback and native GPU completion, and records raw-pixel and PNG digests separately. The canvas is a review-only readback display. This is not a pixel-equivalence claim: legacy and node antialiasing and shadow implementations can differ. The exact-source fixture is not the shipped static game.

The new strict probe runs in the existing software capability suite on each requested backend; missing or wrong backend, GPU validation/loss, failed asset response, nonlocal request, unchanged controls or incomplete readback fail the test. No workflow/sharding or existing mandatory witness inventory changes; WG-09 owns promoting the receipt into the explicit inventory. Run locally from the game directory after build with `GPU_CI_BACKEND=webgpu HEAD_SHA=$(git rev-parse HEAD) npx playwright test --config playwright.gpu-ci.config.mjs gpu-ci/pb10-presentation.spec.mjs` (repeat with webgl2). This is an additive comparison, not approval of WebGPU gameplay. Exact-head test results, visual inspection, physical devices, actual gameplay exposure/ice/water and any targeted artistic adjustment remain outstanding.

## PB-10C: source-separated lighting diagnostics

PR #527 passed all six checks. The [exact-head native WebGPU artifact](https://github.com/wvsever/IceCrisis/actions/runs/52594318014/artifacts/18176034180) was downloaded and visually inspected. Its receipt reports actual WebGPU, head `e2215c16b3205cbc7f44343af59470757deea599`; the original eight PNG SHA-256 digests matched the receipt. Reviewed asset GLB SHA-256: `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a`. The neutral/overcast coat appears cream, daylight appears blue-grey on the camera-facing side, and removal of bounce darkens it further. Golden-hour and normalized polar-night captures are dark; this is not evidence that native-exposure gameplay is too dark.

Manual interior patches at fixed screenshot coordinates (cheek x245 y133 w30 h10; flank x310 y145 w48 h30; top-left origin): mean encoded RGB-weighted luma codes from the WebGPU PNGs, not radiometric luminance:

| Condition | Cheek | Flank |
|---|---:|---:|
| Neutral | 149.3 | 140.7 |
| Daylight | 139.9 | 133.3 |
| Daylight without bounce | 99.2 | 103.4 |
| Wet daylight | 118.8 | 122.9 |
| Overcast | 140.6 | 146.2 |
| Golden hour | 81.3 | 79.5 |
| Polar night (fixed daylight exposure) | 24.6 | 19.6 |

Snow bounce visibly matters; increasing it indiscriminately could wash out anatomy, and the fixture cannot yet isolate whether low sky response or backlighting dominates. Add daylight no-direct/no-sky and direct-only/sky-only/bounce-only ablations, using the existing shader controls and scene environment intensity; the latter is not a switch of the PMREM binding. Preserve exposure, pose, view and asset identity. Each new readback records patch mean RGB, luma-code distribution and display channel endpoints. Fixed patches are reviewer-selected for this baseline only; reinspect after geometry/camera changes. They are not subject masks, HDR clipping measurements or aesthetic scores. Tone mapping and material response are nonlinear; do not sum these display-space measurements as radiance. The original renders remain the authority for qualitative review. Existing gameplay lights, coat shaders, overcast ownership (WG-04 #531) and scene integration (WG-08 #539) remain unchanged. No actual-game lighting fix is claimed. New ablation evidence must be verified before targeted changes; coordinate with PB-09 #533.

## PB-10D: bounded reflected-snow candidate and corrected capture origin

PR #552 passed six workflows. Inspected [WebGPU](https://github.com/wvsever/IceCrisis/actions/runs/52606785419/artifacts/18181547537) and [node WebGL2](https://github.com/wvsever/IceCrisis/actions/runs/52606785419/artifacts/18182317069) exact-head artifacts, head `81c577c078850aea23385e2b74c74ba4b2df7d19`. All 13 original PNG digests matched their respective receipt on each backend. WebGPU cheek/flank encoded luma means: combined 139.9/133.3; no-direct 139.9/133.3; no-sky 92.8/73.4; direct-only 0/0; sky-only 99.2/103.4; bounce-only 92.8/73.4. The direct-only image shows a dark camera-facing subject with a lit rim, not a failed draw. Sky gives blue fill; snow bounce gives warmer lower-hemisphere fill. No direct illumination reaches these two reviewed patches. These are display-referred readings, not additive radiance or measurements of the whole character.

The WebGL2 PNGs were vertically inverted: the recorded cheek patch sampled snow/background. Do not compare prior WebGL2 regional readings against WebGPU. Correct node WebGL2 row order before hashing the normalized display frame, sampling and displaying it; retain a separate native-byte hash and native/display origins. The neutral-hidden stage checks dark background above bright snow as an orientation witness. This fixes the review readback, not the playable renderer.

Candidate: `snowLight` assumes 50% effective visible snow; an extensive snow-covered floe may supply more of the lower hemisphere than that baseline. Evaluate 75% (1.5× existing daytime bounce strength), bounded to 0–100% coverage (0–2×), with the original ground radiance/chromaticity and unchanged sky, direct light, camera, pose, coat, exposure. The existing night balance is unchanged. The value is an explicitly provisional artistic coverage assumption, not measured geometry, not an extra character light. Compare dry daylight, wet daylight on snow and dry golden hour with paired baselines; record regional luma changes, tails and endpoint counts and verify input equivalence. The same candidate is evaluated on actual WebGPU and node WebGL2. Group capture cases by profile to avoid repeated PMREM bakes. Do not use brighter alone as the acceptance criterion: inspect cheek/muzzle, silhouette, fur detail, paw contact and wet state against original PNGs. No gameplay change yet; runtime application requires actual floe/water view-factor evidence and coordination with PB-09 #559 and WG-04 #555; #574 already owns overlapping scene changes. Source candidate is not yet a qualified artistic improvement.

## PB-10E: spatial gameplay snow reflection

PR #581 merged; the completed [software graphics run](https://github.com/wvsever/IceCrisis/actions/runs/52618196780) and five other workflows succeeded at head `b853cefb036731270b8d392547d70aba68c6f5a5`; a later rerun was queued when inspected. Downloaded both [WebGPU](https://github.com/wvsever/IceCrisis/actions/runs/52618196780/artifacts/18185038785) and [node WebGL2](https://github.com/wvsever/IceCrisis/actions/runs/52618196780/artifacts/18185874676) artifacts, verified 16 PNG SHA-256 hashes per backend against the receipt and visually inspected matched candidate/baseline frames. The normalized orientation is now correct. WebGPU encoded luma means, not physical luminance:

| Pair | Cheek baseline → candidate | Flank baseline → candidate |
|---|---:|---:|
| Daylight dry | 139.88 → 153.42 | 133.33 → 144.30 |
| Daylight wet | 118.84 → 132.47 | 122.92 → 133.99 |
| Golden hour dry | 81.32 → 88.14 | 79.54 → 84.57 |

Node WebGL2 values differ by at most 0.05 code in these paired regional means. No candidate patch pixel reaches a 255 channel endpoint in either backend; this is not proof of no HDR clipping everywhere. The candidate improves the camera-facing coat without changing direct shadow placement. Golden hour remains dark by design in this review stage. No production or physical-device qualification follows from the fixture.

Integrate the bounded candidate via shared SceneView: estimate projected lower-hemisphere coverage from a representative rendered bear centre (root plus existing capsule-centre offset) and the already interpolated moving course floe poses. A fixed 48-point midpoint quadrature (4 rings × 12 azimuths) uses equal projected-solid-angle weights, a conservative radius broad phase, convex outlines, softened edge membership, and max-union accumulation to avoid counting the same angular sample twice. Treat each collision outline as snow-bearing ice at its authored top, not actual snow material coverage or a full ray trace. Water is not snow. Exclude distant scenery and surfaces above the sample origin; self-occlusion, cast shadows, specular water and detailed snow patterns are not measured. This is a bounded presentation estimate, not physical photometry or new authoritative geometry.

The existing mode attenuation is retained, with a daytime coverage multiplier of min(coverage, 0.75)/0.5 (0–1.5). Daytime initializes at the first actual pose and uses a frame-rate-independent exponential transition at 5/s. Night retains its authored mode-only bounce, initial value and original smoothing. No fur shader, global sky/film, model, simulation or camera changes. Both backends share the same integration. The cost is fixed samples per nearby course floe; no per-frame GPU queries or new assets. Tests cover interior, edge, water, altitude, rotated/drifting poses, overlap, soft edges, mode limits and timestep behavior; actual runtime performance and full replay/visual qualification remain outstanding. #574 and #595 touch SceneView but preserved the old bounce hunk at inspection; recheck conflicts before merge. PB-09 and WG-04 retain shader/global-light ownership. DEV/TST/PRD asset identity and publication are unchanged.

## PB-10F: presented gameplay snow-lighting evidence

PR #613 merged; all six completed workflows passed at `d23f1a63d0c9250822581527372dadd74a9b3627` ([game QA](https://github.com/wvsever/IceCrisis/actions/runs/52631092827), [software graphics QA](https://github.com/wvsever/IceCrisis/actions/runs/52631093122)); a subsequent rerun was queued. The prior fixture comparison did not verify actual gameplay coat inputs. This increment records debug-only receipts of the pose/time, coverage, mode target, prior and smoothed response, profile multiplier and actual shared coat uniform values. Native evidence is published only on successful presentation, and legacy evidence after its render calls complete. Reset clears previous bounce/history to avoid carrying recovery lighting into a new spawn. Night starts with its authored initial value. No extra light, shader, simulation, model, workflow or replay frame changes.

Reuse existing actual DOM-controlled static-build witnesses: the full WebGL2 recovery replay (spawn, charge, launch, airborne, splash, swim, climb and return to ice) and GPU-10 short paired playable WebGL2/WebGPU replay (walk, charge, launch, catch attempt and landing/water outcome). Opt-in collection obtains one receipt per existing frame, validates coverage from the recorded rendered origin/time and interpolated course poses, independently calculates scalar smoothing and compares actual coat inputs. Require continuity, complete tick coverage, corresponding screenshot metadata and reset clearing. Summaries and receipts are attached to the existing build-bound JSON. No new browser sessions, screenshots, replay ticks or workflow jobs. Existing catch screenshots also carry the latest receipt. Not full native swim/climb qualification; the short native tape may not exercise all modes. Existing full recovery replay is WebGL2 only. The exact-head tests and screenshots have not yet been executed/inspected for this increment. This is debug/verification infrastructure, not an artistic or hardware claim. Coordinate overlapping SceneView/game work with #618 (recovery history must accept uninitialized bounce) and #574; GPU-10 receipt inventory and polar night qualification remain owned by WG-09/WG-04.
