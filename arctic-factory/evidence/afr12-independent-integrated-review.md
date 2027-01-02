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
