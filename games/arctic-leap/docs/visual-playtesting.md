# VPT-01 — Screenshot-driven visual playtesting and improvement

Status: owner-directed development specification, 30 December 2026. Implementation and exact-head evidence remain open. This protocol complements [Factory visual QA](visual-qa.md), [PB-12 independent review](pb-12-photorealism-verification.md), [runtime qualification](runtime-qualification.md) and [graphics CI routing](graphics-ci-routing.md). It neither certifies existing artwork nor authorizes a model promotion or release.

## Objective and boundaries

Create a repeatable, evidence-led improvement loop: implement a scoped change, render the actual browser game in GitHub Actions, expose original screenshots to a vision-capable agent, independently assess them, allocate corrective work, and recapture comparable evidence. Begin with the adult female polar bear; extend the same protocol to water, ice, scenery, lighting and gameplay readability. No paid GPU runner, external image hosting, AI API key or autonomous AI service is required. GitHub Actions captures and validates evidence; existing agents inspect it when invoked through their normal workflow. Do not promise unattended AI feedback or infer visual acceptance from automated assertions.

Use the real Three.js game, not a mock renderer, image generator, Blender stand-in or edited composite. Offline Blender renders remain valuable for anatomy and topology but carry a distinct evidence type. Default playable WebGPU remains the development target; software WebGPU and WebGL 2 fallback evidence must be separately identified. No software rendering benchmark qualifies physical GPU performance.

## Capture implementation

Reuse the existing game Playwright replay harness, runtime diagnostics, exact-build inventory and GPU capabilities workflow; inspect current main and active PRs before adding interfaces. Prefer an opt-in, read-only capture job or a narrowly routed extension to existing browser jobs rather than a parallel game engine or duplicated heavy CI. Use pinned Chromium, dependencies and the existing verified software rendering setup. A manual dispatch must accept an explicit immutable commit and authorized model selection; PR capture must bind the actual PR head, not an unlabelled merge result. Document the effective checkout. No network-dependent runtime assets, production credentials or deployment. Test capture controls must not affect authoritative gameplay, expose privileged controls in release builds or introduce new runtime dependencies.

Use a fixed seed, simulation tick, input replay, viewport, DPR, graphics profile, camera transform and lighting; hold the simulation at checkpoints without changing game rules. Wait for actual asset readiness, shader compilation, frame submission/completion and stable capture conditions; fail or mark unsupported for missing geometry, placeholder assets, wrong backend, lost device, missing frame or browser errors. No arbitrary sleep as readiness proof. Capture original PNG at 1920 × 1080 (DPR 1) for the full review profile; smaller explicitly labelled smoke captures may be used for bounded CI. Preserve framing and camera projection across matched revisions; record any deliberate difference. Include ordinary gameplay camera frames with HUD and diagnostic character views without HUD, distinctly labelled. Use actual loaded GLB and its corresponding runtime groom/material/LOD. Do not silently substitute the owner-approved legacy model for a requested DEV/TST revision. Extend authorized staged-bear selection only through its existing contracts; until supported, explicitly mark that capture case unavailable.

## Minimum capture catalogue

| Case group | Required evidence |
| --- | --- |
| Anatomy | Neutral-light front, rear, left, right, three-quarter and elevated views; entire bear including paws; separately labelled fur-disabled geometry and optional wireframe diagnostics when supported |
| Facial detail | Matched head views and close-ups of muzzle, eyes, nose, ears and facial fur |
| Groom and materials | Neck, shoulder, flank and paw close-ups; dry, wet and snowy states; neutral and backlit views; record groom and material variant |
| Locomotion | Deterministic idle, walk, run, crouch, launch, airborne, catch, landing, swim and climb checkpoints; consecutive frames for contact/transition concerns |
| Lighting | Matched daylight, overcast, golden hour and aurora/polar-night frames; neutral studio-like diagnostic light separately labelled |
| Integrated game | Actual gameplay camera: starting floe, jump and catch, safe landing, missed landing and water recovery; ocean, snow, ice, scenery and cues visible |
| Backend | Actual software WebGPU and WebGL 2 fallback, independently reported; compare identical supported cases without claiming exact pixel equivalence |

Capture catalogue IDs are stable and versioned; required case, backend and profile combinations must be explicit, not inferred from filenames. Implement a small initial vertical slice (neutral full-body, face and daylight gameplay) before expanding the matrix. Missing required cases are incomplete, not passes. Stills are not proof of continuous animation; bounded frame sequences or video may supplement them.

## Evidence contract and access

Each run produces an immutable manifest plus original PNGs, a human-readable contact sheet or index with links to originals, and diagnostic/replay records. Use a versioned schema and stable case identifiers. Record:

- Repository, exact checkout commit and intended PR head/selection, workflow run URL, run ID and attempt, capture protocol version, timestamp and build inventory digest.
- Asset ID, stage (legacy approved/DEV/TST as applicable), selection commit, revision and SHA-256 of verified actual loaded model bytes, relevant groom/material/LOD, dependency and game build identities. Distinguish intended from observed identity.
- Requested and actual backend, browser/renderer versions, software adapter/device evidence and any fallback or initialization failure; OS and rendering environment.
- Case ID, seed, simulation tick, state/pose/clip and time, replay/input identity, camera transform/projection, lighting, quality, viewport/DPR, dimensions and HUD/diagnostic mode.
- Original relative PNG path, size and SHA-256, result status (captured/failed/unsupported), diagnostic references and explicit limitations. Report missing and unexpected cases; verify files and digests before comparison.

Use existing GitHub Actions artifact storage as primary transport and link the exact run/artifact ID and expiration in PR or issue review records. An artifact link or ZIP inventory alone is not image inspection. Verify that the reviewing agent can actually retrieve, decode and view original images. If its connector cannot download or expose images, use an authorized lossless binary evidence handoff (root AGENTS.md) or an explicitly approved bounded Git-backed evidence branch with immutable commit-specific PNG paths and manifest; do not write binaries to main, candidate or production paths as a workaround. Keep the primary review link stable by immutable run/commit ID, not a moving latest URL. Record durable review findings in the existing issue/PR or development evidence records; retain selected comparison originals before expiration using the approved evidence path. Set explicit retention, file count and byte limits before enabling recurring capture; never assume indefinite artifact availability. No external publication of private assets or copyrighted reference photographs. Do not transcode originals or treat thumbnails as sufficient.

## Agent loop and independence

1. VPT-01 owns capture infrastructure, case registry, manifest validation, evidence availability and reproducibility. It reports exact implementation gaps and coordinates with existing VP/GPU/WG workflows, not their assets.
2. PB-01 maintains anatomical/reference criteria and links to lawful photographic references; compare natural proportions and features rather than matching individual likeness or arbitrary pixel similarity.
3. PB-02–11 and other scoped implementation agents inspect original current and matched baseline images before proposing visual changes. If evidence cannot be viewed, report the blocker; request capture or handoff. Do not claim a visual improvement based on code or manifest alone. Classify each observed defect with case ID, image link/hash, region, severity, expected appearance, suspected owner and proposed correction. Keep implementation ownership and DEV/TST integration contracts unchanged.
4. After a scoped correction, generate matched before/after screenshots on the exact relevant commits and model revisions. Preserve the baseline; do not cherry-pick only flattering angles or change camera/light to hide defects. Explain intentional differences. Record observable improvement, regressions, remaining uncertainties and functional test results.
5. PB-12 independently reviews the actual original images and photographic references for the bear; existing VP-10A/GPU-10/WG-10 reviewers retain integrated runtime/backend responsibilities. Independent reviewers must not approve their own implementation. Distinguish capture completeness, visual finding disposition, functional/backend qualification and production authority. Route unresolved defects to existing owners and recapture after correction; do not declare a workstream accepted because a PR merged or a job succeeded.

## CI cost and acceptance

Keep mandatory PR checks selective under existing routing. Run lightweight capture/contract fixtures on relevant capture-code changes; request bounded targeted review captures for relevant geometry, groom, material, animation, lighting, renderer or camera changes. Run the full matrix on explicit dispatch or coordinated milestones rather than every PR. Preserve existing required-workflow and exact-head policies; a skipped job means no new evidence. Cache immutable dependencies, reuse a verified build, shard only where measurement supports it, limit concurrency and cancel obsolete optional runs without relabelling them as passes. Report durations, artifact sizes, failures and queue cost; no assumption of unlimited free minutes or storage.

VPT-01 is implemented only when a repeatable CI run actually captures the requested model on the reported backend, validates the manifest against the files, exposes original images to a reviewing agent, and demonstrates a documented independent before/after defect review with missing/wrong-backend/wrong-model negative tests. The initial workflow must demonstrate the handoff, not just generate screenshots. Full catalogue, physical-device comparisons and artistic acceptance remain separately tracked. No change to release or production authority.

## Remote Execution Factory integration (planned)

The [REF specification](../../../remote-factory/README.md) adds an agent-initiated Git-backed request route to the existing VPT workflow, without direct connector workflow_dispatch access, issue-comment commands or manual owner intervention after qualification. REF-05 and VPT-01 coordinate the typed visual.capture and visual.compare adapters; reuse existing staged selector, capture catalogue, actual-backend checks and original evidence manifest.

The first live witness uses registered Frost DEV, immutable game and model selection commits and the bounded adult-dev-initial catalogue on both backends. Resolve aliases once and retain exact hashes; no implicit legacy substitution. Report request/run/attempt correlation and original artifacts under the [REF evidence contract](../../../remote-factory/docs/evidence-contract.md). A successful dispatch alone is not capture success. Do not enable routine REF execution before [security and live acceptance](../../../remote-factory/docs/acceptance-criteria.md); current workflow entry points remain available.
