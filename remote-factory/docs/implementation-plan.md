# REF programme — eight parallel workstreams

Phase 0: merge documentation-only specification. Phase 1: agents investigate concurrently; REF-01 publishes schemas and adapter contract before dependent implementation finalization. Phase 2: integrate first visual slice and security/receipt lifecycle. Phase 3: REF-08 independent live qualification. Phase 4: owner-approved rollout and separately qualified adapters. No phase is complete merely because a PR merged.

| Workstream | Exclusive primary scope | Dependencies / deliverables |
| --- | --- | --- |
| REF-01 | Protocol, schemas, registry interfaces, architecture | Shared fixtures and operation contract; coordinate version changes |
| REF-02 | Request branch trigger, trusted router, dispatch adapter | REF-01/03; native push, main-only executor, bounded correlation |
| REF-03 | Authorization, rulesets, threat model, negative security fixtures | Owner activation checklist; block unsafe rollout |
| REF-04 | Ledger, CAS, lifecycle, budgets, recovery and cancellation | REF-01/02/03; durable idempotency and ambiguity handling |
| REF-05 | VPT operation adapter and capture-specific verification | REF-01/02/07; coordinate VPT-01; first Frost actual browser captures |
| REF-06 | Blender and model adapters | REF-01/03/07; existing integration owners, no stage/production mutations |
| REF-07 | Receipts, artifact manifest, lossless retrieval client | REF-01/04/05/06; original images and expiry |
| REF-08 | Integration review and independent acceptance | All; connector-only end-to-end live evidence and negative tests; no implementation self-approval |

REF-01 coordinates shared interface changes. REF-02 owns gateway YAML; REF-05 owns narrowly scoped VPT integration in agreement with existing VPT owners, REF-06 existing producer adapters with FR2 owners. Avoid concurrent edits to shared files; use scoped PRs and exact-head CI. Independent investigation can start immediately after Phase 0 merge. Do not create competing ledgers or replace existing VPT, asset or production authority. Owner controls activation and any required repository settings.
