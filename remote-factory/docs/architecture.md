# REF architecture

Status: planned contract, not implemented.

Use the Flie Git-backed remote Factory pattern. A connected agent commits a typed JSON request to its own `remote-factory/requests/<sessionId>` branch. Native push-triggered Actions classify the request, load trusted main code, validate authorization and immutable input, persist admission, then dispatch a registered workflow on trusted main. That workflow may check out only an allowed immutable game/model revision using its existing isolation guards. A collector reconciles run results into the response branch; agents retrieve original artifacts through the connector. Scheduled trusted-main recovery handles missed pushes, cancellations, ambiguous dispatch and incomplete collection. Manual operator recovery remains available but is not part of routine agent execution.

Proposed paths: `factory-requests/<requestId>.json` on request refs; `responses/<requestId>.json` and immutable receipt events on `remote-factory/responses`. Repository implementation lives under remote-factory/ with a narrowly scoped workflow under .github/workflows/. Use independent per-game adapters and an explicit versioned operation registry. Reuse existing VPT and Blender workflows rather than copy rendering logic. Do not run game code or parse agent input as code in the privileged dispatcher.

An agent Git push and a workflow-token push have different event semantics. Verify actual connector-origin push delivery; workflow-token writes do not generally cause new workflows, so use explicit allowed dispatch or scheduled reconciliation. The bootstrap workflow must be immutable on request branches; trusted main checkout alone is not protection against modified pushed workflow YAML. See [security](security.md).

First milestone: bounded actual Frost DEV screenshots using both software WebGPU and WebGL 2, requested and retrieved entirely through standard connector. Preserve exact model selection and actual backend. No legacy substitution.

## Integration security decision pending

Review [trusted intake alternatives](intake-security-decision.md) before activating any gateway. The merged REF component increments remain inactive; the documented public-repository security blocker requires an owner decision and independent proof. This proposal does not supersede the existing security boundary.
