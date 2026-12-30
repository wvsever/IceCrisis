# VPT-01A — Optional visual playtesting orchestration

Scope: GitHub Actions only. See [visual playtesting](visual-playtesting.md), [graphics CI routing](graphics-ci-routing.md), and [bear lifecycle](polar-bear-lifecycle.md). This workflow is not a required check or an acceptance authority.

## Trigger and immutable selection

`.github/workflows/arctic-leap-visual-playtesting.yml` runs targeted capture for relevant game rendering, model, stage resolver, capture adapter and dependency changes, once the adapter exists. A workflow-definition change without the adapter performs build-only preflight, selected by comparing exact base/head workflow blob identities. A PR checks out its exact head; documentation and unrelated Factory operational changes do not trigger this workflow. Optional superseded PR runs cancel. Native GitHub path filtering has its normal diff limits; dispatch explicitly for ambiguous changes. Comprehensive capture requires manual dispatch and currently fails explicitly until the full catalogue adapter is integrated. The existing game, software graphics and Factory workflows remain unchanged.

On the Actions tab select **Arctic Leap visual playtesting (optional)**, Run workflow, and provide:
- `commit`: full 40-character game commit SHA from this repository.
- `model_stage`: legacy initially; DEV/TST explicitly fail until static selection and isolated packaging are qualified. No fallback to legacy.
- `model_revision`: SHA-256 of the registered legacy GLB (see [owner-approved models](owner-approved-models.md)); PR runs derive it from their exact checkout and verify against that checkout's register. It is not the Factory descriptor revision.
- `profile`: targeted, comprehensive, or preflight. Preflight prepares a build and verifies its immutable artifact transfer on a separate browser-free runner; it is not screenshot evidence.
- `backend`: both (default), webgpu or webgl2.
- `build_run`: optional explicit successful Game QA run ID. Blank discovers a successful exact-head run, otherwise builds once locally. `off` explicitly forces a fresh build. Explicit mismatched, expired or failed sources fail rather than silently rebuilding.

## Shared build and software backend lanes

Reuse the existing successful Game QA final artifact only if its run is completed successfully, has the exact head, the expected workflow path, a successful final `game` job, and an unexpired uniquely named artifact. Retrieve by immutable artifact ID; the existing artifact also contains video and test data, so download overhead is not eliminated. Recheck the GLB hash against the selected register, freeze a sorted file hash inventory, and give both capture lanes the same new artifact ID. A fresh local typechecked build is identified as such, not relabelled as verified Game QA. Every consumer lane rechecks the complete inventory, model hash and originating workflow run identity. Preflight uses the same consumer guard without installing npm dependencies or Chromium: it rejects a wrong commit/model, extra/missing/modified files and altered inventory on a local copy of the real downloaded artifact, then verifies the restored bytes. Published bytes are not modified. The build bundle is capped at 500 MiB and retained for one day.

Use hosted Ubuntu, Node 22, locked npm dependencies and the same Chromium cache key and dependency installation path as Game QA and software graphics capability QA. At most two capture jobs run per workflow. Time limits are 5 minutes for selection, 15 for build, 25 for each capture lane, with a 15-minute capture step. These are operational bounds, not measured performance targets. Manual runs are independent; obsolete PR runs are cancelled.

## Handoff for VPT-01B–G

Targeted entry point from VPT-01B (#648): `npx --no-install playwright test --config playwright.visual-capture.config.mjs --forbid-only`, invoked from the game directory. It starts a local preview of the already verified `dist/`, not a rebuild or mock scene. The capture checkout includes the pinned owner register. The targeted witness is full resolution (`VPT_SMOKE` unset); it exercises two sessions with spawn and nonzero-tick checkpoints, not the full visual catalogue. The workflow preserves `test-results/visual-capture` under VPT_OUTPUT even on Playwright failure. Comprehensive remains unavailable until its separate integration. The orchestration supplies:

| Environment | Meaning |
| --- | --- |
| HEAD_SHA | Exact checked-out game commit |
| VPT_MODEL_STAGE | Requested stage (legacy only initially) |
| VPT_MODEL_REVISION | Expected SHA-256 of legacy GLB |
| VPT_PROFILE | targeted (comprehensive reserved) |
| GPU_CI_BACKEND | webgpu or webgl2, one lane per backend |
| VPT_BUILD_ORIGIN | JSON path containing head, stage, revision, source run/artifact ID and inventory digest |
| VPT_BUILD_INVENTORY | Complete sorted SHA-256 inventory path |
| VPT_OUTPUT | Absolute isolated evidence output directory |

Reuse the existing Playwright software backend configuration and launch flags in `playwright.gpu-ci.config.mjs`, including SwiftShader, the WebGPU unsafe flag and Vulkan compositor alignment for WebGPU, and disabled WebGPU for WebGL2. The workflow supplies Xvfb for WebGPU but does not itself assert the browser-selected adapter. The capture adapter must observe and verify actual backend and loaded model bytes, never accept fallback as the requested backend, use the case registry and validated evidence contract from the other VPT workstreams, and fail nonzero on missing required evidence. The targeted witness produces original PNGs, `capture-run.json` engine receipts and `repeatability.json`. The workflow checks that these files exist and Playwright passes; this is an orchestration sanity check, not schema validation, full catalogue coverage or artistic review. F/G own the eventual catalogue manifest and index. Keep infrastructure files ci-build-origin.json and ci-capture.log separate from manifest-owned files.

The workflow publishes bounded originals and failure diagnostics (200 files / 100 MiB per backend, seven-day retention), records capture elapsed time and uncompressed bytes, and attempts to report actual stored artifact bytes and expiration via the Actions API. Oversize or unsafe payloads fail rather than being silently truncated. A separate bounded reporting job records completed-job execution time, queue time when available, attempts, conclusions, and actual unexpired VPT artifact sizes/IDs/expiration from the Actions API. It excludes its own execution and labels missing or incomplete observations; elapsed execution is not billing or physical GPU performance. Partial, missing, cancelled or unsupported captures are not evidence of success.

## Qualification remaining

PR #647 established orchestration; its exact-head run [52707520065](https://github.com/wvsever/IceCrisis/actions/runs/52707520065) passed selection and skipped build/capture because the adapter was absent. The subsequent workflow connects the VPT-01B Playwright witness (#648, not yet merged at implementation time). An absent adapter skips optional PR build/capture with an explicit notice, except a workflow-definition change which runs build preflight; a targeted manual request fails until the adapter exists. Comprehensive requests fail until the full catalogue is implemented. Neither condition qualifies VPT-01. Independently exercise exact-head preflight with fresh and reused builds, wrong commit/hash/run and expired source, then both backend lanes with the actual adapter, missing cases, wrong actual model/backend, cancellation and artifact download. Verify actual PNGs in a reviewing agent. DEV/TST awaits ENV-03 qualification and exact stage revision selection; do not broaden production permissions. Full visual review and acceptance remain outside this ownership.

## Observed infrastructure evidence

Merged #649 passed [run 52714981846](https://github.com/wvsever/IceCrisis/actions/runs/52714981846) at head `be8b8862c7aa1e5a7965530f3f8108f034db504c`: selection and fresh typechecked build succeeded, and artifact 18225512204 stored 12,806,169 bytes at observation. The capture job was skipped; this is not browser or visual evidence. The subsequent preflight increment adds consumer-side verification of the actual transferred artifact and negative checks. Exact-head reuse of a successful historical Game QA build remains to be demonstrated. ENV-03 (#622) has merged, but at main `565b2ba82eb0a3a6a1d4bb3e7b6abbd9c6d15d4e` both DEV and TST stage pointers are empty; staged capture also needs the browser engine's explicit stage receipt support. Keep requests fail-closed rather than substituting legacy.
