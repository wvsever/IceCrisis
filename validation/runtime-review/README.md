# Runtime integration and acceptance — simulation only

Refs #16; baseline main 087212919480c50025f409e3fe9f1801daf06dcc (PR #27 merge).
The complete tree and root README establish that this is a standalone artwork repository. Game 2.2 screenshots are visual references, not executable assets. The project owner confirms that the authoritative game engine resides in a separate private Bitbucket repository. This separation is intentional, not an artwork repository defect. The GitHub artwork repository must remain independent of private game code and credentials. No access to that engine was provided to this review. No production bindings or assets are changed.

## Reproduce

Install requirements and Playwright 1.51.0; install Chromium and WebKit using python -m playwright install --with-deps chromium webkit.
Check out an exact artwork SHA in a separate directory; run the harness from this tooling revision:

    python tools/runtime_review.py --root /path/to/artwork-checkout --expected-head FULL_SHA --out /tmp/ice-runtime
    python tools/runtime_browser_test.py --out /tmp/ice-runtime
    python -m http.server 8000 --directory /tmp/ice-runtime/site

Open localhost:8000. Workflow "Artwork runtime simulation" runs on PRs; workflow_dispatch can select a full artwork SHA once the workflow is on main. To review a character PR before that, run these commands against its exact checkout. No candidate code is executed when using a separate artwork checkout. Outputs are CI evidence, not release binaries. Keep output outside the checkout.

The browser compares final-path and candidate variants without silently promoting either. All eight roles and 16 canonical frame names are represented; absent frames are shown as missing. Select individual/all roles, full sequence, walking, swimming, transitions, cell height, frame interval and background. Screenshot backgrounds are stretched illustrative composites, not clean scene backgrounds. Reference sheets are shown whole to avoid inventing reference frame coordinates. Orange rectangle is the complete cell, red is alpha bounds and center/cell-bottom lines, green is a reference alpha-bottom. The pink boundary probe and developer idle placement are illustrative at an arbitrary cell-midpoint height, not a physical collision check. Ice A/B, berg and breakup sequences are shown side by side, with raw bbox drift and opacity metrics in report.json. The two preview cell sizes 96/48 px and 200 ms default are representative only. The browser does not model water physics, actual collisions or engine transitions. UI may show wide and tall breakup sequences on separate selections. GIFs reuse Artwork Factory functions. The existing validator checks exact cropped duplicates within sheets; cross-sheet same-role duplicate hashes are reported as review flags; semantic ordering and similar poses need artistic review. Browser tests exercise manifest names and frame progression, not engine timing or actual hardware.

## Evidence and gate

Every canonical sheet has availability and per-variant binary/structural/artistic/runtime/promotion stages. Both versions are inventoried independently. The report verifies the local file's Git blob against the pinned tree and computes SHA-256; it reuses validate.check, artwork_factory.load_cells and artwork_qa diagnostics. Known acceptance is bound to the exact hashes from wide ice, breakup/badges and PR #27 receipts. Issue #16 rejects the exact former project-manager blobs; other artistic dispositions remain UNVERIFIED until exact-byte evidence is registered. Final-path status is not release authorization. No automatic release or issue closure. Missing sheets are reported without failing tooling-only CI; present structurally invalid sheets fail CI. Artifacts have a separate SHA-256 manifest. Browser tests capture Chromium desktop and WebKit mobile emulation, not real devices. CI pins Ubuntu 24.04 for the selected Playwright version; Ubuntu 26.04 on ubuntu-latest was incompatible.

Baseline: 20/22 present, 152/168 represented, 12 final-path, 8 candidate-only; consultant-b and colleague-b missing. Current character revisions at discovery: PR #17 a507b1aea92906aaa1a766c37b9aff2bb799e76c (lead/PM), #19 447c5e89630f7690d3c80b70d8f966e7526e0016, #22 8bc21669fbe19b5b653059521c09b5be37a9c375, #23 38b4fd02f1bbafc900a4f330f2109091a9a91566, #26 7a943867dbb3232c2a4a682f0e69dc6b18930edd. These are discovery snapshots, not verified integration results. PR #27 mobile candidates accepted artistically; minor horizontal texture stretching noted. Existing wide acceptance report describes possible shape-B ellipse/bay mismatch in game 2.2; no authoritative ellipse dimensions or polygon exist here.

## Outstanding owner / objective acceptance criteria

| Owner | Blocker | Evidence needed |
|---|---|---|
| Game runtime owner | Missing engine and loader | Pinned game repository/commit, reproducible launch and export of asset bindings/destination rectangles, per-frame timings and anchor transforms |
| Role identity + runtime owners | Operations/lead, PM, auditor, colleague, cub | Actual runtime role IDs mapped to exact approved sheet hashes; labelled screenshot correspondence; no duplicate identity |
| Character artwork workstreams (#17/#19/#22/#23/#26) | Incomplete or unaccepted poses | Both sheets structural pass, 16 semantic frames, independent signed exact-hash artistic disposition, gait/water actions at verified scale |
| Environment + runtime owners | Physical walkable surface and collision unknown | Export world and screen collision polygons for every shape/state, compare annotated top-surface mask (not full alpha), boundary foot-placement captures, report overlap and false support; agree tolerances before asserting pass |
| Runtime owner | Anchors, timing, waterline, underwater | Per-state engine anchor/destination transform, timing trace, land-to-water and deterioration/breakup capture on desktop and mobile, verified no clipping or foot/anchor drift beyond agreed tolerances |
| Independent QA | Foreground opacity, continuity, cross-role scale | Review alpha metrics and light/dark composites; distinguish antialiasing from interior holes; verify exact byte receipt and actual runtime captures |
| Release owner | Promotion gate | All 22/168 present, binary integrity and structural checks passed, exact-hash independent art acceptance, pinned runtime verification and explicit authorization for each promoted asset |

## Cross-repository handoff

The artwork PR can pass its own structural, artistic and simulation gates without private engine access. Actual runtime acceptance is a separate downstream integration gate owned by the private Bitbucket project. The game owner should import explicitly approved artwork by pinned GitHub commit and SHA-256, run the real game regression there, and retain an evidence receipt with engine revision, artwork revision, exact sheet hashes, desktop/mobile results and known limitations. Share only explicitly authorized non-sensitive evidence; do not copy private source, credentials, internal URLs, or proprietary configuration into this public GitHub repository. The public workflow must not authenticate to Bitbucket. Any optional export of sanitized role bindings, anchor transforms, collision geometry or timing requires separate authorization. Until then the public harness remains simulation-only.

No collision polygon, role binding, waterline or scale is inferred from screenshots. Until runtime owner supplies the missing dependencies, runtime verification is BLOCKED and promotion NOT_AUTHORIZED for every sheet. Simulation evidence is useful for review only. The harness deliberately does not claim that its pink probe, alpha rectangle or green line equals a walkable surface. Actual polygon overlay and collision assertions are future work requiring the authoritative engine export; do not fabricate it.
