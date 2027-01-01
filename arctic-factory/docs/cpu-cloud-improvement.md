# Arctic Factory — CPU-first photographic production improvement programme

Owner direction, 1 January 2027: Arctic Factory must run locally inside Claude Code Cloud without a physical GPU. Prioritize photographic quality, rapid autonomous iteration and free/open-source reuse. This is a DEV improvement programme, not a release or a claim that the current implementation meets these requirements.

## Architecture and non-negotiable constraints

- Arctic Factory owns environmental assets: terrain, ice, snow, surfaces, structures, fixed ships and scenes. 3D Factory owns characters, animals, rigs, fur and driven vehicles; Arctic Engine owns interactive WebGPU rendering, moving water, weather and effects. Preserve [ownership](../../docs/architecture/factories.md), existing descriptors, catalogue, exact-revision build integration and game-owned gameplay/collision.
- All required offline producer, material, optimization, validation and photographic reference-render operations must run headlessly on CPU-only Linux in Claude Code Cloud. No mandatory physical GPU, CUDA, OptiX, ROCm, GPU-backed OpenGL/Vulkan/WebGPU, paid API, external GPU service or dedicated machine. Optional accelerators must not be required for equivalent production results.
- Blender Cycles CPU is the reference offline renderer. The Factory viewer and games remain native WebGPU-first; software/browser captures do not establish physical-device performance. Existing Remote Execution Factory is optional for browser captures or expensive DEV work, not a prerequisite for local CPU production.
- No new paid service or hardware purchase. Preserve the root development-first policy, source licences, revision lineage, large-file rules and release guards. DEV/TST/PRD are maturity stages, not render profiles. No PRD activation.
- Prefer existing producers and mature open-source implementations. No wholesale rewrite, competing factory, renderer, catalogue or orchestration framework.

## Improvement scope (orchestrator allocates work)

These are objectives, not fixed agent assignments. Extend the existing AF-ARCH, AF-DATA, AF-PROD, AF-MAT, AF-COMP, AF-LOD, AF-CI, AF-QA, AF-INT and AF-PERF workstreams. Inspect current main and active PRs before choosing scope.

| Area | Expected outcome |
| --- | --- |
| Baseline and dependency audit | Inventory real producer operations, hardware assumptions, setup, current quality, runtime and memory; identify redundant or inferior algorithms. |
| Claude Cloud execution | Reproducible pinned headless Linux setup and local CLI, explicit CPU backend, small smoke fixtures, resource limits, useful failure diagnostics and documented offline/network prerequisites. Verify on actual Claude Cloud where available; do not infer compatibility solely from another Linux runner. |
| Open-source reuse | Evaluate Blender Geometry Nodes, Infinigen CPU-compatible components, meshoptimizer, glTF Transform and CPU-compatible material tools against existing implementations. Check actual licences, dependencies, CPU behavior, export fidelity, install/runtime cost and quality before adoption. Use CC0 sources such as Poly Haven and ambientCG only with source receipts. Keep working implementations if alternatives do not improve them. |
| Photographic offline rendering | Provide explicit CPU Cycles preview, inspection and full-quality profiles; configurable resolution, samples, adaptive sampling, CPU denoising, deterministic camera/light/seed, neutral diagnostics and original lossless images. Validate feature parity for chosen scenes. Profiles independent of maturity stage. |
| Terrain and geology | Realistic Arctic mountains, fjords, cliffs, rock strata, coastlines and glaciers; evaluate licensed elevation data and erosion methods; preserve scale and provenance. |
| Ice, snow and materials | High-quality icebergs, floes, fractures, pressure ridges, slush and snow; detailed physically plausible PBR textures and CPU-compatible baking. |
| Structures and maritime assets | Improve Arctic settlements, research stations, harbours, fixed ships and industrial installations using reusable modules and weathered materials. |
| Natural environments and compositions | Biome-appropriate vegetation, rocks and environmental detail; realistic scene placement, lighting recipes and photographic camera composition. |
| Runtime-ready derivatives | Preserve high-quality editable masters; derive meshes, seamless LODs, UVs, PBR maps, compressed textures and GLB using existing contracts. Provide useful anchors/outlines without changing authoritative gameplay. |
| CPU performance and autonomous iteration | Profile stage wall time, peak RSS, disk, output size and cache hit rate; bounded parallelism, content-addressed caching, incremental regeneration and resumable work where justified. Enable generate/render/inspect/correct/re-render loops using original evidence. Avoid duplicate builds and full renders on each small change. |
| Integration and independent verification | Use the existing guarded DEV route for all seven games where relevant. Compare original offline renders and actual game screenshots separately, identify defects, report actual backend and physical-GPU gaps. Reuse PERF-06, AF-R05 and PRG interfaces; no duplicate evidence pipeline. |

## Baselines and evidence

Start with the existing fjord, a representative close-up sea-ice/material scene and the existing architectural/maritime scene. Compare matched camera, lighting, geometry and output settings. Record tool versions, exact input/revision, CPU/thread count, memory limits, stage timings, resolution, samples, actual backend and original output hashes. Report measured results separately from estimates; use P50/P95 only with adequate samples. Inspect photographic realism at gameplay distances and close range. Offline ray tracing is not proof of interactive WebGPU realism.

Initial exploratory targets (not acceptance gates until baseline measurements): cached retrieval under 5 s; simple generation/material preview under 30 s; asset preview under 2 min; scene preview under 5 min; full-quality reference render under 30 min where practical. Do not silently reduce quality to achieve timing. Provide bounded lower-cost preview profiles and a documented full-quality CPU route when resource limits are exceeded.

## Execution

The orchestrator determines agent count, scopes, dependency order and concurrency after inspecting current main and open work. Begin with baseline/CPU compatibility and dependency audit; parallelize independent content improvements once contracts are understood. Integrate and independently compare outcomes, then iterate on measured defects and bottlenecks. Follow root DEV merge rules, run relevant local checks, preserve exact-revision evidence and report limitations. Keep large outputs outside Git with manifests. No release or hardware acquisition is authorized.
