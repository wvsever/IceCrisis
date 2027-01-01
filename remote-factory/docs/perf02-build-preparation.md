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
