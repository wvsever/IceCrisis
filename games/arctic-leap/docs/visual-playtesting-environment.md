# VPT-01E — Environmental screenshot catalogue (protocol 1)

Scope: original game screenshots only, using the VPT-01B shared browser capture engine. No shader, asset, weather, lighting, character, gameplay or CI-routing changes. See [visual playtesting](visual-playtesting.md) and [shared capture interface](../game/e2e/visual-capture.md).

## Explicit bounded sessions

From `games/arctic-leap/game/`, use the existing exact-checkout verified static build, installed locked dependencies and software Chromium configuration:

```sh
HEAD_SHA="$(git rev-parse HEAD)" GPU_CI_BACKEND=webgl2 VPT_ENV_SLICE=landscape-daylight-low npx --no-install playwright test --config playwright.visual-capture-environment.config.mjs --forbid-only
```

The same command works with the explicit `webgpu` backend selection, subject to actual startup success. For DEV/TST supply the shared stage environment and verified isolated build. No fallback is allowed. Set VPT_SMOKE=1 only for explicitly smaller smoke evidence. Full captures are 1920 × 1080 DPR 1.

Each slice is independently bounded: one session, at most three originals, 600-second test timeout, one worker, no retries. VPT-01A owns routing the selected slices through the existing optional workflow, exact build inventory, artifact byte bounds and retention; the current targeted workflow still runs its engine witness, not this catalogue. Do not execute every slice as a required PR check. The expanded matrix is 22 slices × 2 explicit backends, at most 132 originals; dispatch selective slices, not an unmeasured full run. Existing slice IDs and capture settings remain unchanged.

| Slice | Seed | Camera | Checkpoints / purpose |
| --- | --- | --- | --- |
| landscape-{daylight,overcast,golden-hour,aurora}-{low,medium,high} | 20261227 | wide | spawn clean, spawn HUD, tick 2 clean; matched lighting, ice, water, distant scenery, atmosphere and readability |
| gameplay-daylight-medium | 20261227 | steady | same spawn and tick 2 with ordinary gameplay composition |
| gameplay-catch-daylight-medium | 20261227 | steady | deterministic witness airborne, catch and landing for fish and readability |
| gameplay-recovery-daylight-medium | 2 | steady | deterministic witness water entry, swimming and climbing for splash/wake review |
| drift-{daylight,aurora}-{low,medium} | 20261227 | wide | ticks 0, 60, 120; neighbouring floe pose recorded for each sample |
| fish-leap-daylight-medium | 20261227 | wide | rising, near-apex and falling checkpoints of the same first-gap fish, verified above water |
| splash-daylight-medium | 2 | steady | real splash event −2, 0, +2 ticks |
| wake-daylight-medium | 2 | steady | three moving-swim checkpoints spaced four ticks apart |

Both backends request the same slice IDs. Aurora is the available polar-night profile; independent night without aurora is unsupported. WebGPU aurora must succeed on the actual backend before it is considered captured (WG-04.5 remains separate). Medium/high reflect different quality choices; low intentionally uses sky-only reflections. A panorama or gameplay view is an inspection opportunity, not proof that every effect or feature is visible. Environmental free-camera and isolated weather/material/effect controls remain unsupported; do not fake a close-up or claim coverage from an intended target. Tick 2 remains a short motion sample. The new drift and event slices add bounded time-separated originals with simulation-derived witnesses, not continuous-motion proof. The actual renderer may not present every intended feature; verify visibility in the originals. Do not equate simulation position or a splash event with visible effects. Further environmental close-ups depend on qualified presentation controls.

## CI catalogue contract

The pinned [environment registry](../game/e2e/visual-capture-environment-registry.json) exposes all 22 slice IDs, exact seed, light, quality, camera, scenario and expected original case IDs as plain JSON. VPT-01A can read it before installing npm dependencies. Contract tests match every entry against the executable TypeScript catalogue and exercise the planned case set for each scenario/seed; the registry is not a capture receipt. Keep both definitions synchronized in a scoped VPT-01E change.

For a requested environment lane, select only a registered slice and backend, verify the expected original IDs from the pinned registry against the plan, index and engine receipt, then require exactly one original for each ID. Missing, unexpected or duplicate IDs fail. Do not treat agreement between a plan and index alone as completeness: both could omit the same case. The registry makes the seven newer motion/effect slices discoverable without a separate handwritten matrix in the workflow.

The first orchestration qualification in [run 52760622325](https://github.com/wvsever/IceCrisis/actions/runs/52760622325) failed on a material browser/Node course divergence (~0.02029 m in fish centre x). The final #692 qualification run [52779846436](https://github.com/wvsever/IceCrisis/actions/runs/52779846436) passed the representative daylight-low WebGL 2 environmental lane. No environment-side tolerance relaxation or capture fallback is authorized. The remaining 22-slice registry routing discrepancy is tracked in #687.

## Evidence and comparisons

Retain environment-plan.json even for failed runs. On success retain environment-index.json, index.md, originals/capture-run.json and all original PNGs. The shared engine verifies loaded model bytes, exact checkout, actual backend and frame readiness; the index labels all images UNREVIEWED. Failures are not captures. VPT-01F/G must link the exact artifact and verify retrieval and decode before review. No PNG attachment duplication or thumbnails in lieu of originals.

Compare matching slice ID, case ID, backend, quality, viewport/DPR, lighting, seed, tape/course digest, HUD and recorded camera between revisions. Record explicit changes to model and scene dependencies. Camera/tick/seed drift invalidates a matched comparison unless specifically documented as the subject of change. Different quality, lighting or backend is a controlled comparison axis, not exact pixel equivalence. If a changed simulation alters the witness tick or tape, report that comparison as unmatched. Do not edit the images. Report observed defects with case ID, original digest/link, region, severity, expected appearance and suspected owner (GPU-04 water, GPU-05 ice, GPU-06/PB-10 light, GPU-07 effects, GPU-08/VP-06 scenery, VP-07 fish, WG-05–07 backend). Mark absent/occluded targets and request a new qualified case. No independent review or release/physical GPU qualification is implied.

### Matched local review

After VPT-01G authenticates and retrieves the exact original artifact, run from game/:

```sh
node e2e/visual-capture-environment-compare.mjs /path/to/before/environment /path/to/after/environment
```

The comparator requires newly captured indexes containing the plan digest, reads the original PNGs without altering them, checks exact file inventory, hashes, dimensions, plan/index/engine consistency and re-runs VPT-01F provenance checks. It rejects different seeds, replay, state, camera, lighting, quality, backend, browser, adapter, device and bear revision. Matching evidence is not artistic acceptance. Full-size PNG decode and authenticated artifact origin remain VPT-01G responsibilities. Do not compare smoke captures to full-resolution captures; matching smoke pairs are explicitly labelled smoke.

Environmental asset changes are rejected by default. For an intentionally changed scenery/fish asset, supply the exact changed runtime asset paths, as a JSON array in the third argument, for example:

```sh
node e2e/visual-capture-environment-compare.mjs BEFORE AFTER '["models/iceberg.glb"]'
```

The declared paths must exactly match the changed loaded non-bear assets; bear bytes/revision and level inventory remain fixed unless a separately scoped bear review is performed. Shader/source changes can legitimately change the static build digest, which is reported, not required to match. The report lists each pair's original path, PNG SHA-256, checkout and asset differences; identical hashes are not a visual pass. Deliberately different quality/lighting/backend configurations require explicit controlled-axis review, not strict before/after revision comparison. Both paths enforce the independent pinned registry's complete case inventory; two equally incomplete receipts cannot pass. Older provenance schemas require their original verifier or recapture; do not silently upgrade them.

### Observed environmental checkpoints

New capture indexes retain both the planned `witness` and independently derived `observedWitness`. The latter uses the actual browser course retained in the shared replay receipt and the captured frame's simulation state: drift pose, uncaught above-water fish, splash event, moving swim, or the requested gameplay phase. The capture fails if the observed tick/phase or planned motion witness diverges under the existing replay tolerance. Landscape cases have no feature-specific observed witness. These fields do not certify GPU visibility or effect emission; inspect original PNGs. Historical indexes without the observed field are not upgraded retrospectively.

### Bounded CI daylight comparison

The optional workflow supports `profile=comprehensive`, `catalogue_slice=environment:daylight-comparison`, with explicit `backend=both` or one backend. Both selects exactly four lanes (low/high × WebGPU/WebGL 2) on one immutable build; one backend selects two. Following #785, automatic workflow-definition PR qualification retains only the two comprehensive engine witnesses; ordinary targeted game PRs remain unchanged. The explicit manual `orchestration-qualification` slice retains the low reference and adds one high-quality landscape lane per requested backend when the pinned registry exists (up to ten representative lanes with both optional animation/camera-batch capabilities). Use the four-lane daylight comparison dispatch for scoped environmental qualification. Automatic DEV registration retains its four-lane initial capture. Max-parallel two, per-lane time and artifact budgets unchanged. No production model fallback or new mandatory check.

The planner uses the pinned JSON registry rather than its older source-marker list when the registry is present. Publication checks exact registered case IDs and slice settings. The environment plan also retains the independently planned course-model response paths required by provenance schema 6. Historical artifacts must use the compatible pinned verifier; missing expectedPaths is not accepted as current evidence. Successful CI execution and actual high-quality visual review remain unverified at implementation time.

### Controlled quality, light or backend comparison

Capture both profiles at the **same immutable checkout**, exact model, build, seed, replay, viewport and camera. For example, collect daylight-low and daylight-high on WebGL 2 and run:

```sh
node e2e/visual-capture-environment-compare.mjs LOW HIGH --axis quality
```

Use `--axis light` for two lighting profiles at the same quality/backend, or `--axis backend` for the same slice on the two backends. Only one axis may differ. The report is explicitly `controlled-axis-review`, not revision acceptance or pixel equivalence. Actual renderer and device identities are retained; changing the backend necessarily permits renderer/adapter/device differences. If the camera/state or build differs, recapture rather than weaken the gate. This is especially important when evaluating ENV-R01–R06 against the low-profile baseline.

## Verification status

The three original full-resolution PNGs from the successful representative lane have been retrieved, hash-verified, decoded and visually inspected. See [initial environmental visual review](visual-playtesting-environment-review.md) for precise evidence references, six actionable observations and next bounded captures. This is one legacy-approved daylight-low software WebGL 2 slice; the broader matrix, unsupported cases and independent before/after review remain open.

Reconciled with main `7e960ebfe4c8b241e65a2105eb07133180676d49` on 31 December 2026. Preserve main's stronger TypeScript camera-batch witness, independent normalized provenance verification, and schema-7 cross-bound scene asset contract. The previous #777 run 52904904167 passed both high-quality daylight captures; its optional WebGPU camera-batch failed independent verification. Fresh exact-head CI and matched manual daylight captures are still required; no visual acceptance is claimed.

At main `7dc3a7c4c0602bb9ba245c57b86d40ed7820b545`, PR #777's final exact-head [run 52925393488](https://github.com/wvsever/IceCrisis/actions/runs/52925393488) passed both engine witnesses only, not the environmental matrix. The connector has no manual dispatch action. The Remote Execution Factory request route remains explicitly inactive and the initial `visual.capture` operation is scoped to Frost DEV gameplay/anatomy. Do not send live requests or use wake-up commits; await owner activation and separately qualified environment operation support, or use authorized manual dispatch. High-quality landscape evidence remains outstanding.
