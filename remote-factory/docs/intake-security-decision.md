# REF-01 integration decision record — trusted intake on the public repository

Status: PROPOSED, 31 December 2026. This record requests design review and explicit owner decision; it does not replace the current security specification, grant authorization, enable the disabled gateway or approve a weaker threat model.

## Reconciled baseline

Inspected main `7dc3a7c4c0602bb9ba245c57b86d40ed7820b545`. REF-00 #849, REF-01 #873 and first REF-02/03/04/05/06/07 increments #877/#879/#881/#878/#880/#882 are merged. REF-08 acceptance remains open in [#876](https://github.com/wvsever/IceCrisis/issues/876). These merges establish component interfaces, not integrated operational qualification. See [REF-02 routing](ref-02-routing.md) and [REF-03 security qualification](security-qualification.md).

REF-03 reported an empty visible ruleset inventory, main reported unprotected and an inaccessible detailed protection query. GitHub documents ordinary branch rulesets on public repositories, but path-based push rulesets for qualifying private/internal repositories ([rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)). Do not assume that a same-repository request branch can be restricted to data-only files on the current plan. A push workflow runs the definition from its triggering ref; a job condition and subsequent trusted-main checkout cannot protect against a modified definition. A branch-controlled workflow may request its own write permissions. The same issue is explicitly acknowledged in Flie's workflow; Flie's operational success is not a security attestation for IceCrisis.

## Design alternatives

| Route | Benefits | Required proof / limitation |
| --- | --- | --- |
| Current Flie-style protected request-branch push | Immediate; same JSON/branch connector interaction | Retain disabled unless server-side immutable bootstrap and effective request/response protections are proved. Do not rely on post-push inspection. |
| Main-owned intake, unprivileged push wake plus scheduled sweep | Keeps Git-backed protocol and existing repository; no manual dispatch or issue commands | A default-branch workflow_run may be a wake hint, never authority; authenticate original submission independently. Main-only scheduling removes privileged reliance on pushed YAML but does not stop other malicious branch workflows acquiring repo authority. Prove equivalent protection, or explicitly revise the trust model with owner and independent security review; otherwise disabled. |
| Separate request-only mailbox repository/principal, main-owned scheduled intake | Separates request code/workflow rights from IceCrisis authority; no external compute, CLI or issue commands | Requires owner-approved repository and distinct scoped principal; a second repo with the same unrestricted IceCrisis writer is not isolation. Public read-only data intake can avoid a new secret if requests contain no private data. Prove connector access and service-authenticated request attribution; budget scheduled latency, protect IceCrisis main/state and independently verify original run evidence. No repo creation, visibility change or credential expansion authorized here. |
| Direct native workflow dispatch through the connector | No custom intake trigger if exposed and authorized | Current connected operation inventory has no workflow_dispatch action. Recheck capability before relying on it; even if added, existing stage, budget and evidence guards still apply. |

Do not introduce issue-comment commands. Do not assume pull_request_target is a universally available public-repository alternative: GitHub's [secure use documentation](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target) describes public-repository event restrictions and privileged execution hazards. No privileged checkout of untrusted pull request code.

## Proposed next integration increment

REF-02/03/08 should first evaluate the main-owned wake/reconciliation route using read-only, non-executing fixtures and an explicitly authorized isolated event probe. If equivalent same-repository protection is unavailable, the owner must decide between a separate properly scoped mailbox, changing repository capabilities, or a formally revised trusted-writer model. An owner-approved narrower trust model must state which existing GitHub writers are trusted and which attacks cannot be prevented; it is not equivalent to isolation and must not be inferred from merging this record. No unsafe live rejection probes or malicious privileged YAML.

- Main-owned workflow definition, pinned trusted checkout and fixed registry only. Treat upstream event metadata as a hint. Never execute, check out as code, import caches from, or trust artifacts/outputs of the upstream request run.
- Verify repository IDs, service-reported actor and installation/principal binding, current authorization, exact request ref and immutable commit/blob. A scheduled sweep cannot reconstruct authenticated attribution from commit authors, session IDs, file fields, or an arbitrary upstream workflow output. If service evidence is unavailable, reject, or propose a separately reviewed authenticated intent mechanism (e.g. request PR metadata); do not silently relax REF-03.
- Verify all applicable rulesets/permissions, main protection, response ledger write/rewind/deletion boundary and cross-session/actor constraints. If using a distinct mailbox, test the actual request principal cannot write IceCrisis refs or workflow code; protect the authoritative repository and token permissions independently. No arbitrary workflow write access in the accepted request trust boundary.
- Keep the disabled registry and literal false gate intact during design and contract integration. Owner-controlled activation and a reviewed, bounded qualification mode must be separate from routine rollout, so REF-08 can test the first live run after prerequisite protection is proved but before routine activation. Record exact scope, expiration and budgets for any qualification authorization; no circular assumption that an already active service is required to prove first-run acceptance.
- Use GitHub scheduled recovery only as a bounded fallback when an authenticated event witness is available. If polling is the selected primary route, measure latency/cost and document skipped/delayed schedules before claiming responsiveness.

## Parallel work that need not wait for the owner decision

| Owner | Next deliverable |
| --- | --- |
| REF-01 | Maintain shared schemas and operation registry; coordinate correlation and receipt interface changes; no activation. |
| REF-02 + REF-05 | Add and test the optional typed request correlation input/run-name in existing VPT workflow, preserving manual and automatic captures; verify actual run metadata in a qualified test and immutable workflow/ref binding. No new privileged gateway yet. |
| REF-03 + REF-08 | Compare actual plan and effective GitHub settings against alternatives, design safe event/identity proof, verify main/state protections and publish the owner decision checklist. |
| REF-04 | Integrate durable intent, fence and reconciliation using synthetic adapters; measure actual VPT resource costs and propose bounded qualification budgets; never dispatch blindly on UNKNOWN. |
| REF-07 | Integrate evidence verification and canonical response projection with scheduler, verify negative and positive fixtures, preserve original ZIP/PNG provenance. |
| REF-06 | Continue independent offline model qualification; no new active registry operations. |

## Exit gates

1. Owner explicitly selects an admissible trust boundary; REF-03 and REF-08 verify effective controls and actor attribution.
2. Contract, routing, security, scheduling, VPT adapter and evidence layers interoperate in hosted negative and positive tests on exact integration head; no routine activation.
3. Owner authorizes a bounded review-only qualification execution with verified protections and resource limits.
4. REF-08 submits actual connector-only Frost DEV request, proves actual run/attempt, loaded GLB/levels, both backends and all 14 original PNGs; retrieves and displays originals. A manual or legacy capture is not this acceptance.
5. Owner approves routine rollout only after successful independent evidence. Existing CI, asset lifecycle, production stop and artistic acceptance remain unchanged.

This record does not change request schema, workflows, repository settings, registry or authority. Route unresolved decisions to #876 and REF-03 rather than creating a parallel orchestration implementation.
