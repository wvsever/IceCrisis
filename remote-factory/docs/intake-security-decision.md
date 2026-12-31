# REF-01 decision — trusted-writer development intake

Status: revised owner-directed development policy, 31 December 2026. Supersedes the previous proposed production-style isolation gate on merge. Implementation and actual execution are separate from this documentation change.

## Decision

Use the existing public IceCrisis repository, existing GitHub connector, and Flie-style Git-backed request transport. Treat authorized repository writers as trusted development collaborators. Public/fork submissions and request data are untrusted. Do not provision another repository, identity, paid plan, external service, new secret or personal token merely to run screenshots.

The previous REF-03 observation (empty visible ruleset inventory, main reported unprotected, detailed protection query inaccessible) remains evidence of limitations, not a claim about current settings. GitHub's branch-controlled YAML and repository-wide token permissions mean this model does not isolate malicious authorized writers. That residual risk is accepted for DEV, not PRD. Do not label convention-based path checks as server-side prevention.

## Implementation

- Prefer existing Flie-style branch intake with service-authenticated writer checks, immutable JSON/path validation, fixed trusted-main workflow mapping and least-privilege jobs. Where useful, use main-owned reconciliation with service-origin attribution; never trust arbitrary upstream artifacts or self-asserted identities.
- Preserve current mandatory CI and any actual repository controls. Do not disable existing protections, execute arbitrary commands, expand credentials or grant production authority.
- REF-01/02/03/04/05 integrate the existing gateway and one bounded visual.capture operation. REF-07 retrieves original evidence; REF-08 performs focused integration review and real connector-only smoke testing.
- Use current measured VPT costs to cap concurrent work, runner minutes, artifacts, retries and age. Initial smoke can be a targeted actual WebGPU capture rather than the entire catalogue; broader anatomy and fallback coverage follows within budget. No manual dispatch as evidence of connector-origin success.
- Merge reviewed activation implementation after targeted tests. This policy authorizes bounded DEV qualification and subsequent routine requests without a separate approval ceremony. Record actual event, exact revision/backend and screenshot receipts; report failures and fix them. No claim that this Markdown change activates the gateway.

No release is planned. DEV work is not TST acceptance or PRD approval. See [root policy](../../AGENTS.md#development-first-policy--proportionate-controls), [security](security.md), [implementation plan](implementation-plan.md) and [acceptance](acceptance-criteria.md). Track live integration in [#876](https://github.com/wvsever/IceCrisis/issues/876); historical decisions remain available in Git history.
