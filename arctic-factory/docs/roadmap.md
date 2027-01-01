# Roadmap and parallel ownership

State on 31 December 2026: M1 to M3 have working DEV results, M4 is under way with software evidence only, G0 and G1 are done, M5 is open and M6 waits. Shared runtime code for games goes to the [Arctic Engine](../../arctic-engine/docs/architecture.md); see the [programme](../../docs/programme/README.md). Register issues and reconcile active work before claiming implementation. Each workstream has a separate [brief](../workstreams/README.md). Agents may proceed in parallel on fixtures and isolated components after interface agreement; no duplicate ownership of shared files.

| Workstream | Primary ownership | Dependency / exit |
| --- | --- | --- |
| AF-ARCH | contracts, registry, lifecycle and path validation | Freeze minimal descriptor, tests and interfaces |
| AF-DATA | sources, licensing and transforms | Verified dataset receipt and tiny normalized input |
| AF-PROD | producer, terrain and geology | ARCH + DATA; deterministic editable terrain and glacier |
| AF-MAT | material producer and recipes | ARCH + DATA; qualified material maps and inspection |
| AF-COMP | scenes and cinematic compositions | ARCH + components; deterministic camera/placement descriptor |
| AF-LOD | derivatives and optimization | ARCH + sample meshes; verified LOD and seam contracts |
| AF-CI | dedicated workflows and capture orchestration | ARCH; exact-head bounded fixture and visual execution |
| AF-QA | independent acceptance and negatives | ARCH; matrix and evidence assessment, no producer edits |
| AF-INT | runtime adapters and integration | ARCH + qualified scene; actual WebGPU and isolation |
| AF-PERF | profiling and performance | Baseline from producers/capture; measured comparable improvements |

## CPU-first photographic improvement (1 January 2027)

The [CPU-first improvement programme](cpu-cloud-improvement.md) extends the existing workstreams rather than replacing them. The orchestrator selects the number of agents, scopes and dependency order based on the current implementation and open work. Begin with a CPU-only Claude Cloud baseline and an open-source dependency audit; proceed with parallel content improvements, optimization, photographic comparison and guarded game integration. All mandatory offline production stays independent of physical GPU hardware; software WebGPU is an allowed CPU-backed production and preview backend, and WebGPU remains the runtime target. Measure software WebGPU separately from Cycles CPU and physical-device performance. No paid service or release is authorized.

## Development priorities

Use the root development-first policy: prioritize usable DEV scenery, game integration and actual screenshots. Run existing free workflows autonomously within bounds. Formal production authority and release qualification are not prerequisites for DEV. Keep technical checks, licensing and immutable revisions; defer PRD activation until explicitly requested.

## Milestones

- M0: documentation, isolated folders, scoped ownership (this PR).
- M1: schemas, lifecycle guards, fixture validation and source/licence receipt. Do not start real asset publication before these exist.
- M2: first terrain, glacier and material DEV components, reproducibility and exact hashes.
- M3: integrated reference fjord DEV, LODs, neutral and cinematic Blender evidence; nominate immutable TST only when guards are operational.
- M4: isolated native WebGPU reference scene, matched screenshots, CI negatives and independent assessment.
- M5: per-game adapter integration and measured physical-device evidence. Legacy migration and authorization dependencies remain explicit.
- M6: separately authorized trusted production publication and release decisions; no automatic activation.

AF-ARCH, AF-DATA, AF-CI and AF-QA can begin immediately on contracts, source review, fixture CI and qualification matrix. AF-PROD, AF-MAT, AF-LOD, AF-COMP, AF-INT and AF-PERF can prepare independent fixtures and interface proposals, then implement against frozen contracts. Integration owner alone assembles canonical scene revision. Games change only through coordinated integration PRs.

## Next: the games on foot (owner direction, 31 December 2026)

| Step | Owner | Result |
| --- | --- | --- |
| G0 | AF-ARCH, AF-CI | Development route in guard and packager, with tests. Done for the games on foot |
| G1 | AF-INT | One berg in both games on foot, from a verified package. Done with the whole of AF-LANDSCAPE-001: each game lies at its own place in it |
| G2 | AF-MAT | Close-up snow, sea ice, broken edge, wet rim and slush at two metres |
| G3 | AF-PROD | Eight bergs, ridge and edge kits, rocky shore, snow shelter, ice hollow, camp remains |
| G4 | AF-COMP | Two compositions: glacier bay for Last Bear Standing, way home for Arctic Rescue; five light states that blend |
| G5 | AF-LOD, AF-PERF | Levels of detail and measured cost on a real graphics card |

G0 comes first. G2 to G4 build on the round of [#883](https://github.com/wvsever/IceCrisis/pull/883), merged on 31 December 2026: three icebergs, four growlers and four brash patches already count towards the bergs of G3, and the foreshore of AF-TERRAIN-001 is the start for the rocky shore. M4 and M5 go on beside this; M6 waits, as no release is planned.
