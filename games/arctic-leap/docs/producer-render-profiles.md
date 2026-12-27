# Producer scene render profiles

Measured producer scene review run [52155035858](https://github.com/wvsever/IceCrisis/actions/runs/52155035858) spent 635 seconds in the review step, of which Blender's 44 image render timings account for 554.91 seconds (median 12.76 seconds). This is an observed run, not a controlled benchmark.

| Profile | Resolution | Cycles samples | Scope |
| --- | --- | --- | --- |
| synthetic | 320 × 240 | 4 | Existing synthetic scene regression |
| pr-regression | 640 × 360 | 12 | Producer pull request evidence |
| full-review | 960 × 540 | 12 | Manual producer dispatch and explicit scene reviews |

The PR profile renders 44.4% of the full-review pixel count. It retains all 44 unmapped producer images, animation poses and crossfades, collision overlay, effect control renders, material swatches, canonical byte validation, source sandbox, dependency closure and geometric diagnostics. The image resolution reduction can obscure fine detail; PR images are **not a substitute for full-resolution artistic review**. Full review remains the default CLI profile and the profile for manual producer dispatch. No profile grants artistic, runtime or promotion acceptance.

The profile is explicitly bound in the scene input digest, verified in worker evidence, checked against each PNG's IHDR dimensions and required by the producer aggregation gate. Tests reject profile, sample and image dimension mismatches and missing scheduled images. Compare exact-head workflow duration and summed per-image render seconds with previous runs; actual speedup depends on asset complexity and runner load. No measured improvement is claimed until CI completes.
