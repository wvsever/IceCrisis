# Roadmap and parallel ownership

Planning only. Register issues and reconcile active work before claiming implementation. Each workstream has a separate [brief](../workstreams/README.md). Agents may proceed in parallel on fixtures and isolated components after interface agreement; no duplicate ownership of shared files.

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

## Milestones

- M0: documentation, isolated folders, scoped ownership (this PR).
- M1: schemas, lifecycle guards, fixture validation and source/licence receipt. Do not start real asset publication before these exist.
- M2: first terrain, glacier and material DEV components, reproducibility and exact hashes.
- M3: integrated reference fjord DEV, LODs, neutral and cinematic Blender evidence; nominate immutable TST only when guards are operational.
- M4: isolated native WebGPU reference scene, matched screenshots, CI negatives and independent assessment.
- M5: per-game adapter integration and measured physical-device evidence. Legacy migration and authorization dependencies remain explicit.
- M6: separately authorized trusted production publication and release decisions; no automatic activation.

AF-ARCH, AF-DATA, AF-CI and AF-QA can begin immediately on contracts, source review, fixture CI and qualification matrix. AF-PROD, AF-MAT, AF-LOD, AF-COMP, AF-INT and AF-PERF can prepare independent fixtures and interface proposals, then implement against frozen contracts. Integration owner alone assembles canonical scene revision. Existing games and 3D Factory remain unchanged except explicit coordinated integration PRs.
