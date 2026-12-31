# Remote Execution Factory agent instructions

Read root [development-first policy](../AGENTS.md#development-first-policy--proportionate-controls), [architecture](docs/architecture.md), [protocol](docs/execution-protocol.md), [security](docs/security.md), [trusted-writer decision](docs/intake-security-decision.md) and [implementation plan](docs/implementation-plan.md). Pin latest main, reconcile active PRs, keep changes scoped and preserve exact-head CI.

Priority: make the existing connector-driven DEV route work, beginning with actual Frost screenshots. Authorized repository writers are trusted development collaborators; do not require enterprise isolation, separate agent identities, PRD acceptance or owner approval for each DEV capture. Implement the minimal safeguards and bounded smoke test in the acceptance plan. The documentation does not enable the existing disabled code; REF-02/03/04/05 integrate and enable it through a reviewed implementation PR.

Once enabled, use existing connector file/branch operations for routine requests without CLI, PAT or manual dispatch. No wake-up commits, duplicate requests, issue-comment commands, arbitrary shell, new secrets, paid runners, production promotion or bypass of existing CI. Existing manual/automatic workflows remain supported.

REF owns transport/orchestration; VPT and model specialists own capture/asset semantics. Keep WebGPU-first, exact-revision evidence and PRD boundary. DEV review may be performed by another agent under the same account; never claim distinct security identity.
