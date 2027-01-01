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
