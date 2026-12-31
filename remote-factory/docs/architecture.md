# REF architecture

Status: component implementation underway; integrate and activate the bounded DEV route under the trusted-writer policy.

Use the Flie Git-backed remote Factory pattern. A connected agent commits a typed JSON request to its own `remote-factory/requests/<sessionId>` branch. Native push-triggered Actions classify the request, load trusted main code, validate authorization and immutable input, persist admission, then dispatch a registered workflow on trusted main. That workflow may check out only an allowed immutable game/model revision using its existing isolation guards. A collector reconciles run results into the response branch; agents retrieve original artifacts through the connector. Scheduled trusted-main recovery handles missed pushes, cancellations, ambiguous dispatch and incomplete collection. Manual operator recovery remains available but is not part of routine agent execution.

Proposed paths: `factory-requests/<requestId>.json` on request refs; `responses/<requestId>.json` and immutable receipt events on `remote-factory/responses`. Repository implementation lives under remote-factory/ with a narrowly scoped workflow under .github/workflows/. Use independent per-game adapters and an explicit versioned operation registry. Reuse existing VPT and Blender workflows rather than copy rendering logic. Do not run game code or parse agent input as code in the privileged dispatcher.

An agent Git push and a workflow-token push have different event semantics. Verify actual connector-origin push delivery; workflow-token writes do not generally cause new workflows, so use explicit allowed dispatch or scheduled reconciliation. Branch-controlled YAML is not isolated by a main checkout. Under the trusted-writer DEV model this residual risk is documented; use fixed main-owned dispatch and practical safeguards, not an unavailable enterprise isolation prerequisite. See [security](security.md).

First milestone: actual Frost DEV screenshots requested and retrieved entirely through the standard connector. Start with a bounded WebGPU witness; expand anatomy and WebGL 2 coverage independently as resources permit. Preserve exact model selection and actual backend; no legacy substitution.

## Integration decision

The [trusted-writer intake decision](intake-security-decision.md) supersedes the earlier enterprise-style security prerequisite. Merge a focused tested implementation to enable DEV execution; no separate owner approval per capture. The existing disabled gateway is not active merely because this document changes. PRD authority remains unchanged.
