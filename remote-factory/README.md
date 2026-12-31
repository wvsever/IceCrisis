# Remote Execution Factory (REF)

Status: proposed Phase 0 specification, 2026-12-31. No executor, branch ruleset or live operation is claimed implemented.

The repository-wide Factory lets GitHub-connected agents request approved non-release GitHub Actions operations using ordinary Git commits, then retrieve receipts and original artifacts without CLI, manual dispatch, issue-comment commands, external services or AI API keys. Arctic Leap Frost is the first vertical slice; Ice Race, Last Ice and future games can register adapters without duplicating orchestration.

Read [agent instructions](AGENTS.md), [architecture](docs/architecture.md), [protocol](docs/execution-protocol.md), [security](docs/security.md), [operations](docs/operations.md), [scheduling](docs/scheduling.md), [evidence](docs/evidence-contract.md), [remote client instructions](docs/agent-instructions.md), [implementation plan](docs/implementation-plan.md) and [acceptance](docs/acceptance-criteria.md).

Reference: Flie's [remote Factory protocol](https://github.com/wvsever/Flie/blob/main/docs/legal-knowledge/review/remote/agent-instructions.md), [request workflow](https://github.com/wvsever/Flie/blob/main/.github/workflows/legal-factory-requests.yml) and [merge queue](https://github.com/wvsever/Flie/blob/main/docs/merge-queue.md). Reuse proven patterns, not legal domain code or unrestricted permissions. This is separate from Arctic Factory, asset approval and production authority.
