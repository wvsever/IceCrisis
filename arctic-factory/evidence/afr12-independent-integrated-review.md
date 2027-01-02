# AFR-12 — Independent integrated photographic review

DEV only, 2 January 2027. Extends [AF-QA](../workstreams/af-qa.md), [visual qualification](../docs/acceptance.md) and the [CPU-first programme](../docs/cpu-cloud-improvement.md); not a new acceptance authority or a prerequisite for routine DEV merges.

## Review cycle 001: integrated main

Source checkout: [01e98b0d3157df5b2ad52fc6856b3cc368484f9c](https://github.com/wvsever/IceCrisis/commit/01e98b0d3157df5b2ad52fc6856b3cc368484f9c). Independent reviewer selected the front camera and neutral overcast to expose geometry and material deficiencies without strong directional light. This is a new baseline, not a matched comparison with earlier clear-daylight images.

| Field | Observation |
| --- | --- |
| Scene | AF-LANDSCAPE-006 / AF-LANDMARK-001 |
| Case | office-front / neutral-overcast / requested WebGPU |
| Request | [rf-8718cbaa-2f1e-4e31-bd6d-7658f8e5a123](https://github.com/wvsever/IceCrisis/blob/remote-factory/requests/afr12-independent-20270102/factory-requests/rf-8718cbaa-2f1e-4e31-bd6d-7658f8e5a123.json) |
| Trusted receipt | [response](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-8718cbaa-2f1e-4e31-bd6d-7658f8e5a123.json), observed ACCEPTED at 2027-01-01T23:19:04Z |
| Resolved layout SHA-256 | bdd30710e42bcaf08bc47abd7b5bcba8f639e30b48cdd268ac7c25996ad7553a |
| Original PNG, actual backend, timing | Pending terminal receipt and verification |
| Reference | Owner's July 2024 and April 2026 Street View screenshots and subsequent corrections, indexed in [Aguilonius review](../docs/aguilonius-photo-review.md); source photo bytes not available to this reviewer in this session |
| Verdict | Not assessed; no fresh visual defect or photographic improvement verified |

The reference is an architectural visual benchmark, not a surveyed reconstruction. Preserve the fictional Arctic surroundings and distinguish seasonal adaptation from architectural errors.

## Defect register

IDs are stable within this review. A historical observation or a feature to verify is not a new observed defect. Severity is assigned only after inspection (critical: wrong identity or major regression; high: conspicuous visual mismatch; medium: visible local issue; low: minor close-up issue). Use pending/unassessed rather than assigning a fictitious score.

| ID | Component / issue | Status / severity | Evidence and revision | Reference and corrective action | Responsible |
| --- | --- | --- | --- | --- | --- |
| AFR12-001 | Integrated headquarters appearance | Pending / unassessed | Cycle 001 request, original pending | Compare owner photographs; inspect complete front and obtain additional viewpoints | AFR-12, AFR-10 |
| AFR12-002 | Staggered white panel seams, full circular street windows with horizontal transoms, single shuttered opening in long black wall, perpendicular glazed entrance | Regression check pending / unassessed | [Historical architectural record](../docs/aguilonius-photo-review.md), not newly inspected | Preserve these owner-corrected features at relevant LODs; route observed regressions to geometry specialist | AFR-04 |
| AFR12-003 | Glass neutrality, blinds, recessed glazing, brick, plinth and roof photovoltaic definition | Review pending / unassessed | Historical defects and subsequent candidates in architectural record; integrated result unverified | Compare matched close-ups under neutral and directional lighting; avoid changing openings to fix materials | AFR-01, AFR-02 |
| AFR12-004 | Vegetation, snow clearance, contacts, charging posts and fixtures | Review pending / unassessed | Cycle 001 plus future terrace/street/chargers/yard views | Inspect site details against reference; distinguish Arctic snow from real Belgian site | AFR-03, AFR-05, AFR-06, AFR-09 |
| AFR12-005 | Capture coverage gap | Confirmed contract limitation / medium review impact (not a visual defect) | [Operation contract at review SHA](https://github.com/wvsever/IceCrisis/blob/01e98b0d3157df5b2ad52fc6856b3cc368484f9c/remote-factory/contracts/operations.json) | Existing allowlist has seven office and eight fjord cameras, two scenes; arbitrary asset/roof/interior coverage not exposed. Reuse AFR-04/10 camera work; no second capture service | AFR-10 |
| AFR12-006 | Terrain, mountains, sea ice, coastline and water | Review pending / unassessed | AF-LANDSCAPE-001; no independent originals yet | Neutral overview, waterline, glacier, ridge, coast and seam, then game viewpoints and licensed real Arctic photo references | AFR-05, AFR-07, AFR-08 |
| AFR12-007 | Static buildings, ships, harbour assets and vehicles | Review pending / unassessed | Exact scene/asset revisions and original captures not yet selected | Select existing maritime scene and representative objects; driven vehicles belong to 3D Factory; use existing game capture paths | AFR-09, AFR-10, 3D Factory where applicable |
| AFR12-008 | Integrated generation and rendering cost | Pending / unassessed | No independently measured sample | Compare like-for-like CPU time, RSS, output bytes and runner cost; never infer GPU performance from software adapter | AFR-11 |

For each new observed defect append exact source/scene/asset revisions, case ID, original PNG path/dimensions/SHA-256 and receipt/artifact, region or coordinates, photographic reference ID/date/access rights, severity, proposed correction, responsible specialist, and matched post-fix evidence. Preserve prior evidence when a defect is reopened or superseded.

## Concurrent work and integration

Open specialist PRs observed at the initial checkout: [#1269 AFR-02](https://github.com/wvsever/IceCrisis/pull/1269), [#1270 AFR-04](https://github.com/wvsever/IceCrisis/pull/1270), [#1271 AFR-01](https://github.com/wvsever/IceCrisis/pull/1271), [#1272 AFR-07](https://github.com/wvsever/IceCrisis/pull/1272), [#1273 AFR-08](https://github.com/wvsever/IceCrisis/pull/1273), [#1274 AFR-03](https://github.com/wvsever/IceCrisis/pull/1274). Their descriptions and changed paths were inspected; not merged or independently visually verified at this review point. The AFR-04 layout/workflow and AFR-03 comparison/lighting changes are integration-sensitive: retest camera and lighting identity when both are integrated. No overlapping file edits in this increment. AFR-05/06/09/10/11 implementation documents were not located on this pinned main; their supplied scopes are coordination inputs, not evidence of delivered code.

The earlier architectural review records a lost change caused by merging a PR into an earlier topic branch (#1228/#1229). Avoid repeating it: inspect current main and actual merged source, not individual PR status. Do not copy specialist material, terrain, water or lighting logic into a reviewer-owned implementation.

## Repeatable independent review

1. Pin new main SHA and actual dependency closure; inspect relevant merged changes, open PRs, and existing camera/lighting definitions. Choose a bounded fresh REF request or run the existing local CPU route; never duplicate all specialist capture jobs.
2. Retrieve the terminal successful original through [REF instructions](../../remote-factory/docs/agent-instructions.md). Verify archive and PNG SHA-256, dimensions and actual backend; open the original, not only a contact sheet. No synthetic or AI-enhanced substitute. Keep large files in authorized project storage with a manifest. Record expiry and storage location.
3. For architecture inspect front, gable, street, terrace and overview; add roof, basement, garage and entrance when their cameras are available on main. For each category choose existing documented views and real references. Do not extrapolate hidden features from a single view. Do not redistribute restricted owner photos.
4. Match camera transform, FOV, resolution, lighting/exposure, scene seed, backend, toolchain and LOD for before/after; document intended changes and any unavoidable mismatch. Separate Cycles CPU reference quality, software WebGPU results and actual game screenshots. No pixel equality across unlike settings.
5. Record observed defects with severity and specialist; verify the corrected architectural features, visual boundaries and gameplay/collision contracts. Run existing scoped geometry, material, scene, runtime and affected-game tests as relevant; new regression tests belong with the defect's owning implementation or a demonstrated shared integration gap. Do not make a green test an artistic verdict.
6. Reinspect the matched original after integration on main. Close only the defect actually verified; preserve remaining limitations and avoid claiming aggregate photographic acceptance from one view. DEV progress does not wait on formal PRD acceptance.

## Limitations of this increment

Repository source and PR metadata were read through the GitHub connector. Local checkout failed (GitHub DNS unavailable in this container), Blender is not installed, and source photographs were not accessible. No local render, game start, runtime benchmark, regression suite or new matched comparison was executed. REF accepted the request but has not provided an original at the recorded observation. This is a documentation-only register and independent baseline request, not a claim of completed AFR-12, software adapter qualification, physical GPU performance or release acceptance. No source geometry, materials, gameplay, collision, stage guards or renderer changed.


## Cycle 002 — original baseline inspected, integrated candidate requested (2 January 2027)

Cycle 001 is now SUCCEEDED ([run 53221308514](https://github.com/wvsever/IceCrisis/actions/runs/53221308514), attempt 1; trusted response updated 00:15:18 UTC). This reviewer independently downloaded artifact 18434521115, checked the ZIP digest and CRC, verified both manifest and case-receipt SHA-256, verified PNG format, size, hash and dimensions, and opened the unmodified original. No AI processing. The original is the historical baseline, not a render of today's main.

| Evidence | Value |
| --- | --- |
| Scene checkout | 01e98b0d3157df5b2ad52fc6856b3cc368484f9c |
| Scene revision | r-e4836f1fdb021179d9f1eb72395bcdad |
| ZIP | 2,727,718 bytes; SHA-256 a59d0d0021d0d81fb65d6b3ddc8297a810ecc2e265f602a600f84097a1709c5e |
| Original | office-front--neutral-overcast.png; 1920 × 1080; 2,670,724 bytes; SHA-256 f6f08a70961e4ae9efec9d3667c72dbf47aaed484122e19c273696041d8ec5b2 |
| Manifest | SHA-256 5aefa68e7b7b1e6c8f2ad9d21b08f53605a61a7c14f219740d34755fc1957585 |
| Case receipt | SHA-256 62445e90bf0826edecc5b8fe5ef3820aad67047f417ff9c12c5f0992fb42be35 |
| Backend | Actual WebGPU, Google SwiftShader software adapter, no compatibility mode; Chromium 153.0.8010.12, Three renderer revision 188, AgX |
| Camera | position [46,5,-3739], target [35,7.3,-3716], vertical FOV 43°, near 0.2, far 14000; office LOD0 |
| Exposure / viewport | EV100 12.4; 1920×1080, DPR 1; timeSeconds 0 |
| Retention | REF artifact expires 2027-01-16 00:14:48 UTC; locally extracted original, durable project storage not established |

The same PNG hash is independently reported by AFR-02 in #1287; this reviewer submitted a separate request and independently verified and inspected the bytes, but does not count identical bytes as independent visual conditions or a second different image.

### Direct observations from original (not a side-by-side reference comparison)

The parking-side elevation is recognizable: four lower rectangular windows, terrace rails, stair, three basement windows and separated roof panel outlines. The street-side circles, shutter, perpendicular entrance and full gable pattern cannot be verified from this camera. The owner's photographs remain unavailable in this session; severity below is an artistic judgment against photographic plausibility, not a measured deviation from the real building.

| ID | Region / observed defect | Severity | Proposed correction and owner |
| --- | --- | --- | --- |
| AFR12-009 | Lower wall snowbanks have abrupt angular peaks and unnaturally sharp contours; foreground cleared patches have hard irregular boundaries | High | AFR-05: smoother multiscale accumulation and material transitions; preserve clearance |
| AFR12-010 | Four lower windows have flat opaque-looking grey/dark panes and inconsistent interior depth | High | AFR-01: inspect matched candidate optics; distinguish actual shutters from glazing |
| AFR12-011 | Overcast facade and ground contacts have limited depth; some ground shadows look hard | High | AFR-03: inspect contact shadows and diffuse fill; retain neutral exposure |
| AFR12-012 | Roof modules appear very pale and uniformly reflective | Medium | AFR-02/01: inspect photovoltaic material and angular reflection at roof view |
| AFR12-013 | Brick pattern reads mechanically regular, with repeated dark joints | Medium | AFR-02: compare #1287 material candidate under identical framing |
| AFR12-014 | Left hedge presents a box-like silhouette; spruce foliage is visually planar in places | Medium | AFR-06: compare crown and volumetric shoot changes #1276/#1293 |
| AFR12-015 | Icicles repeat similar thin straight forms along eave and terrace | Medium | AFR-05/09: assess irregular lengths, clustering, attachment and optical response |
| AFR12-016 | Background mountain has credible macro-scale shape but comparatively uniform grey rock texture | Medium | AFR-07: verify dedicated fjord close and overhead views, not this distant background alone |

All eight observations are open historical baseline findings, not claims that current main retains the defects. Evidence for each is the verified original above; corrections remain with the designated specialists. No new source-geometry correction warranted before current integrated images.

### Observed performance (single capture, not a benchmark distribution)

The original receipt records 4 CPUs, packageLoadMs 1127, init 8 ms, textures 1264 ms, geometry 340 ms, setup 3361 ms, compile 1621 ms, frame 45690 ms and total 53272 ms; 645 draw calls, 22,679,976 triangles, 238 geometries, 32 textures. Four fitted shadow cascades at 2048, planar reflection 960×540. These are receipt-defined timing fields, not independent wall-clock profiling or hardware-GPU FPS. AFR-11 should compare the same camera, resolution, backend, and workload rather than lower quality to reduce the frame time.

### Integrated candidate and coverage

Pinned candidate [14873f64ea1810ad08be3d98987e105b80849966](https://github.com/wvsever/IceCrisis/commit/14873f64ea1810ad08be3d98987e105b80849966). Compared the exact scene descriptors and source change inventory. The original seven camera transforms remain unchanged; five additional office cameras (west, roof, entry, basement, garage) exist in the layout but are not yet in the REF landscape allowlist. Fjord-overhead is now exposed. AFR12-005 remains open for remote coverage, not missing layout geometry. Main now contains the material, glazing, vegetation, lighting, garage, snow tests, capture infrastructure and PNG encoding work; PRs #1287, #1292, #1293, #1294, #1296, #1286, #1290 and #1278 are useful change references, not proof of quality.

Two independently submitted requests against the candidate:
- [Front](https://github.com/wvsever/IceCrisis/blob/remote-factory/requests/afr12-cycle002-20270102/factory-requests/rf-0aa1c97e-8e89-4efb-8e81-262b509912b2.json): receipt not yet available at check; do not resubmit.
- [Street](https://github.com/wvsever/IceCrisis/blob/remote-factory/requests/afr12-cycle002-20270102/factory-requests/rf-3f09233c-c8e0-4788-9d52-ef9f90bc00c2.json): [receipt](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-3f09233c-c8e0-4788-9d52-ef9f90bc00c2.json) ACCEPTED 06:51:08 UTC, resolved layout ec9d568426a46b7a67ab845eb0b0609cc1fb09c236d3327de3628a5459db8efc.

Both request neutral-overcast and WebGPU. Exact front camera transform and EV100 remain identical, but the neutral-overcast profile now includes groundAlbedo 0.5 (#1294; prior implicit 0.22). Thus this is a matched camera, deliberately changed lighting/combined candidate comparison, not a controlled isolated material test or identical lighting baseline. Verify actual receipt, viewport and software adapter before any comparison. The street view is a new independent viewpoint, not a before/after pair. Candidate originals not yet available.

This increment verified the historical archive and original locally and inspected it; no local repository build, Blender render, regression test suite, original owner-photo comparison or candidate screenshot inspection performed. No renderer, geometry, gameplay, collision or acceptance changes. No visual improvement claimed yet.


## Cycle 003 — independent integrated comparison (2 January 2027)

Both cycle 002 requests completed successfully. The reviewer downloaded the two archives and re-downloaded the original baseline. All three ZIP SHA-256 values matched the respective trusted terminal REF responses; ZIP CRC checks passed, captures.json SHA-256 matched each terminal receipt, each case JSON hash matched its manifest, PNG hashes and byte counts matched the manifests and terminal receipts, and PIL verified all three original 1920 × 1080 PNGs. Opened each unmodified image for visual inspection. No AI processing. The comparison is of exact historical integrated main checkouts, not of individual specialist PRs or today's main.

| Evidence | Front | Street |
| --- | --- | --- |
| Source checkout | 14873f64ea1810ad08be3d98987e105b80849966 | same |
| Scene revision | r-e0649df85fe77a2b7bbb548c318841eb | same |
| Run / artifact | [53266422295](https://github.com/wvsever/IceCrisis/actions/runs/53266422295) / 18452807470 | [53263717917](https://github.com/wvsever/IceCrisis/actions/runs/53263717917) / 18451683022 |
| Terminal response | [front](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-0aa1c97e-8e89-4efb-8e81-262b509912b2.json) | [street](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-3f09233c-c8e0-4788-9d52-ef9f90bc00c2.json) |
| Archive SHA-256 | cbc309b35ea4ec6081ef81af92fc9c9dc1b13e31a4f9173950d682e57c6dc951 | 97cee448ce76dd5d29e208dc56dbdcb06ccceea6ca8859cf6f00bb91236c6cdc |
| Manifest SHA-256 | 598f79094965a7618430e5e2fcfd68fceff80ba49285f9d14f64d0c16b553b5a | 5ddc0f917fa9ac9745e1daf9642720d5cc7d5c2ab6ce9ed44aa4ae06df3f0902 |
| Case receipt SHA-256 | 294aa65dcb39719e7838c67d1aa27713cf6fdfb24e836758e7d8d4b0eb0bb5b9 | 4a313599fa03f6594d64229dce0644b50a912e00c548fcde1794bdb18a049729 |
| Original PNG SHA-256 | db0db4186f07e46c91e239904ea3111448a19fc3f688d58d6d9708b97e16235e | 9ec226d5b68adab8a31179185c9df8f17091de5f52c72fa78c5bc9dd81ce3e56 |
| Original PNG bytes | 2,636,368 | 2,394,646 |
| Artifact expiry UTC | 2027-01-16 07:34:09 | 2027-01-16 07:12:01 |
| Actual backend | WebGPU, Google SwiftShader, no compatibility mode, Chromium 153.0.8010.12, Three revision 188, AgX | same |

Original file names are office-front--neutral-overcast.png and office-street--neutral-overcast.png. The two candidate captures share package manifest SHA-256 59961d709ae7223ef470d2c9bb0f0bf9d285dc502dfe5626a0241a396a1eb824. Durable project storage is not established; REF expiry remains material.

### Matched front visual assessment

Baseline is the verified cycle 001 original. Camera, viewport, timeSeconds, exposure, backend, browser version and LOD summary match. Ground albedo now explicitly 0.5 and multiple asset/renderer changes coexist; this is a combined integrated comparison, not isolated causal attribution. Street is an additional viewpoint only.

| Existing ID | Updated assessment at 14873f64 | Disposition |
| --- | --- | --- |
| AFR12-009 | Angular wall snowbanks and hard irregular pavement transitions remain | Open, high |
| AFR12-010 | Previously nearly opaque dark clear panes now show neutral reflected tree silhouettes, but little discernible interior depth | Improved, open |
| AFR12-011 | Brick and clear-pane surfaces brighter; overcast contact shading still looks hard or weak in places | Improved, open |
| AFR12-012 | Pale roof panel fields and bright seams remain prominent on both roof slopes | Open, medium |
| AFR12-013 | Mortar relief reads less exaggerated; material remains mechanically repetitive at this distance | Improved, open |
| AFR12-014 | Left hedge remains strongly rectilinear; spruce layers still visually repetitive | Open, medium |
| AFR12-015 | Repetitive icicle distribution remains visible | Open, medium |
| AFR12-016 | Distant mountain remains visually similar; no dedicated matched terrain viewpoint here | Open, medium |

No defect closed solely because of merged specialist PRs. Local pixel analysis on the unmodified RGB originals (median encoded RGB weighted 0.2126/0.7152/0.0722, 0–255, not physical luminance; coordinates x0,y0,x1,y1 in original image, half-open, origin top-left) corroborates the observations:

| Region | Coordinates | Baseline | Candidate |
| --- | --- | ---: | ---: |
| Brick between windows | 694,629,757,669 | 50.00 | 59.79 |
| First clear pane | 629,600,659,652 | 49.37 | 70.43 |
| Third clear pane | 1021,604,1044,651 | 49.65 | 71.79 |
| Roof module | 468,353,493,368 | 157.58 | 158.23 |
| Foreground snow | 326,990,419,1022 | 204.72 | 204.86 |

The full-image mean absolute per-channel encoded RGB change is 3.60/255. That is a difference measure, not a photorealism score. No physical colour measurement or direct real-photo comparison performed.

### Architectural regression review

AFR12-002: street screenshot independently confirms two full circular lower windows with horizontal dividers, one shuttered opening on the long black extension wall, and separate glazed entrance on its perpendicular return. Both upper window bands visible. Front confirms four rectangular lower windows, three basement openings visible, terrace rails, stair, PV module divisions. The complete staggered gable cladding cannot be established from the oblique street view; retain the dedicated gable check. These are checks against documented owner corrections, not dimensional verification against real photographs. Garage aperture and basement clearance require dedicated close views; no certification of hidden geometry.

New observed issue AFR12-017 (medium): the long black entrance wall reads as a large almost featureless matte surface; the street image also shows low contrast on white gable joints. Refer to AFR-02/04 for restrained coating and seam visibility without reintroducing openings or changing the owner's geometry. Street snow partly covers the entrance paving; coordinate AFR-05/16 to verify clearance in a dedicated view. Severity is photographic judgment, not surveyed mismatch.

### Performance signal (AFR12-008, AFR-11)

| Receipt field | Baseline front | Candidate front | Candidate street |
| --- | ---: | ---: | ---: |
| Frame ms | 45690 | 63973 | 50541 |
| Total renderer ms | 53272 | 73093 | 56372 |
| Draw calls | 645 | 645 | 754 |
| Triangles | 22679976 | 22775882 | 22318005 |
| Geometries / textures | 238 / 32 | 238 / 32 | 243 / 32 |

Front frame time is +40.0%, total renderer time +37.2%, submitted triangles +0.42%. Both receipts report 4 CPUs and the same software adapter, but host load and actual CPU model are not controlled. This is one sample per revision, not a statistically established performance regression or evidence of hardware GPU performance. Investigate with bounded repeated captures and shader/lighting cost attribution using existing AFR-11/10 instruments; do not lower resolution or photographic quality. Street timings are not a matched comparison.

### Next integrated baseline

Latest main [ef01bab768e6a75b3675944d8c77b4df9be9009f](https://github.com/wvsever/IceCrisis/commit/ef01bab768e6a75b3675944d8c77b4df9be9009f) includes newer work on surface ageing, glazing, interior proxy, shadow detail, vegetation, atmosphere, rock domains and photographic diagnostics. Do not infer their visual success from source deltas. REF now exposes AF-LANDSCAPE-002 offshore-platform/field in addition to earlier scenes. Five office close views are still absent from the REF allowlist; AFR12-005 remains open. AFR-15 harbour PR #1331 observed open; no overlapping evidence file edits.

Submitted fresh neutral-overcast WebGPU captures on that SHA:
- [office-front](https://github.com/wvsever/IceCrisis/blob/remote-factory/requests/afr12-cycle003-20270102/factory-requests/rf-47a5dbb1-c6e9-4c44-95e4-29025946d775.json)
- [office-gable](https://github.com/wvsever/IceCrisis/blob/remote-factory/requests/afr12-cycle003-20270102/factory-requests/rf-3ca11083-58d4-4b6f-9f2d-c368b29f5818.json)

These are submitted requests, not completed screenshots. Front is for repeated combined candidate review; gable is for the outstanding white-panel feature. Verify actual receipt inputs before declaring any matched result. Keep the existing AFR-24 diagnostics implementation rather than building a second comparison system. Expand independent review to fjord and offshore scenes after these two bounded requests; no additional capture service.

This increment contains no geometry, rendering, gameplay or collision edits. Executed independent archive integrity/PNG verification and local region measurements, but not repository build/tests, Blender, hardware benchmarking or direct owner-photo comparison. No release or promotion claim.


## Cycle 004 — quota-limited independent review and declarative identity checks (2 January 2027)

Both cycle 003 requests were REJECTED with DAILY_REQUEST_LIMIT, no run or artifact: [front](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-47a5dbb1-c6e9-4c44-95e4-29025946d775.json) at 07:56:02 UTC and [gable](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-3ca11083-58d4-4b6f-9f2d-c368b29f5818.json) at 07:56:12 UTC. Both targeted ef01bab768e6a75b3675944d8c77b4df9be9009f. Do not retry or bypass budget limits. The registry allows 24 requests and 240 runner minutes daily; preserve these limits. Current main [3ab6135ce71083660de36b3898d5d70cd651caea](https://github.com/wvsever/IceCrisis/commit/3ab6135ce71083660de36b3898d5d70cd651caea) has no fresh independent main screenshot. REF now exposes the five settlement/harbour cameras on AF-LANDSCAPE-002; the five office close views are still PR-only. AFR12-005 remains open for remote coverage.

### Historical additional views (not a fresh independent execution)

Reused the existing [AFR-04 PR capture run 53262979974](https://github.com/wvsever/IceCrisis/actions/runs/53262979974), artifact 18451214485, exact checkout 51db0d36d0f7f2a2809c8976c91694d8528cbe35, scene revision r-12d55ea92c7a88b13838487ddf53c81c. ZIP bytes 29,660,352, SHA-256 563f66a92ddae3109e9192caf1598b6896548211c4843eaf4964e11cbdc69b00 matches historical architectural review. Verified ZIP CRC and all eleven case PNG and JSON receipt hashes against captures.json; all PNGs passed PIL verification and were 1920×1080, actual backend WebGPU per manifests and selected receipts (Google SwiftShader). Independently opened the unmodified gable and garage originals. Manifest SHA-256 06feaa12ecb9ddbce4f19be875b39b43520dc5c3b25683561d5df53e45448302. This is a separate historical PR-head capture, not today's main, not a neutral-overcast matched pair, and not a new reviewer-selected render.

| Case | Original PNG SHA-256 | Observation |
| --- | --- | --- |
| office-gable--clear-daylight | 4641fa5906e598bcbef397f97e43625cb21f4e1b3583659f3e3d24aad3eccebc | Staggered rectangular white cladding plainly visible, including offset vertical and horizontal joints; side slit window and pipe cluster visible. Historical positive check for AFR12-002 only. |
| office-garage--clear-daylight | 35b14ccc22ecab74eddb8b4ddf7d40ed3c7a0076d43be121a77104bc1670f1dc | Recessed door and horizontal sections visible; unsupported rectangular snow patch on the left wall, dark gap beneath right snow cap and sharp ground snow edges. Historical AFR12-009 evidence, consistent with AFR-04's own review; current main resolution unknown. |

No real-photo bytes available; no measured architectural accuracy or new visual improvement claimed. No durable storage upload performed. The original archive is available through the cited run subject to retention.

### Independent declarative integration regression

Current main migrated AF-LANDMARK-001 office to [aguilonius-headquarters.yaml](../definitions/structures/buildings/aguilonius-headquarters.yaml) with the shared terrace-office generator. The migration documentation reports byte-identical GLBs at all LODs relative to 48bf2fc6 and twelve before/after views stored in shared project files. Those binaries and images were not independently accessible in this session; the parity claim remains reported, not reverified.

Read the exact current definition, generator and existing geometry tests. Source-level inspection confirms exact:true, seven parking-front openings (four windows, three cellar windows), exactly two round street windows, two upper street bands, a single roller shutter on the entrance-front and a separate glazed window on entrance-return, a recessed garage door, seven upright and six level staggered joint definitions, and the 17×3 module layout. The shared round-window generator draws a full circle with a single horizontal bar. Existing generated mesh tests check openings and LODs, but some derive expected counts from the definition itself (e.g. solar module count); that cannot detect loss of a design feature if the source expectation changes simultaneously.

Add one independent regression test to the existing office scene suite with explicit expected feature IDs/types and hosts, pair alignment and positive recess, staggered joint counts and PV module grid. The expected design is the documented owner-corrected baseline, not a survey or permanent ban on intentional changes: update the test explicitly with justified changes. No geometry, definition, gameplay, collision, renderer or release changes. Verified the source feature inventory through the connector; the Python regression itself was not executed because local GitHub DNS and Blender are unavailable. Existing suite must execute it on the next available run. No local game startup claimed.

Next available capture capacity: prioritize office-gable and office-front at the then-current main, then dedicated garage/entry/roof and representative fjord and harbour cases as budget allows. Check shared project-file access for the reported migration images before requesting redundant captures. Do not infer completion of AFR12-002 or closure of AFR12-009 from source checks alone.


## Cycle 005 — independent fjord photographic baseline review (2 January 2027)

Current main [f423d202ef4f69c191635a3de126f12219506f98](https://github.com/wvsever/IceCrisis/commit/f423d202ef4f69c191635a3de126f12219506f98). Existing REF quota rejection remains the reason not to submit new runs; no attempt to bypass it or trigger redundant workflows. Reused three full-profile historical REF outputs from the terrain and water specialists, not synthetic fixtures. This is independent inspection of existing original bytes, not independent new execution. All three are exact integrated checkout 01e98b0d3157df5b2ad52fc6856b3cc368484f9c, AF-LANDSCAPE-001 revision r-3970916adce99a79c1fa2667420bef66, layout SHA-256 5bf5d86b55a8957faf809b794ac32a7634a4c9f0a05913bafc5b440ef62ecf85. All terminal responses SUCCEEDED. Independently downloaded archives, verified archive SHA-256, CRC, captures.json hash, case receipt hash, original PNG SHA-256 and PIL format/dimensions. Opened all three original unmodified images.

| Case (clear-daylight) | Run / artifact | ZIP SHA-256 | Original PNG SHA-256 |
| --- | --- | --- | --- |
| fjord-overview | [53218834491](https://github.com/wvsever/IceCrisis/actions/runs/53218834491) / 18434115371 | 003e8813cd8e3236e8b20719ac173d9ca776f8fda9ce47b38b61b3716d452d13 | 7d27e946f6057aaa7109258a8fc3ddb86d9d3754ac8629180d74bb46b68a6fe7 |
| fjord-waterline | [53220483703](https://github.com/wvsever/IceCrisis/actions/runs/53220483703) / 18433957374 | 0821083fcfede483092712de08105e31118ce41c0299de8c0189ec98388c4a60 | 9173d1d1ba6fbc88ed3ebb4c899590fd7b5d2726d1e217b5e0d65dd6285bcf6a |
| fjord-coast | [53220699369](https://github.com/wvsever/IceCrisis/actions/runs/53220699369) / 18434332178 | f7d34cc9444587dcd97be5d8bb49b572c46d410272d0c50a81d899147b8a732d | 3117588ab89ece1184e9a87730ba9abac236c3d4b0327deaac85b65ab839e9bd |

Trusted receipts: [overview](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-8e88be6d-391d-4c09-9c32-5bc03f7e611a.json), [waterline](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-983c6a5e-bd32-4e16-a4cf-270b8e4a9d11.json), [coast](https://github.com/wvsever/IceCrisis/blob/remote-factory/responses/responses/rf-f31b7b63-ccdb-46aa-8d75-f5e30ac076d2.json). Original names append --clear-daylight.png to case IDs. Artifact expiry respectively 2027-01-15T23:59:11Z, 2027-01-16T00:07:00Z, 2027-01-16T00:09:41Z. No durable project-storage upload established.

All originals 1920×1080, DPR 1, timeSeconds 0, actual WebGPU Google SwiftShader, no compatibility mode, Chromium 153.0.8010.12, Three revision 188, AgX, EV100 13.7; sun azimuth 155°, elevation 28°, 82000 lux. The three views share lighting, but differ in camera and LOD; not before/after pairs.

### Real photographic references inspected

Opened actual 960-pixel photographic previews on Wikimedia Commons, not only captions:
- [Ilulissat Icefjord](https://commons.wikimedia.org/wiki/File:Ilulissat_Icefjord.jpg), Quintin Soloviev, 2 April 2023, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The image shows fractured floes with rounded eroded edges, finely rough ice surfaces, varied fragment sizes and dark open channels, a large iceberg with coherent smooth and rough regions, streaked clouds and strong blue sky.
- [Iceberg in the Ilulissat Icefjord](https://commons.wikimedia.org/wiki/File:Iceberg_in_the_Ilulissat_Icefjord,_Greenland_(54066381102).jpg), Christoph Strässler, 21 July 2024, [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/). The water-level photograph shows coherent rounded ice masses, vertical grooves, fine surface texture, blue shaded ice and spatially varying horizontal reflection breakup on calm water.

Qualitative comparisons only: distinct geography, lighting, season, camera, scale and unknown photographic exposure. Do not copy reference ice concentration, saturated colours, cloud cover or exact morphology into the synthetic fjord as a requirement. No calibrated colour or matched pixel comparison, no reference bytes committed. For mountain and coastal rock observations below, use regional geology references in [AFR-07](../docs/terrain-photographic-review.md) as follow-up; no direct real-photo rock comparison in this cycle.

### Defect register — expanded landscape scope

Coordinates/regions are descriptive, not surveyed positions. Historical baseline findings do not establish that current main retains these defects. Existing architecture entries remain open with their prior evidence.

| ID | Component / original case and region | Observation / severity | Correction and specialist |
| --- | --- | --- | --- |
| AFR12-016 (expanded) | overview, both fjord walls | Similar grey rock over large formations with fine-scale visual detail; macro glacial valley and ridges are credible / medium | AFR-07: verify bounded rock-domain tint #1322 on matched full landscape; preserve silhouettes |
| AFR12-018 | coast, foreground right shore | Large angular planar facets remain visible beneath finer rock texture; apparent polygonal geometry rather than continuous rock masses / high | AFR-07: inspect geometry and normal transitions at near-shore LOD; distinguish natural fracture planes from coarse tessellation; preserve terrain/anchors |
| AFR12-019 | coast, right rock/water boundary | Sharp dry-looking water contact and little visible wet transition / high | AFR-08/07: localized wet rock and contact treatment; foam only when plausible for calm water, no gameplay height change |
| AFR12-020 | waterline, foreground left growlers/floes | Pale cyan low-poly angular facets and repetitive sharp surface transitions compared with varied eroded forms in both reference photos / medium | AFR-05: verify fracture, optical depth, rounded weathering and surface variation without globally rounding all ice |
| AFR12-021 | coast and overview, distant glacier front | Relatively even repeated vertical blue-white columns; little obvious large-scale differentiation / medium | AFR-05: inspect dedicated glacier and crevasse views, then qualify current localized fracture optics #1340; distance/LOD is a confounder |
| AFR12-022 | waterline and coast, near-field open water | Reflections are coherent, but fine ripple breakup is weakly differentiated spatially; photograph shows more varied horizontal ripple bands / medium | AFR-08: verify existing spatial-wind candidate and optical recipe integration, preserve calm reflection patches |
| AFR12-023 | all three, sky and distant valley | Broad muted sky gradient and limited tonal separation in distant terrain; photos show stronger colour/lighting differentiation, but conditions differ / medium | AFR-03/20: inspect clear-daylight and overcast separately; test sky/exposure/haze, avoid enforcing reference cloud/weather conditions |

### Single-capture cost observations (AFR12-008)

| View | Frame ms | Total renderer ms | Draw calls | Triangles |
| --- | ---: | ---: | ---: | ---: |
| Overview | 58015 | 65481 | 674 | 10909671 |
| Waterline | 34053 | 38386 | 827 | 16896969 |
| Coast | 38763 | 43583 | 691 | 13752194 |

All receipts report four CPUs, four 2048 shadow cascades and 960×540 planar reflection. Overview has the fewest submitted triangles yet longest frame time; triangle count alone does not explain software rendering cost. Different cameras and uncontrolled host load prevent causal attribution. AFR-11/10 should use same-camera repeated measurements with existing timing instrumentation before identifying shader, shadow or fill-rate costs. No physical GPU performance inference.

### Integrated follow-up

Current main includes AFR-07 targeted manual full-scene capture support (#1408), optional AFR-24 landmark suggestion tooling (#1401), and AFR-16/19 coverage expansion (#1398/#1403). Current AFR-05 slush PR #1410 observed open; no overlapping evidence path identified from its scope. Do not create a second comparison pipeline. Keep exact parent/candidate comparisons for #1322 and AFR-08 isolated water changes already documented by those specialists; the older baseline here is not a controlled comparison of either change. Next available bounded integrated requests should cover front/gable and then one fjord-overview and one coast or waterline case; coordinate shared capture capacity. Harbour review is still pending. No new tests, code, geometry, material, gameplay, collision or acceptance changes; executed local original integrity checks and visual inspection only. No current-main photographic improvement claim.


## Cycle 006 — independent harbour, settlement and vessel review (2 January 2027)

Current main [4deb449994f4d3f715d66287bf0fc7ace86f40b0](https://github.com/wvsever/IceCrisis/commit/4deb449994f4d3f715d66287bf0fc7ace86f40b0). Reused completed historical specialist PR artifacts instead of consuming additional REF capacity; no new render request or quota bypass. Independently downloaded both ZIPs, checked SHA-256 against the GitHub artifact digest (harbour) and documented digest (vessels), checked ZIP CRC and all 40 PNG SHA-256 values, sizes and PNG decoding against their manifests and expected dimensions. Independently opened all five harbour originals and inspected a ten-image contact sheet comprising all five vessels' near and water-level originals; this is not inspection of every original vessel view at full resolution. No image synthesis or enhancement. No latest-main visual claim.

### Harbour original evidence — integrated settlement at historical PR head

[Run 53268618914](https://github.com/wvsever/IceCrisis/actions/runs/53268618914), artifact [18454657323](https://github.com/wvsever/IceCrisis/actions/runs/53268618914/artifacts/18454657323), checkout 9a2e7f0f63add0a020ab20d03696c3704b17ee40, AF-LANDSCAPE-002 revision r-f824ab62cfcb0252f138f3a98e79f1a4. ZIP 15,658,107 bytes, SHA-256 2a9e14382e6e155ac7f23e0b0668d0de096d72e19330131957f45f16ea08f0d4. captures.json SHA-256 6be172668a194a51197c48e018dd980dcbae8b646bc82510d4d05590c96fc4de; manifest says exact clean producer/renderer checkout. All five case JSON hashes match the manifest; PNG hashes and byte counts match the individual receipts. Original 1920×1080, actual WebGPU, software SwiftShader, no compatibility mode. Clear daylight; the quay receipt records EV100 13.7, sun 155° azimuth, 28° elevation, groundAlbedo 0.22, Chromium 153.0.8010.12, Three revision 188, four CPUs.

| Camera (clear-daylight) | PNG SHA-256 | Frame ms | Total renderer ms |
| --- | --- | ---: | ---: |
| settlement-overview | fcfe6ae083701bcf8245800d3c3db640282a59190d8919b050af2371ca69a80a | 60999 | 72802 |
| settlement-harbour | e9a5a788c306a3dd568e3a42d0fcd08bcd996d54b417ef5d6bd2aa86411e7c5a | 93348 | 103352 |
| settlement-village | 0d0915b62f1bf1a0fa2de95a6f7a3b636993d624597e7be1593287e9b6bffae0 | 104659 | 114922 |
| harbour-quay-deck | 80dd10cc79beb544164ac3298f3a9aa47066212012445da3ff93df9dc47c2f76 | 102026 | 111862 |
| harbour-overhead | 0dfcfca7fe7657045dd13dcffd3a21eb60cde90d5d23b730d46dcf7e46ac80b0 | 69577 | 79274 |

Original names append --clear-daylight.png to camera IDs. Manifest total capture wall 502929 ms (8.38 min), isolated mode, distinct camera/LOD loads. These numbers are capture-specific, not hardware GPU speed or a benchmark distribution. The village view is the slowest of these five; investigate actual cost before changing quality. Archive was not expired at retrieval; no durable shared-storage upload established.

### Vessel original evidence — isolated Cycles CPU inspection

[Run 53279306646](https://github.com/wvsever/IceCrisis/actions/runs/53279306646), artifact [18459110932](https://github.com/wvsever/IceCrisis/actions/runs/53279306646/artifacts/18459110932), checkout 74da10c40b0c05695a11de6592fddebe989bf11a. ZIP 10,521,645 bytes SHA-256 c513a46d26556f8574f901f33399ed3f4872e8cd5e1f4924f147c5c363aead56. manifest.json SHA-256 2289ba95e11ed64333e8f7c7fc68f634e96529b2cd54c374ee2aaae6dec88189. All 35 manifest PNG entries checked for hash, byte length and 640×360. Blender 4.5.14 LTS Cycles CPU, 24 samples, LOD0, seed 1, four threads, clear-daylight, water-level eye 1.7 m, isolated part preview. This is not a full scene runtime capture; there is no matched before/after comparison in this cycle.

| Near original (overview/ + part + -lod0--near.png) | PNG SHA-256 |
| --- | --- |
| fishing_boat | 2071c25ddcf0316480d5367b10c43612b9f50fd7a1fa1c95f9ec92ea6e947e69 |
| trawler | a7620854c65be0d0e67f05de59d3df705aba460822a46eeee256e54de7ab24f2 |
| supply_ship | f65d67ee6db3472d86f0d789d3b9a60cb1436d4c243d83ff778a21b599564dfc |
| icebreaker | 68e54303e784ef57a5e3099d08741702208b343cb66422bf750e6f895ae7da93 |
| rescue_boat | d4f3886b567ad5705830eae13c4f0e56e1272549314b078ce9dca882839bd1c5 |

The silhouettes, railings, antennas, working gear, fishing rigging and rescue boat identity read credibly at this scale. Dark bridge windows and repetitive icing reduce photographic plausibility. Fine winch cable lay and wiper linkage are below reliable evidence resolution; do not conclude that the newer wipers or backing correction are resolved. Existing AFR-14 documents the winch baseline and comparison. Compare identical camera transforms rather than bounds-derived framing alone.

### Defect register — maritime and settlement expansion

The following are historical original observations (not assertions about present main), separate from current source candidate hypotheses. Review of external harbour photograph metadata was performed: [Port of Nuuk](https://commons.wikimedia.org/wiki/File:Port_of_Nuuk_(SIKUKI_-_Nuuk_Harbour_AS).jpg), Quintin Soloviev, 19 June 2025, CC BY 4.0; [Port of Longyearbyen](https://commons.wikimedia.org/wiki/File:Port_of_Longyearbyen.jpg), Bernt Rostad, 24 March 2015, CC BY 2.0. The latter caption describes unloading an import vessel. Actual reference image pixels were not inspected here, so all new visual judgments are against generic photographic plausibility, not a direct matched real-photo comparison. AFR-14 vessel reference inventory remains applicable. No reference photos copied.

| ID | Region / evidence | Observation / severity | Proposed follow-up and owner |
| --- | --- | --- | --- |
| AFR12-024 | settlement-overview, harbour-overhead, village | Houses and quay are separated by steep rough rock; pedestrian connections not clearly continuous, especially from dock to village / high | AFR-18/16/07: inspect graded access, steps, timber walks and foundation contacts; existing walkways PR #1448 addresses related content; verify in actual scene before changes to placement |
| AFR12-025 | harbour-quay-deck, both rock shoulders, settlement-harbour water contact | Abrupt exposed angular rock planes and dry-looking contact, repeating the fjord concern in a new scene / high | AFR-07/08/15: inspect coast mesh/normal transitions, local wetting and structural interface; no gameplay waterline or collision changes |
| AFR12-026 | harbour-quay-deck foreground snow/paving | Sharp irregular edges and isolated flat snow patches; surface has repetitive seams / medium | AFR-05/15/16: distinguish snow film from accumulation, inspect realistic compaction and drainage, retain navigable clearance. Do not infer the foreground rectangular plate is the drain strip corrected by AFR-15 without asset mapping |
| AFR12-027 | near vessel previews, particularly trawler and supply_ship | Bridge glazing dark and flat, interior depth limited / medium | AFR-14/01/23: assess coherent bridge backing #1446 and existing shared optics; compare both CPU and actual software WebGPU separately |
| AFR12-028 | trawler, icebreaker, rescue_boat near views | Similar sharp irregular snow/ice bands around ledges and railings; local variation desirable / medium | AFR-14/05/21: adjust existing shared icing and runoff rules, not hull identity |
| AFR12-029 | settlement-village, foreground tank | Broad uniform white surface, subtle seams, restrained but very even wear / medium | AFR-19/21: assess localized runoff, seam definition and surface roughness in close matched estate views; avoid excessive damage |
| AFR12-030 | vessel close-ups, winches/wipers | Resolution and framing insufficient for visual verification of small fittings / evidence gap, not an observed geometry defect | AFR-10/14: targeted higher-resolution bridge/deck view, exact receipt, same camera transform; use existing part renderer |

### Integration and resource coordination

Checked current operation registry: eight landscape scenes now admitted, including AF-LANDSCAPE-008 dedicated harbour and AF-LANDSCAPE-009 industrial estate; all five former missing office close views are exposed. AFR12-005 is partially resolved at contract level for office coverage; actual capture of newly admitted close views remains unverified. Historical settlement views above are AF-LANDSCAPE-002, not the dedicated harbour AF-LANDSCAPE-008, so do not equate their layouts or claim current new harbour coverage.

Open specialist PRs observed: #1448 (walkways and stairs), #1446 (bridge window backings), #1434 (industrial pumps), #1445 (ageing), #1451 (bounded multi-angle REF), #1450 (CPU material benchmarking), #1444 (submerged optics), #1443 (Cycles metallic/snow conversion), #1442 (glazing frost), #1440 (sea ice). Route the findings to existing ownership; no competing implementation. Once merged, the proposed multi-angle REF route may reduce redundant preparation; verify actual merged contract and available quota before using, not bypassing today's 24-request limit. Current daily limits remain 24 requests / 240 minutes, operationActive 1. Prefer one shared bounded exact-main multi-angle request if supported; otherwise prioritize front/gable, settlement-overview/quay-deck and targeted close-up as capacity allows, reuse existing completed captures first.

No new geometry, renderer, definition, gameplay, collision or acceptance changes. No local repository test execution, game start, new capture, direct real-photo pixel comparison, new performance benchmark or verified latest-main improvement. Integrity checks on downloaded original files were executed locally.


## Cycle 007 — industrial estate, vehicle and architectural follow-up (2 January 2027)

Current main [88d7ef7914932b0dfb7b57fc057df01235a8ecec](https://github.com/wvsever/IceCrisis/commit/88d7ef7914932b0dfb7b57fc057df01235a8ecec). Recovered three existing completed PR artifacts without submitting new REF requests after the daily quota rejections. Verified ZIP SHA-256 against GitHub artifact digests, ZIP CRC, all 24 original PNG hashes against their respective manifests, decoded PNG dimensions and integrity. For the two landscape archives also verified every case JSON hash against captures.json. For pickup checked all eight manifest byte lengths. Opened representative derived contact sheets for five estate cases, four pickup cases and five office cases; additionally inspected the unmodified plant, pickup-wheel-detail and garage PNGs individually at original resolution. These are historical PR-head outputs, not fresh renders of current main. No AI processing; contact sheets are navigation derivatives only.

### Exact evidence inventory

| Subject | Run / artifact | Checkout and scene | ZIP SHA-256 | Manifest SHA-256 |
| --- | --- | --- | --- | --- |
| Industrial estate, five 1920×1080 originals | [53298670954](https://github.com/wvsever/IceCrisis/actions/runs/53298670954) / [18466531220](https://github.com/wvsever/IceCrisis/actions/runs/53298670954/artifacts/18466531220) | 467430e06f65591173508814394db43234d16dfa, AF-LANDSCAPE-009, r-58b70b75a10d63d95d5cff7ad46b1e44 | 591decfee1046f6e58e425a66bd99ec968fb4dfc6216224e0e1d9812f00ea214 | 1022679d7736d53c23710d78d12bba21d03f67271955994892626feef3f1c380 (captures.json) |
| Charge Rage pickup, eight 1280×720 originals | [53302723172](https://github.com/wvsever/IceCrisis/actions/runs/53302723172) / [18467629633](https://github.com/wvsever/IceCrisis/actions/runs/53302723172/artifacts/18467629633) | bf3fa8dcfc1280de9824c73465667aad05fa1445, part charge-rage-pickup | 9c319c2de1ca9873d929768d6c55864112a2a65b85b2b6eea85b6e9687ba0443 | e202f368d4bbc9fafd5420bc315f0242baaa0fc3528997b5816f8b22a335f6ed (part.json) |
| Headquarters, eleven 1920×1080 originals | [53302832375](https://github.com/wvsever/IceCrisis/actions/runs/53302832375) / [18468653487](https://github.com/wvsever/IceCrisis/actions/runs/53302832375/artifacts/18468653487) | 05b966f85e26bde12d132c81dc488b3467c94349, AF-LANDSCAPE-006, r-18d1e51d1cf125ead0343e19863949db | efc0072709aacf48f3f83cde493e1de35288bae6688685b6249668be15b1feba | d6976820635e2409c0bcd4eec797007d35693cadd6d16ef1caea950acadf96ff (captures.json) |

All archives nonexpired at retrieval, no durable project-storage upload established. Landscape case receipts for garage and estate-plant confirm actual WebGPU, Google SwiftShader, no compatibility mode, Chromium 153.0.8010.12, Three revision 188, four CPUs, clear-daylight EV100 13.7; estate sun azimuth 155°, office 40°, both 28° elevation. Pickup part.json identifies software WebGPU and receipt.json confirms requested/actual WebGPU, Google SwiftShader, ready, software witness, 26 presented frames, no recorded errors. Pickup views include game HUD, snowfall and moving-game state; truck and side are tick 41, rear and rear-above tick 9, four new detail views tick 9 at a slightly different position. Not a fixed studio material comparison; preserve view, simulation tick, camera, environment, seed and actual renderer for follow-up.

### Headquarters follow-up

Reopened historical garage original (cycle 004, checkout 51db0d36d0f7f2a2809c8976c91694d8528cbe35, SHA-256 35b14ccc22ecab74eddb8b4ddf7d40ed3c7a0076d43be121a77104bc1670f1dc) in comparison with newer original, SHA-256 83eb3e3f75323f7dcdfba2a833cd6fa7359b42ee133ffbf53e384540a1294c8f. The recorded garage camera position [49,2.8,-3715.95], target [44,2.2,-3715.95], FOV 55°, near/far, dimensions, actual backend, sun direction/illuminance, sky model, ground albedo 0.5 and environment EV100 match. Later receipt introduces lamp exposure fields (same EV100); LOD summary matches. These are comparable paired views across combined source changes, not isolated causality. The suspended rectangular snow patch on the left canopy wall is absent; the door face remains clear and recessed. A dark gap in the right retaining-wall snow cap and sharp ground snow edges remain. AFR12-009: partial resolution of historical unsupported wall-snow subfinding at this revision only; keep general snow and retaining-wall defect open for newer main. AFR-04 already owns shoulder correction, no competing geometry patch.

Newer original office-gable--clear-daylight.png SHA-256 e5430b437f2668c1b73b24fdaa2c92e73c38834d0f298e9c642cfae45114610d shows preserved staggered joints; office-entry--clear-daylight.png SHA-256 b356db5f6bc84c2b6d0fd304d8911b646f11c66d1d2cdd4c428cf41fa577f6c7 shows perpendicular glass and one visible round window. AFR12-002 remains historically confirmed for visible features, not a fresh whole-building verification. office-roof--clear-daylight.png SHA-256 03397b6d59957816726154cd08664ee581483bb03e642eb9567eae2b0076e922 shows dark blue/slate cell fields, defined module boundaries and different appearance on opposing roof slopes. AFR12-012: encouraging historical evidence after the solar material work, but clear-daylight roof view is not the earlier neutral-overcast front ROI; retain matched front/roof verification. Do not assign causal effect or close the defect solely on this view. The recent doorway glazing remains fairly flat in the contact-sheet view; keep AFR12-010 open.

### Industrial and vehicle defect register expansion

These are observations from the historical originals listed above. External reference links in [AFR-19](../docs/afr-19-industrial-review.md) and the existing vehicle review are follow-up sources, not inspected photographic pixels in this increment. No engineering certification, model redesign, or direct photo-matched dimensions inferred.

| ID | Region / evidence | Observation / severity | Proposed follow-up and owner |
| --- | --- | --- | --- |
| AFR12-031 | estate-plant foreground motors (PNG SHA-256 91dedfe5e8333f9f2de444c69039c9120049fa205dded2a6589a2fb842529a94) | Circumferential ribbing resembles bellows; planar motor ends and sparse couplings/mounts / medium | AFR-19: compare existing pump refinement, do not duplicate it |
| AFR12-032 | same plant view, steel rack intersections and sphere support columns | Simplified connections, visible pipe/support silhouettes but limited bracket/base-plate/fastener detail / medium | AFR-19/09: targeted close-up of shared mechanical components, existing gas-sphere support work |
| AFR12-029 (expanded) | estate-lane--clear-daylight.png SHA-256 966bbd087074e71007f057c8943405d030fde70a0ded0ad9fe241d77f22bcfcc | Large white/green tank walls fairly uniform; some streaking present; avoid interpreting understated wear as inherently wrong | AFR-19/21: inspect localized seams and runoff, retain material realism |
| AFR12-033 | truck.png SHA-256 d08e159647f881b1960907963696304d81ad1e1950bb82384c981a3612691f65; pickup-wheel-detail.png SHA-256 2e4c9782b21d251f175bfa7a5285c55c84863adb7f80f1a3a30e36ab149c40d9 | Mottled body/step snow and wheel deposits obscure detail / medium | AFR-13/05: verify already proposed local material-domain correction, retain vehicle identity, simulation and collisions |
| AFR12-034 | pickup-wheel-detail.png same original | Most front wheel cropped by right and bottom frame, hub centre not visible; useful door/weathering detail but insufficient for wheel-centre or suspension inspection / evidence gap | AFR-13/10: add or adjust a dedicated wheel-centred inspection pose in a separate camera increment; preserve current camera as body-detail evidence, do not call recropped framing matched |

Current register contains 34 IDs including open verification and evidence-gap items. No wholesale industrial or vehicle redesign justified.

### Measured capture cost

The estate manifest reports total capture wall 200433 ms (3.34 min) for five isolated views, case wall times 37531 / 46420 / 36492 / 34774 / 43424 ms (overview / boat / lane / plant / halls). Newer office manifest reports 491015 ms (8.18 min) for eleven isolated views. These are capture-process wall times rather than pure frame times, different scenes and host conditions; do not compare as an isolated speedup or hardware GPU performance. No new benchmark executed.

### Coordinated next actions

Current merged registry exposes fixed multi-angle camera profiles office-review-three (AF-LANDSCAPE-006: office-front, office-west, office-roof) and harbour-review-three (AF-LANDSCAPE-008: harbour-overview, harbour-boat, fishing-quay). Both are explicit bounded choices in the existing operation; no need to build another capture service. The office profile does not include gable, garage or entry; these remain distinct admitted cameras. No request submitted while the previous daily quota rejection applies; when capacity is available, prefer one profile for integrated front/roof and separate targeted gable/garage as needed. Verify actual per-case receipt and resource costs before claiming improved capture throughput. Existing open AFR-24 longitudinal defect tracking #1483 is complementary; keep this human-reviewed register as evidence and avoid competing machine tracker. Open AFR-01 #1485 condensation, AFR-06 #1487 snow cushions, AFR-08 #1488 coastal foam, AFR-21 #1489 surface wear and AFR-09 #1490 fence snow work are related, not reviewed as merged visual fixes.

No source geometry, materials, game, collision, stage or release edits. Executed local original integrity checks and visual inspection only; no local repository regression tests, game start, new render, direct real-photo comparison or current-main qualification. No new resource request, no bypass.


## Cycle 008 — verify existing specialist corrections and fix wheel inspection framing (2 January 2027)

Final branch base [e0791c3b23acff32a4078866070655dfc01e39c8](https://github.com/wvsever/IceCrisis/commit/e0791c3b23acff32a4078866070655dfc01e39c8). No new REF requests after the daily limit rejection. Recovered four additional completed historical PR artifacts, then reverified three previous comparison archives. Verified seven ZIP SHA-256 values against known GitHub artifact digests, ZIP CRC, exact manifest PNG inventory, all 131 PNG hashes/byte counts/dimensions and PIL decoding. Also verified all ten landscape case JSON hashes and actual WebGPU receipts; pickup software witnesses were inspected. Of the 131 originals, 83 are newly retrieved (5 + 8 + 35 + 35); 48 are previous baselines (5 + 8 + 35). Inspected paired contact sheets of three estate cameras, four vehicle cameras and five vessel near views at each of three revisions; opened the new estate plant original. Contact sheets are derived navigation views, not original evidence. No claim that every original was visually reviewed or that these PR-head outputs are today's main.

| New archive | Run / artifact | Checkout | ZIP SHA-256 | Manifest SHA-256 |
| --- | --- | --- | --- | --- |
| Estate pump candidate, 5 PNGs | [53314311125](https://github.com/wvsever/IceCrisis/actions/runs/53314311125) / 18473500245 | a5ceb080828bd3501849c36ee2d76be6d09faf09 | 067ead69774f3384c756390806f319744bb1d0f6ec8d7a65aaf6df007aae0fbc | f9f56cdb8287f51b87491bd828776a1da4871b95114006bca67b4ce551ff687c |
| Pickup weathering candidate, 8 PNGs | [53327365309](https://github.com/wvsever/IceCrisis/actions/runs/53327365309) / 18480495223 | 26b78b7699c9e47a4478805e6b61b6bc0f263a37 | fd650f6dbc9bd44ec0a1cdfcbe24efcf036d7eab82a6a7ae0049d095d88dc075 | 2d4300f0a3c1ed7d29c4889389e1121934427c2df5e752b2657753b7df604c39 |
| Maritime bridge backing, 35 PNGs | [53315969392](https://github.com/wvsever/IceCrisis/actions/runs/53315969392) / 18472944187 | afb642a78c2e5d2b30839df5913e2142115a8eca | 443322dfc486f949af08a96891350dd5a619e4a2a9ef7570db3d4bb7617b4203 | dba64bef8f279533d6ebce55a3bb942d6a1912a293a2ed3fef7c1f273d458404 |
| Maritime frozen spray, 35 PNGs | [53326623339](https://github.com/wvsever/IceCrisis/actions/runs/53326623339) / 18477922898 | e6ab83b46eb5971e794192f0f527963bf67fb855 | c12cd2b1d80438b363019c3bdcd77247f66a2e28db9c66eedf993c9378eccbd2 | 19eb268d726f2b285a0d239026a9c2d26581ee50ce6f3f1ea174912b66a6175f |

Estate and pickup baseline provenance in cycle 007; vessel baseline in cycle 006. No durable project-file upload established. All four artifacts were unexpired on retrieval.

### Existing findings — historical paired observations

| Existing ID | Observation and disposition |
| --- | --- |
| AFR12-031 | Improving: motor housings in estate-plant have recognizable longitudinal cooling fins, rear fan grilles and bolted mounting feet compared with the former bellows-like profile. Separators still have conspicuous flat dark end discs in this revision; AFR-19 already owns the later pressure-vessel correction. Do not duplicate or claim current-main resolution. |
| AFR12-029 | Lane image is byte-for-byte identical between the two archives (966bbd087074e71007f057c8943405d030fde70a0ded0ad9fe241d77f22bcfcc). This is a useful unchanged-view witness, not evidence that every unaffected asset is invariant. Surface wear assessment stays open. |
| AFR12-027 | Improving: trawler and icebreaker bridge panes show additional tonal/internal sightline differentiation; rescue boat glazing also has more visible detail. Still an optical backing, not a fully modeled interior. No direct Cycles/WebGPU comparison; keep open. |
| AFR12-028 | Improving/uncertain: trawler rim treatment is subtly different after frozen-spray work, but the rescue boat retains a large, abruptly bounded white patch at the bridge foot. No measured thickness or closure. |
| AFR12-033 | Improving: wheel hubs and spokes are more legible in truck and side views, but body mottling and seams remain. Simulation tick matches, tiny position differences exist in moving views, later HUD markers present, and render share/flags differ (1 versus .77, steady). Do not compute pixel-matched deltas. |
| AFR12-034 | Confirmed evidence gap: later pickup-wheel-detail still crops the front wheel heavily. Source diagnosis: rage.look always targets the mass centre plus .5 m up, regardless of eye position. Correct the existing debug-only inspection pose below; visual confirmation remains pending. |
| AFR12-030 | Fine vessel fittings still require targeted detail resolution; do not mark as verified solely from 640×360 paired previews. |

Key before/after original hashes:

| Case | Before SHA-256 | Later SHA-256 |
| --- | --- | --- |
| estate-plant--clear-daylight.png | 91dedfe5e8333f9f2de444c69039c9120049fa205dded2a6589a2fb842529a94 | d8f5fa780492a4dc5a575d3acbeed74f8d8cdaec481230bcfeae817769e36d3c |
| truck.png | d08e159647f881b1960907963696304d81ad1e1950bb82384c981a3612691f65 | 54f78192c9c4b2c91dd17d87fcfe8c2af7760a694091afb5a97b7a96c039f21b |
| pickup-wheel-detail.png | 2e4c9782b21d251f175bfa7a5285c55c84863adb7f80f1a3a30e36ab149c40d9 | 594de7cd7b278b73a634f580763a650d6249c98f12b4194f94c5a6351c9f576e |
| overview/trawler-lod0--near.png | a7620854c65be0d0e67f05de59d3df705aba460822a46eeee256e54de7ab24f2 | 5ac4792b55557b4ac15a914b2a59c079840bab7b6204d4c38c52c86775c31784 (bridge), 44360ffa57730be9507f6f6cdb0037f7802740080a12ee13b8fd2c33f098538c (spray) |
| overview/rescue_boat-lod0--near.png | 50139aad3302413e4007652681720be34cd85e9444289e1f48f1316cd3431182 (bridge) | 84e6b776be045357fa01741cdce524335da43d8c95c2c0062f412d8f463a36b6 (spray) |

Estate candidate scene r-470805f0e89a1df1a6604ea9b6ecef16. All five camera and lighting objects match exactly across the two receipts, including estate-plant [2295,16.9,236] to [2328,21.5,210], FOV 58°, EV100 13.7; software WebGPU SwiftShader, 1920×1080. The comparison commits are divergent PR heads with numerous other changes (GitHub compare reports 129 head-side commits); this is not isolated causality. Later case explicitly records legacy water optics; old receipt lacks that field. AFR-24 strict longitudinal identity must not be bypassed to claim numeric photorealism deltas. Estate capture wall time 200433 → 186402 ms in one pair; not an established performance gain.

Pickup is 1280×720 actual software WebGPU, same reported ticks but changed HUD/render scale and slight position differences; no matched numerical image score. Cycles vessels use 640×360, 24 samples, LOD0, four threads, seed 1, same named views and daylight; framing bounds-derived, no verified exact camera transforms. No direct external photographic pixels inspected in this cycle.

### Targeted integration correction — wheel-centred inspection

The current capture implementation uses rage.look(1.7, 3.2, .05, 29) and always aims at the truck centre plus .5 m. The existing TruckView root rotates YXZ and uses front-right index 1 at local (-PICKUP.side, -PICKUP.high + PICKUP.wheel.radius + press, PICKUP.front). Use those same shared dimensions and the actual rendered root's localToWorld transform, including pitch/roll, in debug-only wheelView. Aim at the wheel hub; choose a 40° vertical field and local eye offset (-2.2, .35, .65) m from that hub. The offset is an artistic inspection pose. At nominal radius .43 m and distance 2.32056 m the wheel radial sphere subtends 10.6786° half-angle, leaving 9.3214° nominal angular clearance at 16:9. Standalone Node arithmetic assertions passed for 16:9, 4:3 and square, with a negative narrow-portrait case. This is projection geometry, not an actual visibility test.

Keep the eight-view REF registry unchanged. Retain the former pose as explicit pickup-body-detail (outside the default and REF profiles; accessible via --only=pickup-body-detail). Existing pickup-wheel-detail name now has a different camera, so earlier images are not matched against the revised one; start a new baseline. E2E records actual camera position, target, NDC, FOV, aspect, radius, distance and nominal radial clearance; fails on off-centre, clipped depth or insufficient margin. This is not a guarantee of an unobstructed tyre or complete suspension silhouette. Inspect a fresh original before declaring AFR12-034 resolved.

Current AFR-13 #1584 modifies truck materials and tests, not these capture/debug paths; avoid changes to its files. No authoritative simulation, source GLB, collisions, material/optics, non-debug camera, game rules, capture budgets or production changes. No local full repository checkout (GitHub DNS failure), Three.js unavailable locally; TypeScript build, browser E2E and game start not executed. No new screenshot claimed. All 34 existing IDs retained; no new defect ID required. Continue verification with existing AFR-24 tools and merged REF profiles when capacity permits.
