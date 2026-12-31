# Remote Execution Factory agent instructions

Read [architecture](docs/architecture.md), [protocol](docs/execution-protocol.md), [security](docs/security.md) and your workstream in [implementation plan](docs/implementation-plan.md). Phase 0 is documentation only; after merge, coordinate contracts before implementation. Check latest main, open PRs and existing ownership; do not overwrite concurrent work. Keep PRs scoped and verify exact-head CI.

Agents use the connected GitHub file/branch operations; no local shell, PAT or direct workflow dispatch required for routine requests once qualified. Do not send requests before the owner-configured security boundary and live acceptance are confirmed. No wake-up commits, duplicate requests, issue-comment commands, arbitrary shell, new secrets, paid runners, production promotion or bypass of existing gates. Existing manual/automatic workflows remain supported.

REF owns transport and orchestration only. VPT and model specialists own capture/asset semantics. Production stop, WebGPU-first policy, exact-revision evidence and independent acceptance remain binding.
