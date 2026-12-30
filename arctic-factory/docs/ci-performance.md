# GitHub Actions and resource management

AF-CI owns workflows and exact-head evidence; AF-PERF owns measurements and optimization. Use GitHub Free CPU runners only for mandatory CI, no paid GPU, remote GPU or AI API. Physical hardware is separate acceptance evidence, not a substitute for CI.

## Planned workflow tiers

| Tier | Trigger | Scope |
| --- | --- | --- |
| Contract | Relevant PR changes | Small schemas, unit/negative fixtures, paths, lifecycle and release guards |
| Producer | Relevant scoped PR or manual | Pinned inputs, bounded small asset profile, deterministic output checks |
| Visual | Manual or relevant targeted changes | Exact commit/revision, fixed capture catalogue, original PNG + receipt |
| Comprehensive | Explicit manual dispatch | Full-quality integrated scenes and comparison, bounded concurrency and retention |

Use immutable checkout and model/scene revision, pinned Blender/Node/Chromium, cache verified dependencies and intermediates, reuse exact validated builds, cancel obsolete optional runs, bound job timeout/concurrency, upload original artifacts with manifests and diagnostics even on failure. No comprehensive scene render as unrelated required PR check. Report runner queue and execution time, stage breakdown, peak process RSS (not renderer-only memory), asset size, capture count, artifact bytes and retention. Start with proposed 14-day screenshot retention; verify configuration and owner review before treating it as deployed policy. Retain durable evidence references and explicit expiry, use authorized lossless handoff when needed.

Software WebGPU must be verified by actual initialized backend and rendered frame; SwiftShader WebGL 2 is compatibility evidence only. Unsupported software features are disclosed, not counted as passed. Optimize only against comparable baseline outputs, fixed cameras and settings. Benchmark real devices with frame-time distributions, memory and quality profiles; do not set arbitrary hardware performance targets before measured baseline and review. Use adaptive quality and LOD without changing authoritative gameplay or silently reducing qualification resolution.
