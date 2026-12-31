# VPT-01D — animation and biomechanics screenshot sequences

Implementation lane: independent capture tooling only. Base: `eac1675f99ee4d13e05e026c03b22c81a25924a0`. Reuses VPT-01B's actual browser capture, fixed tick replay, verified asset identity, existing catch witness and VP-04 course recovery witness. No gameplay or model changes.

## Execution

From games/arctic-leap/game, use the same verified static build, Chromium software adapter environment and stage-selection inputs as visual-capture.md and visual-playtesting-ci.md. Run:

```sh
npx playwright test --config playwright.visual-animation.config.mjs
```

Select a single scenario with `--grep locomotion`, `--grep catch` or `--grep recovery`. Set GPU_CI_BACKEND explicitly; set VPT_SMOKE=1 only for labelled smaller smoke evidence. Default captures are 1920 × 1080, DPR 1, steady gameplay camera, low quality, daylight, HUD hidden. DEV/TST require the same immutable Factory selection and digest as VPT-01B. Do not request a different model by silently using legacy.

The dedicated config is opt-in. VPT-01A owns manual workflow routing and artifact budgets; the current targeted workflow is unchanged. For integration, invoke this config as a separate optional profile and upload test-results/visual-animation including originals, manifest and index, with bounded retention. No mandatory PR gate expansion.

## Catalogue and comparison

Three isolated spawn-to-checkpoint runs: locomotion (default seed), verified catch and safe landing (default seed), deliberate water entry with an actual missed snap and recovery (seed 2). Plans are versioned, bounded to 1500 ticks and 64 unique PNGs per scenario. Consecutive windows surround critical transitions; sampled gait, climb and post-recovery windows complement them. Overlapping windows reference one original per tick. No arbitrary sleeps, pose injection or animation edits. If a required event is absent or capture fails, the scenario fails; a missing scenario is incomplete.

Each scenario writes animation-plan.json (complete canonical input tape, group membership and expected states), animation-index.json (plan hash, stage, commit, course, tape, checkpoints and limitations), and contact-sheet.html linking original frames under frames/. The engine writes capture-run.json with observed state, camera, loaded asset identities and PNG digests. Preserve the entire directory. Compare matched plan/course/tape digests and case IDs across model revisions; compare backend, quality, viewport and camera separately. A difference in simulation or plan requires a newly labelled baseline, not a silently matched pair.

Inspect originals for foot sliding, gait rhythm, articulation, clipping, transition continuity, weight transfer, catch alignment, landing and climb contact. Input transitions are not measured acceleration. The wet-coat recovery window schedules ordinary idle ticks following the climb; no exposed shake or clip/bone telemetry confirms the observed pose. The reviewer must inspect the original frames and classify missing or unclear evidence rather than infer a successful shake. The current gameplay camera can obscure paws or face; VPT-01C owns close-up camera catalogue. No video encoder is added in this increment. HTML contact sheet is a local navigation derivative, not new screenshot evidence.

Exact-head browser execution, independent image inspection, comparative runs and VPT-01A workflow integration remain required before declaring VPT-01D verified. No performance, visual or production acceptance is implied.

## Matched animation review preflight

After retrieving both complete scenario directories through the approved VPT-01G transport, run from game:

```sh
node e2e/visual-capture-animation-compare.mjs /path/before/animation /path/after/animation
```

The preflight rechecks the VPT-01F receipt, plan/index bindings, checkpoint identities, original PNG size/hash/header, complete case/group inventory and matching observed gameplay state, camera and renderer configuration. It allows model/checkout changes but refuses a mismatched plan or capture configuration. It does not decode original pixels, establish authenticated artifact origin, or review animation quality; use VPT-01G retrieval/decoding and PB-12 review separately. A different camera, browser or renderer requires a separately labelled comparison. Keep original screenshots and both manifests.

## Presented animation observations (schema 1)

The existing debug observation lane now records the already posed rig at the same completed main picture as the camera receipt. Each screenshot frame includes clip names, sampled times and blend weights, stride, sampled coat state, shake spray phase, world-space joint origins and floe-local horizontal joint origins when supported. Missing rig landmarks are explicit nulls, not synthesized points. The screenshot engine checks that the observation is unchanged during PNG acquisition. The animation scenario validates clip coverage, normalized weights, mode/tick and landmark inventory and reports observed active clips, missing landmarks, wetness and shake ticks. The recovery scenario preserves its index and frames then fails if no wet sample or active shake phase was observed.

This supersedes the earlier lack-of-telemetry limitation; it is still CPU-side evidence, not proof of rasterized visibility, paw sole contact, continuous motion, physical acceleration or artistic acceptance. Joint origin motion relative to drifting ice is useful for independent inspection but is not a measured foot-sliding verdict. No animation behavior or asset has been changed. Exact-head browser execution of the dedicated animation config remains necessary.

## Quantitative movement diagnostics (schema 1)

Each scenario writes animation-metrics.json, linked and hashed by the index. It records per-group frame pairs, world-space joint displacement, same-floe horizontal paw-origin movement (only when both endpoints are supported ice), vertical motion, fore/hind limb bend angles, segment lengths and clip blend L1 change. Instantaneous-rate proxies are emitted only for consecutive ticks with positive rendered sample-time separation; skipped ticks are labelled sampled intervals. Missing or degenerate landmarks and changes of support are unavailable, not zero. Units are metres, radians and seconds. Use original PNGs to determine actual contact, interpenetration and weight bearing. No universal defect thresholds or automatic visual acceptance are imposed. The quantitative report is diagnostic only and does not change animation or simulation behavior.

## Animation capture cost and trace experiment

The full WebGL 2 locomotion lane in [run 52767460331, job 163324709229](https://github.com/wvsever/IceCrisis/actions/runs/52767460331/job/163324709229) exceeded the 900-second Playwright deadline while inside screenshot acquisition. This does not isolate PNG encoding, GPU completion or trace overhead. The old configuration inherited full retain-on-failure tracing, including auxiliary screenshot and DOM snapshot collection. The animation-only default now retains action/network traces on failure but disables auxiliary trace screenshots, DOM snapshots and embedded sources. Explicitly set VPT_ANIMATION_TRACE=full to reproduce inherited tracing. The original lossless review screenshots, viewport, tick schedule, backend/model provenance and timeout remain unchanged. Other suites retain their previous tracing settings.

Each invocation emits an animation-timing.json report and per-test timing summaries in the log, including failed/timed-out attempts when Playwright invokes its reporter callbacks. Compare the same commit, model, backend, runner class, capture schedule, resolution and trace profile; repeat in both orders. API durations can overlap and evaluate includes replay plus unrelated browser work, so neither the sum nor screenshot API time is an isolated GPU/PNG measurement. Inspect and compare original PNGs using the existing evidence tools. No speedup is established until both experiments complete successfully with matched evidence. Manual Actions capture routing is owned by VPT-01A; this change adds no dispatch or mandatory CI requirement.

## Retrieved locomotion witness and native-pixel review

[Run 52779846436](https://github.com/wvsever/IceCrisis/actions/runs/52779846436), [job 163366007294](https://github.com/wvsever/IceCrisis/actions/runs/52779846436/job/163366007294), [artifact 18253212479](https://github.com/wvsever/IceCrisis/actions/runs/52779846436/artifacts/18253212479) were inspected directly. Exact capture checkout `3c4119ad60349cf21daabb44368ef04e66477217`; software WebGL 2, legacy-approved GLB SHA-256 `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a`, daylight, low, steady, 1920 × 1080. The bounded job took 182 seconds including setup and transfer; Playwright reported 2.5 minutes. All seven original PNGs decoded and matched recorded SHA-256; the movement metrics sidecar also matched its index digest. Observed idle-to-walk weights at ticks 61–64: walk 0.139, 0.278, 0.417, 0.556. All landmark names were present. This is a bounded legacy-model witness, not full locomotion, adult DEV/TST or WebGPU qualification, and not a matched trace-profile performance experiment.

Full-frame review shows the bear occupies a small area viewed from above and behind; forepaw contact, face and side-on weight transfer are not adequately visible. Native-pixel crops of the actual originals make the rear silhouette and early gait blend easier to inspect without resizing or synthesizing pixels. The common crop for ticks 59–64 is [1033,554,1216,840] (exclusive right/bottom), with no viewport clipping. This is not a new camera capture; it does not resolve occlusion.

After approved artifact retrieval and provenance verification, use:

```sh
python ci/review_animation.py /path/to/animation /path/to/new-review
```

Requires Python 3.10+ and Pillow, already used in visual evidence review. Checks original byte count, SHA-256, decode and dimensions, then projects actual posed world-space joint origins through each recorded resolved camera. Uses a fixed padded crop rectangle per named group and writes separate native-resolution PNG derivatives, their hashes, original hashes, crop coordinates, clipping indicator and HTML with relative original links. Never overwrite or substitute original captures; keep the extracted source tree alongside the review. No claim of authenticated artifact origin, full model silhouette bounds, sole contact or independent acceptance. Continue with separately labelled side-on diagnostics and full scenario captures; no mandatory workflow changes.

## Side-on locomotion qualification

The gameplay-view evidence from artifact 18253212479 cannot establish paw contact or weight transfer. Two separate bounded profiles, `locomotion-side-left` and `locomotion-side-right`, use the existing fixed 40-degree diagnostic camera on the actual presented rig, with unchanged daylight/low coat rendering, gameplay surroundings, HUD-free originals and pose metrics (no skeleton overlay). The input tape and seven ticks match the existing gameplay witness exactly. The plan/index record the requested view; the capture engine and workflow verify the observed camera, skin-bound pose and motion screening. This is diagnostic framing, not a different animation or replacement for the complete catalogue. It exercises only the idle-to-walk transition, not full gait cycles.

Manual optional workflow: `profile=comprehensive`, `catalogue_slice=animation:locomotion-side-left` (or right), explicit backend and exact model/game selection as before. Prefer WebGPU; WebGL 2 remains a compatibility comparison. A pinned checkout without these profiles is rejected. The bounded orchestration workflow qualification additionally runs the left view on WebGPU when requested, otherwise the explicitly selected backend. Ordinary PRs and full catalogue case counts remain unchanged. Separate views are not directly pixel-comparable; matched revision comparison requires identical view and settings. Contact screening uses render proxies, not observed sole pressure, and does not establish artistic acceptance. Full locomotion/catch/recovery and adult DEV/TST remain separate qualifications.

## Verified WebGPU left-side witness and FR2-07 handoff

[Run 52827389930](https://github.com/wvsever/IceCrisis/actions/runs/52827389930), [job 163532241998](https://github.com/wvsever/IceCrisis/actions/runs/52827389930/job/163532241998), [artifact 18274527887](https://github.com/wvsever/IceCrisis/actions/runs/52827389930/artifacts/18274527887) passed. Retrieved ZIP 11,139,044 bytes; independently decoded all seven 1920 × 1080 PNGs and verified SHA-256 and byte counts, metrics sidecar digest and index/receipt motion agreement. Exact game checkout `1b4d61426e7477a3d89a980953888af824c1cbec`, legacy-approved GLB `d86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a`, observed software WebGPU, daylight/low, left view, metrics. The profile covers only idle-to-walk ticks 0 and 59–64. Both sides are not qualified; the far paws are partially occluded.

Observed five sliding candidates among 16 comparable contact-proxy pairs; four near-side hind-toe intervals and one far-side fore-digit interval. No joint, segment or blend flags. Independent recalculation from the recorded floe-local joint origins agrees with the five reported displacements. At ticks 59–60 the idle displacement is below 0.00004 mm; do not confuse ice drift with the observed transition.

| Joint | From–to tick | Horizontal proxy displacement |
|---|---|---:|
| toes.L | 60–61 | 23.575 mm |
| toes.L | 61–62 | 27.239 mm |
| toes.L | 62–63 | 25.703 mm |
| toes.L | 63–64 | 23.578 mm |
| fingers.R | 61–62 | 13.399 mm |

Source case IDs are `animation-locomotion-00060` etc. Original SHA-256s at ticks 60–64 respectively:
- 60: `8f6e74562024cc79e0bcc6b5a3aa31afd96c9c407b54d88d195ceba3d5fee5c2`
- 61: `bbf52a24c5c7836d7ec5c91e39085cc844bbb569f9d7867efd5bb15d64535005`
- 62: `8bda88309d9440f81855abf6cffbf1976e671e9b4260239c0a5cd089e9b86f16`
- 63: `a8f8cba69676a6bd6ee0bdedb8202ab1b45aae07b5e0a8c15e94f041e162f56e`
- 64: `aa8c347580a5eeb3375a863bb07a7b5a23764c4acdc704f8576bda7b6f5c4ef2`

The shaded side-on frames show a progressive gait transition but not an unambiguous planted sole. Contact is a cosmetic render proxy based on joint/rest offsets and snow sinking: the left hind clearance is about -22 to -24 mm during these intervals. Prioritize a matched bilateral capture and full gait cycles with stable-phase contact and actual sole geometry assessment. Do not prescribe an animation correction based solely on these heuristic flags. FR2-07 owns animation changes; FR2-11 owns independent acceptance. At inspected main `c8bdf2e26c285190f280a2d653c3a8221e1142d3` DEV and TST registry pointers are null (#727 remains open). This is a legacy comparison witness, **not Frost**.

Performance receipt: Playwright 471.900 s; actual capture-engine replay-and-capture intervals total 439.004 s, game startup 27.342 s, seven screenshot API acquisitions total 3.615 s. The whole job took 515 s. Replay is the dominant measured wall-clock phase; increasing PNG encoding speed cannot materially address this run. The separate Playwright API reporter categorized all 108 steps as other-api, so use the engine's phase receipt instead; no trace-profile speedup established. Keep actual frame completion and deterministic replay checks intact.

After downloading and verifying the original artifact, produce a per-candidate handoff:
```sh
python ci/review_animation_motion.py /path/to/animation /path/to/new-motion-review.json
```
The offline utility checks original PNG bytes/dimensions/decode, expected adjacent interval inventory, original pair hashes, named proxy/joint identity, fixed screening thresholds, floe-local displacement and aggregate candidate counts. It records source image hashes and endpoint clearance/shade for each candidate. It consumes observed telemetry, not independent simulation or authenticated artifact provenance; verify the latter through VPT-01F/G. No new runtime or model change.

## Adult Frost DEV comparison readiness

At pinned main `7dc3a7c4c0602bb9ba245c57b86d40ed7820b545`, DEV points to `51af657afaad8ab5760dc554696909d59b331854398c84f97a3f0104eb1f588d`, registered Frost GLB `c74c44f436088cd3c6719153b7c65e1b439c453170a4c6a274091a4359ec6711` and matching levels `30b4d3642f036560bb3c0045f68a06e34d2ebe9c6c5b13f4fe4a32f522d990` per REF-05 stage inspection. TST is null. These are registration metadata, not proof of served adult model bytes. REF `visual.capture` remains disabled until owner activation/live qualification, and its v1 registry fixes `adult-dev-initial` (engine/anatomy only); animation slices are not authorized remote operations yet. Do not send a request or expand the allowlist from VPT.

The offline matched comparator now distinguishes exact camera geometry/lighting from subject observations embedded in diagnostic camera receipts. Model-dependent joint poses, contact samples, clip observations, meshes and coat inputs may change while exact actual transform, target, lens, clipping, view, lighting and other unrecognized fields must match. A changed target/camera fails closed rather than pretending a different framing is matched. The comparison validates declared profile, exact bounded tick inventory, diagnostic view, motion-analysis receipt agreement and metrics sidecar hash/identity. It labels cross-game and cross-stage pairs contextual; use same game commit, stage, backend and configuration for controlled adult comparisons. Provenance verifier must match the pinned evidence schema; old archives may require their original verifier version, not a schema downgrade. No relaxation of provenance, PNG verification or independent acceptance. Once activated/authorized, obtain a separately qualified bounded animation slice via REF coordination or existing supported manual VPT workflow; first capture the registered adult model, then compare with a separately registered adult baseline/correction under matched settings. Legacy evidence is contextual only.
