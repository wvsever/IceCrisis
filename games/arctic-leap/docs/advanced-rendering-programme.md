# AR-14 — Advanced rendering integration programme

Status: initial coordination register, 30 December 2026. Inspected main [c8bdf2e](https://github.com/wvsever/IceCrisis/commit/c8bdf2e26c285190f280a2d653c3a8221e1142d3). This register coordinates the existing [rendering strategy](rendering-strategy.md), [shader architecture](shader-architecture.md), [runtime qualification](runtime-qualification.md), [WG-10 acceptance](wg10-development-default-review.md), [VPT protocol](visual-playtesting.md), [Frost lifecycle](polar-bear-lifecycle.md) and [engineering ledger](../engineering/README.md); it does not supersede their authority, certify any feature or create an exclusive allocation. The owner-directed WebGPU-first policy in AGENTS.md is binding.

**Current navigation, 1 January 2027:** this register is the historical AR-14 planning snapshot. For ongoing implementation across the games, use [PRG-01–16](../../../docs/programme/photorealistic-rendering.md) and the [Arctic Engine](../../../arctic-engine/README.md). The paths, active PRs, proposed budgets and default gates below describe their original context. Current root development-first policy governs routine merges; photographic comparisons and independent review remain necessary for claims made from those activities, not a second merge approval gate.

## Observed capability inventory (historical snapshot)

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

At the inspected 30 December 2026 snapshot, observed active AR PRs: [#799](https://github.com/wvsever/IceCrisis/pull/799), AR-04 (fur-node and fiber-optics), and [#798](https://github.com/wvsever/IceCrisis/pull/798), AR-05 (ocean-node, surface and wave material). Both pending, not accepted. Reconcile AR-04 with FR2-09 #797 and #794 and FR2-10 #795; reconcile AR-05 with ocean/ice/reflection owners. No other AR PR observed in the open PR snapshot; this is not a statement that agents are inactive. Staged adult/comparator registration #788 (dependency #727), automatic capture #785, provenance #789, environment capture #777, motion #779, sequences #782, retention #787, replay #780, faults #763 and resource accounting #778 are open dependencies for respective evidence, not prerequisites to all development. Keep FR2-12 and VPT-01H #669 acceptance records separate. Do not duplicate a shared ledger or claim exclusive ownership by comment.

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


## Increment 2 — first-wave integration reconciliation (31 December 2026)

Observation base [c6e1f86](https://github.com/wvsever/IceCrisis/commit/c6e1f86b2d8852da7cc5ad1241e75a40f1bcfd32), after #823. #812 is merged. The preceding inventory is historical, not the current active queue. Reconciled merged PR metadata, their exact-head Actions run inventories, selected job steps and artifact inventories, and the changed filenames of all 19 observed open PRs. This is a point-in-time coordination snapshot, not an authenticated engineering lease or independent acceptance. No original archive bytes or screenshots were inspected in this increment.

### First-wave status and evidence pointers

All PRs below are reported merged by GitHub. The run IDs link to the PR-head workflow, **not** to the integrated main commit. Game QA and software capability QA report success for every row. VPT reports success where a run ID is shown; the absence of a run for AR-09's diagnostics-only change is not a pass. These statuses attest workflow outcomes only; they do not prove every domain pass executed or independently establish quality.

| AR / merged PR | Implemented increment (not full workstream closure) | Game QA | Software graphics QA | VPT optional |
| --- | --- | --- | --- | --- |
| AR-01 [#801](https://github.com/wvsever/IceCrisis/pull/801) | Native resource accounting, compute/copy/dispatch and TSL witness | [52847272295](https://github.com/wvsever/IceCrisis/actions/runs/52847272295) | [52847272145](https://github.com/wvsever/IceCrisis/actions/runs/52847272145) | [52847272148](https://github.com/wvsever/IceCrisis/actions/runs/52847272148) |
| AR-03 [#811](https://github.com/wvsever/IceCrisis/pull/811) | CPU fixed-tick regional guides with TSL deformation, not native guide compute | [52847596199](https://github.com/wvsever/IceCrisis/actions/runs/52847596199) | [52847596196](https://github.com/wvsever/IceCrisis/actions/runs/52847596196) | [52847595996](https://github.com/wvsever/IceCrisis/actions/runs/52847595996) |
| AR-04 [#799](https://github.com/wvsever/IceCrisis/pull/799) | Bounded fiber azimuth and wet glint, not measured physical BSDF | [52904597934](https://github.com/wvsever/IceCrisis/actions/runs/52904597934) | [52904597943](https://github.com/wvsever/IceCrisis/actions/runs/52904597943) | [52904597999](https://github.com/wvsever/IceCrisis/actions/runs/52904597999) |
| AR-05 [#798](https://github.com/wvsever/IceCrisis/pull/798) | Analytic gradient consistent with displaced ocean, not FFT | [52847182288](https://github.com/wvsever/IceCrisis/actions/runs/52847182288) | [52847182293](https://github.com/wvsever/IceCrisis/actions/runs/52847182293) | [52847182486](https://github.com/wvsever/IceCrisis/actions/runs/52847182486) |
| AR-06 [#800](https://github.com/wvsever/IceCrisis/pull/800) | Footprint-filtered sea-ice strata | [52853599516](https://github.com/wvsever/IceCrisis/actions/runs/52853599516) | [52853599662](https://github.com/wvsever/IceCrisis/actions/runs/52853599662) | [52853599487](https://github.com/wvsever/IceCrisis/actions/runs/52853599487) |
| AR-07 [#807](https://github.com/wvsever/IceCrisis/pull/807) | Height-dependent medium/high overcast sea mist | [52847435501](https://github.com/wvsever/IceCrisis/actions/runs/52847435501) | [52847435364](https://github.com/wvsever/IceCrisis/actions/runs/52847435364) | [52847435459](https://github.com/wvsever/IceCrisis/actions/runs/52847435459) |
| AR-08 [#803](https://github.com/wvsever/IceCrisis/pull/803) | Height-gated snow contact occlusion | [52904446151](https://github.com/wvsever/IceCrisis/actions/runs/52904446151) | [52904446186](https://github.com/wvsever/IceCrisis/actions/runs/52904446186) | [52904446119](https://github.com/wvsever/IceCrisis/actions/runs/52904446119) |
| AR-09 [#808](https://github.com/wvsever/IceCrisis/pull/808) | Original PNG temporal screening; no runtime TAA/history | [52847441339](https://github.com/wvsever/IceCrisis/actions/runs/52847441339) | [52847441547](https://github.com/wvsever/IceCrisis/actions/runs/52847441547) | No run observed |
| AR-10 [#809](https://github.com/wvsever/IceCrisis/pull/809) | GPU analytical trajectory wind, CPU bounded pools | [52847505583](https://github.com/wvsever/IceCrisis/actions/runs/52847505583) | [52847505356](https://github.com/wvsever/IceCrisis/actions/runs/52847505356) | [52847505360](https://github.com/wvsever/IceCrisis/actions/runs/52847505360) |
| AR-11 [#806](https://github.com/wvsever/IceCrisis/pull/806) | Exact repeated-frustum visibility reuse, not GPU culling | [52904379780](https://github.com/wvsever/IceCrisis/actions/runs/52904379780) | [52904379807](https://github.com/wvsever/IceCrisis/actions/runs/52904379807) | [52904379788](https://github.com/wvsever/IceCrisis/actions/runs/52904379788) |
| AR-12 [#810](https://github.com/wvsever/IceCrisis/pull/810) | Bounded frame cadence and long-session diagnostics | [52847551095](https://github.com/wvsever/IceCrisis/actions/runs/52847551095) | [52847551038](https://github.com/wvsever/IceCrisis/actions/runs/52847551038) | [52847551319](https://github.com/wvsever/IceCrisis/actions/runs/52847551319) |

AR-02 and AR-13: no corresponding merged/open PR identified in this bounded discovery. Do not interpret that as inactivity, implementation absence, or acceptance. The independent acceptance register remains AR-13-owned. First-wave state is merged implementation with successful observed PR workflow outcomes; exact integrated-head, domain visual, representative hardware and independent acceptance remain open. At observation the main push run [52911153174](https://github.com/wvsever/IceCrisis/actions/runs/52911153174) was queued (operational readiness only); no combined rendering qualification inferred.

### Artifact triage: first fur, ocean and compute increments

Artifact IDs below were listed as unexpired at observation. The VPT jobs inspected for #798 and #799 both used targeted **engine / witness** scope on WebGPU and WebGL 2, successfully indexed originals and verified the published case inventory. These are not comprehensive matched adult/near-water/lighting/motion cases. Names bind the exact candidate head; verify receipts, original bytes and scope before reusing them. Do not elevate artifact existence to original-image inspection.

| Exact PR head | Run | WebGPU artifact | WebGL 2 artifact | Other |
| --- | --- | --- | --- | --- |
| 17838c3992c7932fe393bf86e6b2d616ba952cb6 (#798) | 52847182486 | [18285146108](https://github.com/wvsever/IceCrisis/actions/runs/52847182486/artifacts/18285146108) | [18283441514](https://github.com/wvsever/IceCrisis/actions/runs/52847182486/artifacts/18283441514) | Build 18282632112 |
| 4a2978758664eccd85b536261609dcc062886f61 (#799) | 52904597999 | [18305900778](https://github.com/wvsever/IceCrisis/actions/runs/52904597999/artifacts/18305900778) | [18305391855](https://github.com/wvsever/IceCrisis/actions/runs/52904597999/artifacts/18305391855) | Build 18304647968 |
| f7f8ca9abe40b8cd2544aa341683090c03cc3e3e (#801) | 52847272145 | [18280848682](https://github.com/wvsever/IceCrisis/actions/runs/52847272145/artifacts/18280848682) | [18282073361](https://github.com/wvsever/IceCrisis/actions/runs/52847272145/artifacts/18282073361) | Reconciliation 18283985803 |

The #801 software workflow's native TSL fixture-witness step and backend reconciliation job reported success; it does not yet prove mandatory AR-01-specific receipt coverage or actual indirect draw execution. #825 explicitly addresses that gap. Do not make any new feature depend on an inferred indirect execution result. #824 adds an isolated actual-backend fiber angular witness; it does not replace matched gameplay evidence.

### Current integration contention and sequencing

The 19-open-PR snapshot includes #840, #839, #838, #837, #834, #833, #832, #831, #830, #829, #828, #827, #826, #825, #824, #785, #782, #778 and #777. No overlap with this register was observed. Several open PRs share runtime paths, so merge order and exact-head requalification matter even if GitHub reports a clean textual merge:

| Shared path | Open PRs | Required reconciliation before combined qualification |
| --- | --- | --- |
| game/src/rendering/node-presentation.ts | #830 AR-09, #831 AR-12, #837 adaptive sharpness | Coordinate pass timing ownership first; preserve existing timestamp/fence semantics, temporal invalidation and adaptive resolution. Rebase successors and verify all three behaviors together. |
| game/src/rendering/scene.ts | #830 AR-09, #837 adaptive sharpness, #782 VPT-01B | Preserve deterministic capture controls and replay, freeze temporal histories for diagnostic sequences, verify startup/restart/loss. |
| Native compute contracts and fixture inventory | #825 AR-01, #829 FFT, #834 guides, #833 snowfall | Separate synthetic witnesses from playable consumers. Verify exact shared compute lifetime, bound limits, deterministic numerical witnesses and no fallback masquerading as native. Do not duplicate device ownership. |
| Frost material/groom interaction | merged #799, #794, #797; open #824, #834, #840, #839, #838 | Compare same model revision when assessing optics/dynamics, and same game build when assessing model changes. Preserve original registered bytes. |
| Ocean/ice/light coupling | merged #798/#800/#803/#807; open #826/#827/#829/#832 | Evaluate reflection/roughness and contact independently; keep analytic water compatibility and shared light profile, measure combined pass cost. |

Suggested sequence (not a merge authorization): qualify/reconcile #825 native evidence first for consumers that need new compute; continue independently scoped #824, #826–828 and #832 when their own checks permit. Integrate #831 timing, #837 adaptive policy and #830 temporal lifecycle serially against fresh main with #782 capture coordination; the exact ordering should be agreed by their owners based on current conflicts and dependencies. Keep #829/#834 numerical experiments isolated from default gameplay until their runtime and budget gates are met. #833 native snowfall remains experimental. Do not wait for all AR workstreams to finish. Recheck new PRs and changed paths after each merge; no forced conflict resolution or changes to required checks.

### Next targeted capture milestone — registered adult pair

[#788](https://github.com/wvsever/IceCrisis/pull/788) is merged (merge commit de59c34313f99100d2b93442a8b0f160f0d11319). Per its PR metadata the original immutable DEV pair was registered, not artistically accepted. #794/#797 are also merged; #789 provenance, #787 retention, #780 replay and #779 motion review are merged. #785 automatic DEV capture, #777 environmental slices and #782 sequence work remain open at observation. Use the existing VPT manual dispatch rather than create another workflow or rely on automation not yet merged. The clean isolated build and exact selected revision must be verified; #727 stays open.

| Variant | Exact DEV selection commit | Exact stage revision |
| --- | --- | --- |
| Comparator | 2e43a99cc0e387e6ce86aeea8786e547edb80121 | 4af7d06f4fa18c1ca75cf15b9adf00dfae74fd0992ba7d024be0d1e21f327682 |
| Frost | 5fd2f275a2cc4d26b00f5947756de7ddf5f0a9de | 51af657afaad8ab5760dc554696909d59b331854398c84f97a3f0104eb1f588d |

Dispatch [existing optional VPT workflow](https://github.com/wvsever/IceCrisis/actions/workflows/arctic-leap-visual-playtesting.yml) after reconciling its current input schema. Use the same immutable integrated game commit for both variants (initial target c6e1f86b2d8852da7cc5ad1241e75a40f1bcfd32 if compatible), model_stage DEV, corresponding model_revision and model_selection_commit above, profile comprehensive, build_run off, backend webgpu and matching camera/light/quality/seed settings. Start with anatomy:slice on each variant, then select supported wet/coat and movement slices through the actual pinned catalogue (do not claim a case that is unavailable). Use WebGL 2 separately for compatibility. Retain the original PNG digests and complete selection/build receipts for AR-13/FR2-12, not just artifact IDs. If a staged build or slice cannot be prepared, record failure and preserve the exact requested selection; never substitute legacy. This is a capture plan, not a dispatched run.

For AR-04 shader-only attribution use the same immutable adult model on a pre-#799 compatible build and the candidate/integrated build, checking for intervening material, groom or light changes; for AR-05 use the same model and matched wave phase, near-water/horizon, low/high and daylight/overcast/night, followed by recovery/swim and ice-edge frames. If compatibility or missing capture controls prevents isolated A/B comparison, label it a combined regression baseline, not a causal visual claim. The earlier targeted engine witnesses cannot close either domain's visual acceptance.

### Physical evidence and budget handoff

Merged #823 reports an Intel Arc xe-lpg laptop / Chrome / 1920x1080 high northern-lights measurement: main pass 9.37/9.18 ms before versus 8.72/8.59 ms after, sky-alone 3.47/3.47 versus 2.88/2.82 ms; the author reports near-identical pixels and no demonstrated sharpness improvement. This is a PR-author-reported single-device result (lowest of four samples), not an independently reviewed multi-device distribution or approved frame-time budget. AR-12 should retain exact build/capture and timing receipts, reproduce full distributions and combine the result with #831 per-pass timing after shared-path reconciliation. Do not extrapolate to other GPUs, profiles or the combined AR workload. All budget thresholds remain UNESTABLISHED pending representative physical-device review.

No runtime changes, new screenshots, original-byte hash verification, feature activation, production authorization or independent acceptance in this increment. The next actionable integration gate is combined exact-head qualification of the serially reconciled presentation/lifecycle work plus bounded adult-pair captures. Existing independent improvements may merge in parallel.


## Increment 3 — bounded native presentation integration (31 December 2026)

Pinned main [048a92e](https://github.com/wvsever/IceCrisis/commit/048a92ec59b1f801585a3364fb02a6eb79e93556). #846, #831 per-pass timing, #837 adaptive sharpness, #830 temporal bookkeeping, #825 mandatory native compute/indirect witness and #843 deterministic groom ribbons are merged. #824, #826–829 and #832–834 also merged. Source reconciliation is not combined-head qualification.

A specific integration defect exists at this base: GpuFrames admits one warm-up frame and then up to two concurrent GPU frame callbacks, while TemporalSequence previously invalidated its generation on *any* overlapping submission. Thus a supported steady-state workload could continually restart temporal sample indices even without resolution changes or failure. Current temporal phase is diagnostics/bookkeeping only; this does not demonstrate visual flicker or incorrect history blending in the current game.

The scoped correction shares the existing GPU submission capacity rather than introducing a second frame-admission policy. Distinct indices are assigned at submission, and completion advances the committed sample count only over an ordered completed prefix. A completed successor buffered behind its predecessor survives the presentation finally-abort. Failed predecessors, resolution/replay/camera/device resets, disposal or capacity overflow invalidate outstanding tickets; stale completions cannot revive them. If a third ticket arrives while two records remain buffered (including a completed successor behind a stalled predecessor), conservatively invalidate the generation rather than retaining unbounded history. This does not serialize the renderer, change GPU queue capacity, allocate GPU resources, add fences, apply jitter to the gameplay camera or activate temporal history. Queue-fence completion is not an independent GPU validation receipt.

Regression tests exercise the actual GpuFrames admission class with controlled asynchronous callbacks, plus out-of-order completion, duplicate completion, buffered-successor failure, reset, disposal and capacity overflow. These are unit-level lifecycle witnesses, not original screenshots or native GPU execution. Existing mandatory CI remains unchanged; verify exact-head Game QA/software backend results, then the actual combined presentation/recovery/replay witness. Coordinate subsequent depth/motion/reprojection #858 against this contract before enabling history or relying on temporal stability. Do not equate this CPU bookkeeping correction with accepted TAA.

New native compute work #852 (persistent scheduling and optional native timestamps) and #854 (compute profiling and isolated timestamp probe) needs shared resource ownership and timing reconciliation before integrating consumers #856 (ocean), #857 (visibility), #859 (fur guides/ribbons) and later playable effects. No duplicate scheduler, buffer budget or timestamp slot. Continue independently scoped work when qualified. The adult capture plan and independent visual/hardware budget gates above remain outstanding; no new capture dispatched in this increment.


## Increment 4 — native compute timestamp contract reconciliation (31 December 2026)

Pinned main [7dc3a7c4](https://github.com/wvsever/IceCrisis/commit/7dc3a7c4c0602bb9ba245c57b86d40ed7820b545). Merged #869, #852 and #854 have successful observed exact-PR-head Game QA/software graphics workflows (respectively [52934709825](https://github.com/wvsever/IceCrisis/actions/runs/52934709825) / [52934709802](https://github.com/wvsever/IceCrisis/actions/runs/52934709802), [52933772356](https://github.com/wvsever/IceCrisis/actions/runs/52933772356) / [52933772270](https://github.com/wvsever/IceCrisis/actions/runs/52933772270), [52950193234](https://github.com/wvsever/IceCrisis/actions/runs/52950193234) / [52950193277](https://github.com/wvsever/IceCrisis/actions/runs/52950193277)). These are candidate-head results, not current combined-head qualification.

AR-01 persistent pass sampling and AR-12 isolated benchmarking had separate timestamp conversions. The persistent path accepted quantized zero but could convert deltas outside the exact integer range; the isolated probe deliberately discards zero and unrepresentable deltas. Both now share the same unsigned 64-bit range, monotonicity and safe-integer delta validation before conversion to milliseconds. The zero policy is explicit: persistent sampling may retain quantized zero, whereas the existing isolated probe contract requires a positive duration. This preserves current receipt consumers, not a claim that zero indicates negligible GPU work. Before unifying the public timing result semantics, review the receipt validators and evidence consumers with AR-01/12.

The persistent slot now rejects unreserved or duplicate collection, rejects cancellation or encoder reuse while a map is outstanding, retains ownership until the asynchronous collection settles, and returns a defensive copy of the last sample. Terminal disposal can close the slot because the owner destroys its buffers; late completion cannot publish a sample. Unit regressions simulate quantized zero, precision/range faults, saturation, mapping failure and terminal disposal. No new query sets, allocations, GPU waits, readbacks, renderer changes or quality decisions.

**Resource and sequencing handoff:** #896 (native batch scheduling, resident pairs) and #900 (HDR target and reservation accounting) both change native-compute.ts. Reconcile serially against fresh main, preserving one admitted device, queue, budget and resource identity contract, plus exact-head mandatory receipts. This increment intentionally does not touch their active paths. The current persistent and isolated timestamp APIs still allocate distinct query resources; coordinate their eventual common slot ownership in a subsequent scoped change after the overlapping PRs are reconciled. Until then, do not enable simultaneous diagnostic modes for comparative timings; report logical reserved bytes separately from driver residency and preserve the existing no-instrumentation ordinary frame path. Do not treat either timer as total frame GPU duration. New domain compute experiments remain subject to capability, loss, lifecycle, replay, actual visual and physical budget gates; no default activation in this increment; the later owner direction below governs development activation.

**Frost capture dependency:** #886 proposes corrected immutable DEV revision e2b7ec1689c2fe05ddf0c4c14af29b432ba9a34bcf201d95e37883db7dc19de9 at selection head 721dd72e71d8f56781089350091a122c28dea527, preserving prior DEV revision 51af657afaad8ab5760dc554696909d59b331854398c84f97a3f0104eb1f588d. The PR reports clean isolated build and byte validation in run 52934412094, not browser evidence. Use the #785 automatic route on the actual merged DEV pointer change and #898 independent evidence checks when qualified. Verify original PNGs, exact revisions and both actual backends. REF-05 #878 is merged but live REF dispatch remains disabled pending independent acceptance and owner activation; do not submit live requests or use wake-up commits. No screenshot was generated or inspected by AR-14 here.

No overlapping changed paths with this increment were observed in the 17-open-PR inventory. No local execution, new hardware benchmark, numerical performance budget, artistic acceptance or production activation is claimed. Exact-head CI for this increment remains required.

## Owner direction, 31 December 2026

The owner wants the [photographic target](../../../AGENTS.md#development-phase-and-photographic-target) without release gates in the way. For this programme:

- A feature that runs without errors on native WebGPU and looks better in matched pictures may be on by default in development builds. The full matrix of AR-13 stays for a release. This replaces "default off for unqualified advanced effects" for development builds.
- Combining comes next: strands with dynamics and fibre light on the bear, spectral ocean with reflections, cloud with light and shadows, temporal passes over all of it.
- AR owners name which parts are general. They move to a shared place for Last Bear Standing, Arctic Rescue, Ice Race and Last Ice, see the [plan of the games on foot](../../../docs/programme/photographic-visuals.md).

### Increment 4 reconciliation

The initial exact-head [Game QA run 52960287985](https://github.com/wvsever/IceCrisis/actions/runs/52960287985) failed after artifact finalization returned invalid JSON on five attempts; browser lane 1 was cancelled and the final gate lacked its discovery evidence. Both software backend capability jobs passed. This is not a verified combined-head pass; retain mandatory evidence gates and rerun on the reconciled head.
