# AR-14 — Advanced rendering integration programme

Status: initial coordination register, 30 December 2026. Inspected main [c8bdf2e](https://github.com/wvsever/IceCrisis/commit/c8bdf2e26c285190f280a2d653c3a8221e1142d3). This register coordinates the existing [rendering strategy](rendering-strategy.md), [shader architecture](shader-architecture.md), [runtime qualification](runtime-qualification.md), [WG-10 acceptance](wg10-development-default-review.md), [VPT protocol](visual-playtesting.md), [Frost lifecycle](polar-bear-lifecycle.md) and [engineering ledger](../engineering/README.md); it does not supersede their authority, certify any feature or create an exclusive allocation. The owner-directed WebGPU-first policy in AGENTS.md is binding.

## Observed capability inventory

Source presence is not runtime qualification. Recheck exact current main and active PR heads before integrating each increment. Paths below are relative to game/src/rendering/ unless specified.

| Capability | Existing integration surface | Disposition at inspected main |
| --- | --- | --- |
| Backend admission, lifecycle | backend-selection.ts, graphics.ts, webgpu-graphics.ts, first-frame-startup.ts, native-environment-startup.ts, recovery-lifecycle.ts, recovery-scene-owner.ts | Automatic native preference implemented; explicit WebGPU fails closed. Reuse existing lifecycle. Earlier software startup/replay/loss evidence is documented by WG-10, not current-head hardware acceptance. |
| Shared shader semantics | shaders/capabilities.ts, shaders/surface.ts, shaders/optics.ts; shader-architecture.md | TSL capability gates and shared optics exist; use them, inventory actual dispatch/format/limit requirements. |
| Frost | fur-node.ts, fur-node-coat.ts, fur-node-groom.ts, fur-node-shell.ts, fur-node-lock.ts, fur-node-skin.ts, fur-weather.ts, bear-anatomy-materials.ts | Existing node presentation; FR2 owns source anatomy and groom revisions. Physical strand rendering/dynamics and comparative acceptance unqualified. |
| Ocean | ocean-node.ts, ocean-surface-node.ts, ocean-wave-material.ts, ocean-optics.ts, ocean-reflection.ts, ocean-ice-edge.ts, swim-wake.ts | Improve existing wave and optical contracts; spectral compute feasibility not established. |
| Ice/snow | snow-node.ts, snow-pattern.ts, contact.ts, paw-contact.ts, brash-node.ts, pack-node.ts | Existing snow/contact and ice presentation; keep authoritative contact/geometry untouched. |
| Atmosphere/light | atmospheric-scattering.ts, webgpu-lighting.ts, node-environment.ts, node-night-sky.ts, aurora-node.ts, stable-sun-shadow.ts | Existing native day/night scene; extend shared light inputs rather than fork exposure or sky. |
| Scene, reflection, temporal | node-scene.ts, node-reflection-scene.ts, node-presentation.ts, quality.ts, sharpness.ts, resolution-timing.ts | Existing scene, mirror and adaptive resolution. No blanket claim of SSR, TAA, volumetrics or GI. |
| Effects/visibility | effects/, lod.ts, brash-cull-index.ts, far-berg-batches.ts, far-berg-index-compaction.ts | Existing cosmetic effects and optimization; measure bottlenecks before adopting GPU-driven replacements. |
| Performance/evidence | gpu-frames.ts, webgpu-frame-timing.ts, gpu-timer.ts, node-stats.ts; game/qualification/; VPT workflow | Existing instrumentation, software qualification and capture infrastructure. Physical GPU budgets unestablished. |

The historical software witnesses in WG-10 increment 4 and [visual review](visual-review-2026-12-30.md) bind older main ca01e090b623f3ed185dbdc022af05838c510018. They do not prove this commit, a later Frost DEV revision, or hardware performance. In particular historical local receipts not retained cannot substitute for original exact-head Actions artifacts.

## Ownership and dependencies

Dependencies are contracts and evidence, not blanket merge blockers. Each agent reconciles its current paths with existing GPU/WG/FR2/VPT owners before editing.

| Owner | Scope / existing owner interface | Dependencies / integration boundary |
| --- | --- | --- |
| AR-01 | Native compute, capability and lifetime contracts; GPU-01/02, WG-01/02/03/08 | Existing renderer/device epoch, bounded resource ownership; reusable interface for AR-02–12, no alternate renderer |
| AR-02 | Fur geometry/render representation; GPU-03, FR2-08 | AR-01 where compute needed, exact FR2-01 integrated model and grooming contract |
| AR-03 | Fur secondary dynamics/wetness | AR-01/02, FR2-07/08/09, AR-10 event inputs; cosmetic only |
| AR-04 | Fur optical response; GPU-03, FR2-09/10 | AR-02/03, shared optics/light and authored material contract; no competing coat |
| AR-05 | Ocean simulation/optics; GPU-04, WG-05 | AR-01, existing CPU wave/contact contract, AR-06/07/08/09/10 |
| AR-06 | Ice/snow materials; GPU-05, VQ-05/06 | AR-05/07/08, existing contact semantics; no collision mutation |
| AR-07 | Atmosphere/sky/aurora; GPU-06, WG-04 | AR-05/06/08/09, single existing light profile |
| AR-08 | Reflections/shadows/indirect light | AR-04/05/06/07, GPU-06, FR2-10, shared pass order |
| AR-09 | Temporal/postprocessing | AR-04/05/07/08/10/11, existing camera/quality, history invalidation |
| AR-10 | GPU cosmetic particles/interaction; GPU-07 | AR-01/03/05/06/07/09, authoritative event inputs only |
| AR-11 | GPU-driven visibility/LOD; GPU-08, WG-06/08 | AR-01/02/10/12, preserve diagnostic LOD and reflected silhouette |
| AR-12 | Performance measurement and budget review; WG-07/08/09, GPU-09/10 | Existing instrumentation and all enabled domain passes |
| AR-13 | Independent advanced-rendering acceptance | Matched original VPT evidence and AR-12 physical measurements; no implementation or self-approval |
| AR-14 | Integration plan, conflict reconciliation, feature/default gates, shared budget and regression register | All AR owners; FR2-12 #770, FR2-01 staged registration, VPT-01A–L, GPU-10 #345 and WG-10 #517 |

Current observed active AR PRs: [#799](https://github.com/wvsever/IceCrisis/pull/799), AR-04 (fur-node and fiber-optics), and [#798](https://github.com/wvsever/IceCrisis/pull/798), AR-05 (ocean-node, surface and wave material). Both pending, not accepted. Reconcile AR-04 with FR2-09 #797 and #794 and FR2-10 #795; reconcile AR-05 with ocean/ice/reflection owners. No other AR PR observed in the open PR snapshot; this is not a statement that agents are inactive. Staged adult/comparator registration #788 (dependency #727), automatic capture #785, provenance #789, environment capture #777, motion #779, sequences #782, retention #787, replay #780, faults #763 and resource accounting #778 are open dependencies for respective evidence, not prerequisites to all development. Keep FR2-12 and VPT-01H #669 acceptance records separate. Do not duplicate a shared ledger or claim exclusive ownership by comment.

## Integration sequence and defect priorities

1. Preserve existing playable startup, quality presets and deterministic tapes. Establish a matched existing-rendering baseline with exact loaded model and explicit profile; use VPT rather than a new screenshot pipeline. Collect existing WG/GPU checks and physical measurements as separate evidence.
2. Integrate small independently qualified TSL improvements as they land, even before compute infrastructure is complete. First verify existing coat, mouth/eye, water and contact defects; compare exact same Frost revision when isolating a renderer change. Do not combine asset and shader changes in an A/B comparison without a factorial comparison or an explicit confounder.
3. AR-01 delivers bounded, device-epoch-aware compute contracts; domain experiments consume only the needed interfaces. Optional pass failure disables that cosmetic feature with an explicit reason, never authoritative gameplay. Central lifecycle, shared shaders and quality changes require coordination with their owners, not parallel replacement.
4. Add ocean/ice/atmosphere/reflection, fur dynamics, temporal reconstruction and GPU-driven culling only when a measured or visible defect justifies the increment. Verify combinations for shared storage, feedback, pass ordering, temporal resets and resource pressure. An expensive feature can remain experimental while independent improvements merge.
5. AR-12 compares individually enabled and combined features on representative hardware; AR-13 independently reviews original evidence. Promote a qualified feature into ordinary development defaults only after its gate below. Release remains a separate WG-10/GPU-10/M5 and owner decision.

Historical review defect candidates (not re-confirmed at this base): R1 wet spotted coat, R2 wet eye/mouth, R5 tick-zero pose mismatch, R15 swimming fur silhouette: prioritize FR2/AR-02/03/04 and VPT; R4 unlit foam and R11 contact rings: AR-05/06; R6 spray/breath density: AR-10; R8/R9/R10/R14 shadow/coat/sky coherence: AR-07/08/04. R3 catch/visual contact goes to existing gameplay/animation owner, not a graphics physics rewrite. Reopen or close only with matched evidence and independent review. AR-13 maintains its evidence-linked defect dispositions; this register tracks dependencies and priorities, not duplicate acceptance.

## Shared contracts and experimental configuration

Reuse Three.js WebGPURenderer/TSL and existing graphics, startup and recovery owners. Feature proposals declare owner, source paths, existing interface reused, requested versus effective enablement, prerequisite features/limits and resource formats, pass ordering and read/write ownership, allocation and disposal on device epoch change, quality-dependent workload, fallback/omission, deterministic initialization seed, replay invariants and diagnostics. Pass resources are owned and disposed once; borrowed assets/textures are not disposed by consumers. Avoid GPU-to-CPU readbacks in frame loops; no storage or history survives device loss without reconstruction. Unknown capability fails closed. No per-frame pipeline or graph allocation without measured justification.

Use the current quality.ts low/medium/high presets and existing light profiles, not another parallel quality enum. Existing density values are 1/1.5/2, shadow dimensions 1024/2048/4096, mirror ratios 0/0.5/1 and fur shell layers 5/10/16 respectively; these are configured workload knobs, not hardware performance targets. Add experimental switches through the existing configuration owner in a separate implementation PR, default off for unqualified advanced effects; record requested/effective values and disable reasons in the existing diagnostics and VPT capture configuration. Do not change the automatic WebGPU preference or add a new default WebGL implementation. Explicit WebGPU capture/qualification never accepts fallback. Automatic mode may use the established classified compatibility path; unsupported optional compute uses a documented cosmetic omission/alternative, preserving controls, cues and collision. No parity mandate for optional compute effects.

## Integrated resource and frame-time budget register

AR-12 and AR-14 jointly review measurements before setting numerical budgets, per AGENTS.md. All numbers remain UNESTABLISHED pending representative physical integrated/discrete laptop data; do not infer them from SwiftShader. Use existing GPU timestamps where available, separate GPU durations from CPU submission and total frame latency; query unavailability is not zero. Record baseline and candidate at matched viewport/DPR, profile, seed, model, backend, browser/OS/adapter and warm-up/window/repeats. Track p50/p95/p99, stutters, cold/warm startup, pipeline compilation, draws/triangles/dispatches, resolution, resource counts and memory (measured versus estimated), and sustained/repeated recovery. Avoid summing overlapping pass times as if they were serial GPU cost.

| Budget owner | Resource/workload | Proposed budget status |
| --- | --- | --- |
| AR-01/12 | Device-wide buffers/textures, allocation peak, transient targets, compilation/startup | UNESTABLISHED |
| AR-02/03/04 | Fur geometry/groom/compute, shading and reflection cost | UNESTABLISHED |
| AR-05/06/07 | Ocean, ice/snow, atmosphere buffers/targets/sampling | UNESTABLISHED |
| AR-08/09 | Reflection/shadow passes, history and postprocess targets | UNESTABLISHED |
| AR-10/11 | Particle capacity, visibility/compaction and indirect work | UNESTABLISHED |
| AR-12/14 | Combined CPU/GPU frame-time distribution, memory and adaptive response | UNESTABLISHED |

Require independently reproducible baseline, candidate-only and combined observations before enabling a feature by default. When resources contend, preserve gameplay/cues and the admitted quality profile semantics, reduce optional effect complexity or disable the offending experiment; record actual effective settings and reason. No unmeasured threshold or performance promise.

## Qualification and change control

Every candidate is a scoped PR starting from a reconciled exact main, recording changed paths, dependencies and expected fallback. Existing mandatory checks stay intact. Reuse GPU/WG shader/dispatch witnesses and exact-head game QA; use positive and negative validation, storage/dispatch bounds, missing-feature and loss/recovery tests where applicable. Trigger narrowly routed optional VPT capture on visual changes, with comprehensive slices on integration milestones; never treat an omitted/skipped case as success.

For each feature, retain one evidence entry in the existing VPT/AR-13 records: issue/PR and exact head/build inventory digest, immutable asset stage/revision/selection commit/runtime GLB SHA-256, other loaded model hashes, requested and actual backend plus hardware/software/unknown adapter classification, profile/light/feature flags, seed/tape/tick/camera/viewport/DPR, capture case ID, original PNG SHA-256 and Actions run/artifact ID, baseline links and digests, diagnostics/compute dispatch receipts, deterministic replay comparison, measured/estimated/unavailable resource and frame metrics, failure and recovery observations, independent reviewer and disposition. Use original PNG bytes, not modified store copies, composites or Blender stand-ins; if originals expired or cannot be fetched, mark evidence unavailable and recapture. Preserve both before and after original evidence. A requested backend flag, successful API probe or fallback is never native execution evidence.

Gate states: proposed → implemented (possibly merged but experimental) → exact-head functional/visual evidence → independently accepted → eligible for development default; rejected or unavailable evidence reopens the applicable gate. Acceptance is feature-specific and exact-revision-specific; changes in dependencies invalidate affected evidence. Separate native software functional, WebGL compatibility, physical hardware performance and independent visual results. AR-13 does not approve its own implementation; follow existing independent-review identity requirements. No blanket sign-off by AR-14. Existing mandatory CI and independent release/asset approval cannot be weakened.

Production readiness requires exact integrated release build and approved asset closure, actual native and fallback support matrix, reproducible original visual evidence, representative hardware budgets and sustained stability, bounded startup/rollback and device-loss recovery, deterministic gameplay tapes, security/CSP/HTTPS and Keystone qualification, independent acceptance and owner release decision. PRD and production authority stop remain unchanged; DEV/TST experimentation is isolated. Record rollback by disabling the qualified feature or reverting its scoped revision without silently substituting model bytes.

## Initial disposition

No AR feature is independently accepted by this register. No new runtime, model, CI workflow, budget threshold, feature switch, renderer or production authorization is introduced. Next integration candidates are #799 and #798 after exact-head evidence, shared-interface and cross-PR review; other independently qualified corrections may proceed in parallel. Reconcile this register on each integration PR rather than declaring completion on merge.
