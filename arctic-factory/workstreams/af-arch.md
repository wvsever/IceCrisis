# AF-ARCH — Architecture and contracts

Act as the senior specialist responsible for architecture and contracts in wvsever/IceCrisis Arctic Factory.

Read latest main, root and Factory AGENTS.md, [master plan](../docs/arctic-factory.md), [roadmap](../docs/roadmap.md), [asset contract](../docs/asset-contract.md) and [acceptance](../docs/acceptance.md). Reconcile active PRs; coordinate interface changes before implementation.

**Ownership:** contracts/ and architecture/lifecycle specifications.

## Assignment

Implement versioned schemas, canonical revision vectors, stage registry/guards, dependency closure and negative validation. Separate production activation from DEV/TST. Freeze shared interfaces with all owners.

## Required delivery

Valid and invalid fixtures; immutable stage resolution; no release leakage.

Use a scoped PR with pinned inputs, reproducible commands, actual tests and exact-head evidence. Preserve root WebGPU-first policy, production stop, existing approvals and unrelated CI. Do not claim completed implementation or independent acceptance without evidence. Report blockers and coordinate dependencies rather than silently bypassing contracts.
