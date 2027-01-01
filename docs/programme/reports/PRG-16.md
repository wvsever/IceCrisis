# PRG-16 — Independent photographic rendering integration review

**State, 2027-01-01.** DEV, second independent workstream review; three historical originals inspected, current-head integrated capture requested but not verified; physical GPU performance unverified. No release, PRD promotion or merge approval gate. Reviewer did not implement the rendering modules assessed here; same repository account, not a separate security identity.

Source inventory at [da04cf59](https://github.com/wvsever/IceCrisis/commit/da04cf59f59eba54b906a45a8c37b12b9a996bbd). Follow [root policy](../../../AGENTS.md), [engine architecture](../../../arctic-engine/docs/architecture.md), [INT-01](INT-01.md), [AR-13](https://github.com/wvsever/IceCrisis/issues/802), [AR-14](../../../games/arctic-leap/docs/advanced-rendering-programme.md), [PERF-06](PERF-06.md) and [AE-10](../statements/AE-10.md). This is the cross-game photographic extension of INT-01's existing regression register, not a second capture system or acceptance authority.

## Shared photographic benchmark

Use the existing [64-view catalogue](../baselines/views.json) and [capture/compare tools](../baselines/README.md); REF games.capture accepts the 11 existing parts. No new pre-refactor capture requirement. For a relevant change use the smallest complete affected part, reuse retained evidence with identical inputs, and compare on the same backend/device/browser/settings. Run all parts after meaningful integrated waves, not every PR. Preserve normal camera/HUD and authoritative hazards; diagnostic close-ups, photo-mode and experimental path-traced images are separately labelled.

| Game / existing part | Principal photographic witnesses | Owners |
|---|---|---|
| Arctic Leap / arctic-leap, arctic-leap-light | Spawn/run/water, daylight/overcast/golden-hour/aurora; Frost close-ups via visual.capture; motion sequences for jump and swim | PRG-03–10, 13 |
| Ice Race / ice-race-pack-ice, harbour, slalom, passage, fjell (full catalogue IDs) | Waterline, wakes, boats, glaciers, harbour materials, distant silhouettes, speed and geometry transitions | PRG-02–07, 10–13 |
| Last Bear Standing / last-bear-standing | Start, sunward, close, jump, swim, crack, storm, above: coat density, contact, snow, ice, readability | PRG-03–10, 13 |
| Arctic Rescue / arctic-rescue | Start/play/sunward/crack/cub/storm/station/above: cub proportions, snow, station, rescue readability | PRG-03–13, 3D Factory |
| Last Ice / last-ice-1, last-ice-2 | Shore/beach/hall/pool/station, thin/deck/hold/engine/bridge: interiors, lighting transitions, ice, ships, architectural materials | PRG-02–07, 11–15 |

The existing 1280×720 set is a repeatable gameplay comparison, not the ceiling on photographic quality. The existing Frost VPT profile supplies 1920×1080 originals; select full-resolution witnesses for fine fur, optics and temporal defects when needed. Use sequence frames for temporal stability (stills cannot demonstrate it).

Assess each applicable dimension as improved / unchanged / regressed / unverified; record visible reasoning, not an arbitrary combined numeric score. Review direct/indirect light, contact and reflective coherence, exposure and colour, snow/ice optical depth, water/wakes/refraction, sky/volumetrics, adult anatomy/groom, dynamic effects, terrain/architecture, temporal stability, composition and gameplay readability. Prioritize visible defects at gameplay distance, then diagnostic issues. Compare matched before/after originals, with unchanged seed, tick/replay, camera, projection, resolution, quality, exposure, light, history warmup, asset revision unless it is the variable under test. Record any intentional changed variable. A photo reference guides plausibility, not pixel equality.

References: existing [F01–F05](../../../games/arctic-leap/docs/adult-polar-bear.md#external-photographic-references-links-only) include dated 2013 mother/cub photographs by Rolf Stange and Asgeir Helgestad and gallery candidates with uncertain identity/year. [Queen Without Land gallery](https://www.articlight.com/queen-without-land) and [captioned photographs](https://theconversation.com/searching-for-misha-the-life-and-tragedies-of-the-worlds-most-famous-polar-bear-137344) are link-only sources; source pages checked, images not independently opened in this review. Select matched natural light/species/scale and record photographer/date/license/confidence. For landscape, ice, storms, interiors and ships, use relevant Arctic Factory source records and add verified source links per observation; no third-party copies, tracing or inferred capture metadata.

## Original witness inspected

Reused [trusted successful REF receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-f207e630-2cd1-4b72-8438-03e9aeaf24b3.json), [run 53048885144](https://github.com/wvsever/IceCrisis/actions/runs/53048885144), attempt 1, checkout 8c0e405aa2d9add73d40de91f8190ed8480feec4, artifact 18365790214 (expires 2027-01-07 22:49:09 UTC). Downloaded the ZIP and verified SHA-256 89e396adbbccfa93fcb494d5d033d241113fe7ff1dd4b1cd8cbcb0929576ba1c; extracted original PNGs and matched their SHA-256 to receipt before opening both. Settings: software WebGPU (not physical verification), 1920×1080, DPR 1, low quality, daylight, steady camera, seed 20261227, Chromium 153.0.8010.12. DEV Frost revision e2b7ec1689c2fe05ddf0c4c14af29b432ba9a34bcf201d95e37883db7dc19de9; GLB 493f6f32ec488970f829a7ca326e3072f96830895c18e130dc12a90ecbc556ad; levels 30b4d3642f036560bb3c0045f68a06e34d2ebe9c6c6c5b13f4fe4a32f522d990. Paths in receipt are canonical. No claim these are current-main or highest-quality pictures.

| Case (original opened) | SHA-256 | Bytes |
|---|---|---:|
| anatomy/pb-preview-face | 86843348d96eeae7916330b764752327d5fbbcfa4130a25833a5bd083eec7e38 | 2175865 |
| anatomy/pb-gameplay-steady | eaf1ac7c62422c20914ac86fba4b44c4a197a58e5b0634391b86c2a0025e9b55 | 2541380 |

Positive: gameplay frame has readable floe boundaries, route, HUD and coherent blue sky fill; close-up has a recognizable bear silhouette with visible fine edge hairs and distinct eye/nose. Defects below are visual observations of that historical revision, not proven defects on today's main; no matched newer candidate has yet been inspected.

## Photographic defect register (INT-01 extension)

Severity: high = strong loss of photographic illusion or gameplay readability, medium = visible localized artifact, low = refinement. Separate observed historical defects from architectural risks and missing evidence. Close by linking corrected exact revision and an inspected comparable original or sequence. Existing AR-13/PERF-06 items retain their identity; do not close them by inference.

| ID | Component / evidence | Severity / state | Visible correction and owner |
|---|---|---|---|
| PRG16-V01 | Frost face, historical face PNG above | High / observed historical | Coat appears uniformly brushed with conspicuous parallel bands on forehead and cheeks; vary strand directions/density/length, separate guard and underfur, soften transitions. PRG-08 + 3D Factory; PRG-09 for dynamics only if sequence supports it. |
| PRG16-V02 | Frost face, same PNG | Medium / observed historical | Dark eye and nose read like smooth glossy inserts; refine eyelid contour, local coat/skin boundary and restrained wet specular. PRG-08 + 3D Factory; PRG-03 for light. |
| PRG16-V03 | Foreground ice in face and gameplay PNGs | High / observed historical | Pale straight hairline intersections over smooth saturated cyan patches read as drawn lines. Add physically scaled fracture depth, edge irregularity and snow-to-ice optical transition; preserve actual gameplay crack visibility. PRG-06 with PRG-04/05. |
| PRG16-V04 | Mid-ground central berg in face PNG; gameplay horizon | Medium / observed historical | Broad angular flat faces and abrupt hard waterline on central distant berg contrast with more detailed right berg; improve geometric stratification, submerged foot and contact optics without moving gameplay collision. PRG-11 + Arctic Factory; PRG-05/06. |
| PRG16-V05 | Gameplay PNG | Medium / observed historical | Repeated similarly rounded floe silhouettes and uniform surface treatment emphasize the procedural course. Improve surface/edge diversity within authoritative floe outlines. PRG-06 + Arctic Factory. |

## Integration risks and evidence gaps

| ID | Source / affected specialists | State and proposed action |
|---|---|---|
| PRG16-I01 | INT-01: NOW and client wind/haze/reflection globals; PRG-01/03/04/05/07 | Reported architecture debt at INT-01 revision 17f46090; verify current sources, pass one frame context instead of adding second environment state. |
| PRG16-I02 | AR-14, engine architecture: inactive FFT/strands/GTAO/temporal/spindrift/culling; PRG-02/03/05/08/09/10/13 | Source inventory, not runtime verification. Activate reusable code before adding replacements; confirm actual passes and real game consumers. |
| PRG16-I03 | Shared linear-light/finish contract; PRG-03/04/05/06/07/13 | Integration risk: double tone mapping, double fog/indirect bounce and inconsistent exposure. Check one final finish and same frame inputs; compare interiors and snow in sun/shade. |
| PRG16-I04 | PRG-02/04/11/13 | Integration risk: visibility, reflections and shadow culling must agree on geometry and temporal history. Check near/far and moving viewpoints including reflective water. |
| PRG16-I05 | PRG-05/06/09/10 | Integration risk: competing foam/wetness/snow fields and displacement inconsistent with authoritative height. One environment/event contract, one owner per resource; gameplay tape unchanged. |
| PRG16-I06 | PERF-06, REF receipt failed for newer Frost despite green workflow | Evidence gap, not proven PNG corruption. Reuse PERF-06 investigation and terminal receipt; no duplicate retry solely for green evidence. |
| PRG16-I07 | INT-01, PRG-15 | Physical GPU timings/appearance unverified. Measure combined feature configuration on real integrated/dedicated adapter where available, same replay and quality; record CPU and per-pass GPU time, frame p50/p95/p99, memory, startup and resource stability. Software is correctness evidence only. |
| PRG16-I08 | PRG-14/13/03/04 | Experimental path-traced reference is not gameplay renderer; compare material/light discrepancies with matched camera, don't replace Three.js renderer or label compute as hardware RT. |
| PRG16-I09 | All games | Current-head matched images, independent photographic comparisons, movement sequences and cross-feature evidence not yet inspected. All remaining benchmark dimensions unverified. |

Open specialist PR snapshot: [#1086](https://github.com/wvsever/IceCrisis/pull/1086) GI, [#1087](https://github.com/wvsever/IceCrisis/pull/1087) visibility, [#1088](https://github.com/wvsever/IceCrisis/pull/1088) graph, [#1089](https://github.com/wvsever/IceCrisis/pull/1089) reflection, [#1090](https://github.com/wvsever/IceCrisis/pull/1090) atmosphere, [#1091](https://github.com/wvsever/IceCrisis/pull/1091) ice, [#1092](https://github.com/wvsever/IceCrisis/pull/1092) ocean, [#1093](https://github.com/wvsever/IceCrisis/pull/1093) fur, [#1094](https://github.com/wvsever/IceCrisis/pull/1094) particles. These are review targets, not merged/qualified claims. PRG-11–15 also covered by the benchmark; recheck current heads before comparing.

## Continuous review procedure

1. Read latest main and overlapping PRs. Specialists own implementation; PRG-16 records findings with exact original artifact path/hash, expected appearance, affected game/case, revision/dependency hashes, severity, owner, proposed correction and status.
2. Use existing [REF agent instructions](../../../remote-factory/docs/agent-instructions.md) and enabled operations, or retained exact-input evidence. Verify terminal receipt, original bytes and observed backend; inspect originals. No speculative custom orchestrator or mandatory new checks.
3. For each changed feature and likely interaction, compare complete relevant parts; retain matched originals per project storage policy and record expiry. Use before/after post-refactor revisions, not retrospective pre-refactor requirements. A real photograph is a separate artistic reference, not a replacement game screenshot. Annotate differences without modifying the originals.
4. Send actionable findings to the specialist through the relevant PR/issue. Verify corrected appearance in the next comparable evidence set; performance evaluation belongs to PRG-15. Regression register remains advisory during rapid DEV work. Merging does not mean accepted, and no work waits for PRG-16 approval.

No build or runtime modifications in this report; no tests/builds executed, new render requests or physical GPU tests. Historic source and originals are not a current integrated acceptance baseline. The next review should prioritize fur/face and ice optical depth, then the combined light/water/atmosphere pass interaction and game-level matched comparisons.

## Increment 02 — glacier optics and integrated programme review (2027-01-01)

Source review pinned to [5ce4c6bd](https://github.com/wvsever/IceCrisis/commit/5ce4c6bd02cca8ffbcad34b0697154dd9b780f73). PRG-16.01 [#1102](https://github.com/wvsever/IceCrisis/pull/1102) merged. At this snapshot 14 of PRG-01–15 first-increment PRs report merged; PRG-07 [#1090](https://github.com/wvsever/IceCrisis/pull/1090) remains open. Merge metadata and PR descriptions are source evidence only, not independent runtime validation.

| Programme interface | Observed first increment / implication |
|---|---|
| PRG-01/02 [#1088](https://github.com/wvsever/IceCrisis/pull/1088), [#1087](https://github.com/wvsever/IceCrisis/pull/1087) | Compute/render hazard boundaries and isolated indirect raster witness; live game GPU-driven submission still unverified. |
| PRG-03/04 [#1086](https://github.com/wvsever/IceCrisis/pull/1086), [#1089](https://github.com/wvsever/IceCrisis/pull/1089) | Bounded diffuse AO approximation and planar reflection confidence/fallback; not full GI, SSR or probe transport. Check contact and roughness coherence before additional passes. |
| PRG-05/06 [#1092](https://github.com/wvsever/IceCrisis/pull/1092), [#1091](https://github.com/wvsever/IceCrisis/pull/1091) | Arctic Leap FFT shading detail and wavelength-dependent ice transmission; water height unchanged, neither full spectral ocean across games nor volumetric ice. Verify lighting/optical integration. |
| PRG-08/09 [#1093](https://github.com/wvsever/IceCrisis/pull/1093), [#1098](https://github.com/wvsever/IceCrisis/pull/1098) | Existing simulated locks extended, with guard/underfur proxies and stable history/wetness/snow. Not activation of the diagnostic strand solver; assess the actual gameplay coat, avoid competing solvers. |
| PRG-10 [#1094](https://github.com/wvsever/IceCrisis/pull/1094) | Deterministic bounded particle admission; indirect compaction and expanded interaction still open. |
| PRG-11/12 [#1097](https://github.com/wvsever/IceCrisis/pull/1097), [#1096](https://github.com/wvsever/IceCrisis/pull/1096) | Terrain residency foundation not yet active in games; roof wetness/frost illustrative, not full Factory structure integration. |
| PRG-13/14 [#1095](https://github.com/wvsever/IceCrisis/pull/1095), [#1099](https://github.com/wvsever/IceCrisis/pull/1099) | Temporal foundations moved; no live TAA. Experimental static diffuse tracer remains opt-in, not ordinary rendering or portable hardware RT. |
| PRG-15 [#1100](https://github.com/wvsever/IceCrisis/pull/1100) | Percentile caching: isolated CPU microbenchmark, single-read case slower; no integrated GPU speed claim. |

Several PR descriptions explicitly disclose unavailable local build/browser execution. Do not infer the checks subsequently ran merely because they merged. This review did not execute builds or confirm integrated exact-head tests.

### Verified original Arctic Factory witness

[Trusted REF receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-c7044067-d40d-4ea2-b2ef-ef1f6b5c85db.json), SUCCEEDED, artifact 18373250445 (expires 2027-01-15 01:26:01 UTC). Downloaded the ZIP (2,597,181 bytes; verified SHA-256 6c244b85cfa8865c3c3181a59b1b49d153d1415b0a2aef834cc55b189f07ad00). Extracted, verified and opened the original 1920×1080 PNG (2,543,394 bytes; SHA-256 413d5fe9ba5aeb116b08c89761f8f76730ffff03496d6829db7e3ab372a91c3a). Original path: `fjord-glacier--golden-hour.png`. Source/package commit 8c0e405aa2d9add73d40de91f8190ed8480feec4; scene AF-LANDSCAPE-001 revision r-1e5c4f98f804f6525087ae62bd5a9d1c; resolved layout SHA-256 5bf5d86b55a8957faf809b794ac32a7634a4c9f0a05913bafc5b440ef62ecf85. Companion JSON reports actual WebGPU, SwiftShader fallback adapter, Chromium 153.0.8010.12, renderer 188, AgX, camera (-500,16,-6520) targeting (-660,42,-7040), vertical FOV 40 degrees, golden-hour sun azimuth 318/elevation 9 degrees, 26,000 lux and EV100 11.7. This is Factory runtime, not gameplay or physical GPU evidence.

Positive: irregular glacier relief, layered blue crevasses, mountain snow distribution and colour-consistent water reflections give a convincing large-scale composition. The glacier has considerably more geometric detail than the previously inspected gameplay berg, but the scenes/cameras differ; this is a qualitative observation, not a matched before/after improvement. Retain the detailed Factory content rather than simplify it to gain speed.

| ID | Region and observed appearance (original above) | Severity/state | Correction / owner |
|---|---|---|---|
| PRG16-V06 | Glacier base, nearly entire width: long hard horizontal contact with dark water, limited visible small-scale wash, debris and wet-edge transition | High / observed historical | Improve submerged edge, variable contact shadow, wet ice and local slush/brash/foam where scene conditions warrant. PRG-04/05/06 + Arctic Factory; preserve actual geometry. |
| PRG16-V07 | Centre/right crevasses: blue cavities and grey-blue faces often have similar smooth sheen; vertical structures repeat in scale | Medium / observed historical | Vary optical path and strata, facet roughness and crevasse scale; compare same camera under overcast and grazing golden light. PRG-06/11 + Arctic Factory. |
| PRG16-V08 | Far peaks at upper centre/right: dark relatively crisp silhouettes against a nearly uniform pastel sky; weak sense of air between terrain layers | Medium / observed historical | Evaluate height/distance scattering with shared sky/light inputs; retain natural horizon softness without fogging nearby glacier detail. PRG-07/03. |
| PRG16-V09 | Foreground water: broad, similarly scaled horizontal ripples and soft reflected bands | Medium / observed historical | Evaluate multi-band normals and angular roughness with matched waterline/horizon views; do not infer wave dynamics from a still. PRG-05/04. |

These are aesthetic findings, not measurements of physical errors; no external reference photo or newer matched Factory capture was independently inspected. Existing historical Frost failures remain open: newer receipts rf-6ab1f5a1-f63d-4c80-a765-0b623d5e0849 and rf-7b6e2d90-4c18-4af3-9d62-2e5b07a1c843 report FAILED/ARTIFACT_CORRUPT with empty artifact lists. Do not infer that the newer fur is visually worse or retry those failed operations without diagnosing the binding mismatch.

### First integrated current-head capture request

Submitted one authorized DEV `games.capture` request for the complete `last-bear-standing` part (8 views, actual WebGPU required) at exact base 5ce4c6bd02cca8ffbcad34b0697154dd9b780f73. [Request file](https://github.com/wvsever/IceCrisis/blob/258391ad4624c15eb58b7d7ac9a66d341b1f6ea5/factory-requests/rf-8e620aec-5574-42bd-a5d3-654f21729cb8.json), request ID rf-8e620aec-5574-42bd-a5d3-654f21729cb8. The request commit was observed; terminal receipt and original pictures have not yet been verified. Read the [response path](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-8e620aec-5574-42bd-a5d3-654f21729cb8.json) when it exists; don't submit duplicate requests. Selected the complete part because it exercises fur, contact, reflections, ice, weather and readability together. No new runner, workflow or merge gate. No physical GPU evidence. This review does not certify PRG-01–15.
