# Production claims — initial agent interface

> For production only, and not active. Development needs no lease, claim or receipt ([root policy](../../../AGENTS.md#development-first-policy--proportionate-controls)). This part is parked until a release is planned.

**Production stop:** the cooperative CLI is read-only (discover/check); claim, renew and release are disabled until protected authority deployment. Commands below document the historical interface only. Do not write lease refs directly. See [production authority](production-authority.md).

Run the trusted client from the latest clean main checkout using an authorized GitHub user session and an operator-controlled external acceptance policy. No credentials are committed or extracted from the connector. GitHub's authenticated user ID must occur in the policy producerIds; installation tokens without a user identity fail closed. Same-account agents are not independently authenticated reviewers.

    python3 games/arctic-leap/factory/claims.py --trusted-policy /trusted/policy.json discover

Discover emits JSON for every canonical asset, its current lease fence/status, candidate presence on pinned main and eligibility for new production. Reconcile open candidate PRs before claiming; an existing revision can require explicit remediation instead of duplicate production. Discover is an observational snapshot, not an allocation guarantee.

Claim an ID with a unique 32-hex request ID and a fresh private capability path outside the repository:

    python3 games/arctic-leap/factory/claims.py --trusted-policy /trusted/policy.json claim --asset iceberg --request-id REQUEST_ID --secret-file /private/iceberg.cap --ttl 3600

Retain the capability file for retries, do not share it. The JSON receipt contains a Git commit SHA fence, authenticated actor, expiry and capability hash (not the secret). Renew before expiration, with a new request ID, the latest exact fence and the same secret file:

    python3 games/arctic-leap/factory/claims.py --trusted-policy /trusted/policy.json renew --asset iceberg --request-id NEW_REQUEST_ID --expected-fence FENCE --secret-file /private/iceberg.cap --ttl 3600

Use release or check with the same fence/capability (release requires a new request ID). Renewals change the fence; stale fences fail closed. After expiry use a fresh capability file and request ID. Exact latest request retries recover lost responses, but an intervening operation invalidates the old fence. TTLs are 60–86400 seconds; the trusted GitHub HTTP response date supplies time.

Each asset owns a dedicated arctic-leap/claims/ID ref with a single canonical claim.json tree. GitHub atomic creation and non-force fast-forward ref updates reject competing sibling commits. No main modifications, forced updates or production assets are authorized. Do not merge or delete claim refs. Readback validates the committed blob, parent binding and state. CI uses a simulated GitHub ref adapter, not live lease transactions.

## Remaining trust boundary

This is a cooperative client, not an authoritative server-side publication gate. Before production, administrators must restrict ref creation/updates and prevent rewinds/deletions by unauthorized principals, deploy a trusted claim mutation authority, and require the current fence and capability at publication/promotion. This increment does not wire the existing candidate publisher into the lease client, cannot prevent a separately privileged repository writer from forging state, and does not provide complete historical ledger verification or atomic coordination with main/candidate refs. Do not report the factory as production-ready. 
