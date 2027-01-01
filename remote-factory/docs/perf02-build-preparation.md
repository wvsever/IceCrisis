# PERF-02 — build preparation (2027-01-01)

Baseline inspected at c60b335dc0541822030876cdf76b85cbbddd7afa. Times are differences between timestamped Actions log step boundaries, rounded; not queued time or hardware rendering speed.

| Run / job | Preparation observation |
| --- | --- |
| [52960226870 / 163971006719](https://github.com/wvsever/IceCrisis/actions/runs/52960226870/job/163971006719) | Warm npm, install plus build 4.6 s; Vite 286 ms |
| [53098563864 / 164426067875](https://github.com/wvsever/IceCrisis/actions/runs/53098563864/job/164426067875) | Warm npm, install plus build 4.6 s; Vite 277 ms |
| [53098563864 / 164426205244](https://github.com/wvsever/IceCrisis/actions/runs/53098563864/job/164426205244) | npm 3.6 s, transfer 2.5 s, Chromium restore 5.6 s, browser/deps 26.7 s (warm Chromium cache) |
| [53070799503](https://github.com/wvsever/IceCrisis/actions/runs/53070799503) | Arctic Leap light 22.1 s combined install/build/browser step |
| [53070801528](https://github.com/wvsever/IceCrisis/actions/runs/53070801528) | Ice Race slalom 41.8 s combined step |
| [53070803450](https://github.com/wvsever/IceCrisis/actions/runs/53070803450) | Arctic Rescue 23.3 s combined step |
| [53070805823](https://github.com/wvsever/IceCrisis/actions/runs/53070805823) | Last Ice 21.4 s combined step |
| [53066890967](https://github.com/wvsever/IceCrisis/actions/runs/53066890967) | Blender archive hit; Python extraction 13.7 s; landscape generation failed after 162 s (not a successful baseline) |

## First increment

The fixed-view games route had no reusable dist or Chromium cache. The existing Frost VPT route already transfers one inventoried exact-head build to capture jobs and has Chromium caching. Do not replace its more demanding staged-model checks. The Arctic Engine is source modules by architecture decision 0002, not a separately compiled package. Observed Vite durations are below one second, so no additional engine package or incremental compiler configuration is justified yet.

In the fixed-view route, use game and reader lockfiles for npm's download cache; keep npm ci on every job. Cache Chromium binaries for the pinned Ice Race reader lockfile (all five games use Playwright 1.63.0 at the inspected head); retain the OS dependency check and installer. Do not cache node_modules or OS packages. The historical checkout and main ancestry test stay in place.

Only a main workflow dispatch may restore or save the exact game dist cache. The digest includes the full checkout commit (covers engine, game, tracked model/texture bytes and catalogue/configuration), folder, actual Node/npm versions, runner image identifiers, game lockfile hash, default build mode, trial flag and versioned cache recipe; OS and architecture are in the outer key. Increment the recipe version when changing build-affecting inputs. No restore prefixes. The part is not in the key: parts of one game use the same build inputs. Builds that use other stages, diagnostic flags or external asset inputs must not use this namespace.

A cold build runs the existing npm build (including typecheck and asset checks), inventories the entire dist, and copies a candidate of at most 100 MiB. Only a successful subsequent capture allows saving. A hit checks identity, size, regular-file-only inventory and hashes before restoring; corrupt entries fail closed and need eviction or recipe bump. Cache manifest and bytes are in the same trusted-main cache: integrity check, not independent attestation. The repository's trusted-writer policy remains applicable. PRs run uncached builds, and no existing mandatory check or screenshot evidence is replaced. Capture scripts that use a dev server still do so: cached dist is not evidence that the actual screenshot used dist. No changes to REF scheduling, capture semantics or artifact transport.

## Qualification

Compare two sequential requests for the same game SHA and different fixed-view parts on the same runner image, then a different SHA. Record from Actions logs: checkout, npm restore/install, build restore/build/verification, Chromium restore/setup, total preparation, actual capture, and cache save overhead. Separate cache miss, npm-only warm, browser warm and exact build hit. The workflow summary emits timings and exact hit flags; Actions logs provide cache restore durations. Compare full preparation (including checkout) against the 30 s target; do not omit download or verification costs. Keep this cache only if total benefit is demonstrated; builds are cheap and a large restore can cost more than recompilation. Exercise changed revision and corrupted/missing/extra-file inventory; no fallback to another key. PR smoke exercises the fresh path, not cross-run warm reuse.

Next work: measure full landscape successful generation and qualify a separate checksum-bound scene/package cache before reuse; coordinate with landscape producers. Investigate sparse checkout only after enumerating shared asset paths and retaining ancestry validation. Coordinate Chromium OS dependency overhead with PERF-03, scheduling with PERF-01 and transfer overhead with PERF-05. No paid resources. Post-change hosted cold/warm measurements are pending; baseline observations are not claimed as improvements.

## Follow-up: proportionate PR smoke

[PR #1065 capture job](https://github.com/wvsever/IceCrisis/actions/runs/53099775603/job/164429943602) ran for 524 seconds from first to last log line, including 467 seconds drawing/checking all eight Last Bear Standing pictures (89% of job time), 27 seconds Chromium setup and about 7 seconds dependency installation/build. All checks passed. This is a software WebGPU observation, not physical-GPU performance.

Routine workflow-change PRs now run the existing Last Bear Standing `start` view at the catalogue resolution on forced WebGPU, validate the actual backend, picture checks, exact single case and PNG SHA-256, and publish a distinct `pr-smoke-*` artifact. The fresh PR build and other checks remain intact. This is not a full REF receipt or evidence of the other seven views. Main dispatch retains the original catalogue, baseline wrapper, count and artifact contract; daily regression and manual/full captures are unchanged. Compare the next hosted PR run with the recorded baseline; no measured improvement is claimed until then.

## Second increment — landscape package reuse

PR #1065 merged at 946c301ea68ddbf40b88cff5d2c0d635fd5d323b. [PR smoke run 53099775603](https://github.com/wvsever/IceCrisis/actions/runs/53099775603) passed: 323 ms Vite build, about 27 s cold Chromium setup, approximately 35 s from input resolution to capture start. This is not a warm reuse benchmark.

The landscape route previously generated a full scene and runtime package on every camera/lighting request, including repeated archive restore and canonical Python extraction. `build_landscape.py` already verifies canonical interpreter, resolves the committed registry including revocations and packages exact dependency revisions. Preserve that producer and the browser loader's per-file checks.

Cache only the isolated runtime package and original producer report, not the intermediate geometry store or screenshots. Exact identity includes full checked-out commit (including sources, layout, contracts, revocations and producer), scene, full profile, Blender version/archive SHA-256, Node version, runner image and recipe revision. OS/architecture are in the key. Camera and lighting are capture inputs, not producer inputs. Never share across commits or profiles, even if they look equivalent. Main dispatch only, no fallback prefix, 512 MiB maximum per package. A miss runs the existing canonical producer; a hit skips Blender acquisition/extraction and generation. Both paths check report commit/scene/profile/canonical interpreter/clean tree/toolchain and isolated package manifest/root revision. SHA-256 inventory covers every packaged file and the original report; restore rejects missing, additional, nonregular or changed files. The cache manifest is not a signature; it relies on the documented trusted-writer model. The same browser loader and original capture checker still verify package provenance and actual WebGPU. Save only after successful capture; cache write failure is advisory. No visual or stage semantics are changed.

Qualification: use the same main revision for two sequential landscape requests with different cameras or lighting, record original report stage times, restore and verification duration, total preparation and save overhead, compare scene revisions and package inventories. Confirm changed revision misses and that modified/missing/extra-file inventory is rejected. Capture each view independently, retaining the original PNG and evidence. No successful full-landscape cold/warm pair has yet been obtained for this change; no savings or sub-30-second result claimed.

## Third increment — sparse capture checkout

PR #1072 merged at d90cfa5cbc0e00d4980329e526e046fca83fc9c9. Hosted runs [53101193365](https://github.com/wvsever/IceCrisis/actions/runs/53101193365) and [53102168196](https://github.com/wvsever/IceCrisis/actions/runs/53102168196) passed, including verifier fixtures and full landscape capture. Their full producer reports logged 162.56 s and 117.25 s respectively, both with 124.7 MB packages and about 3564 MiB peak child RSS. They are fresh-package PR runs, not evidence of cross-run warm reuse.

At main da04cf59f59eba54b906a45a8c37b12b9a996bbd the complete Git tree inventory reported 104,729,529 bytes (99.88 MiB) across 362 tracked files under the separate root artwork directories `assets`, `candidates`, `references` and `validation`. These are not inputs to the 3D fixed-view route. The asset catalogue references runtime models, backdrops, textures and props under game trees and factory records, not those root artwork directories.

Use conservative cone-mode sparse checkout for the REF games and landscape workflows: include all games, both factories, Arctic Engine, tools, docs, remote-factory and .github; root files remain available. Retain all game and model paths, including historical staging records, rather than assuming a single game's directory is sufficient. Keep blob:none, fetch-depth 0 and main ancestry checks. This changes neither the requested commit nor package cache identity, and excludes no known 3D runtime input. A future cross-boundary dependency must update the checkout scope or fail rather than substitute content. The separate 2D artwork workflows are untouched.

Report materialized tracked-path counts, excluded paths and worktree apparent bytes before installation. Compare checkout step wall time and actual object/network transfer (if available) on matched cold and warm jobs; apparent file size is not network bytes or measured time savings. PR smoke remains one actual game frame and one full landscape capture, respectively. All other game-part coverage and historical requests still need smoke qualification before narrowing the checkout further. No claim of measured speedup yet.
