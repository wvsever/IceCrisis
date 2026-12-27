# Combined historical acceptance evidence (#58, #67)

`acceptance_set.assess(archives, ledger_raw, revocation_raw, acceptance_raw,
expected_checkpoint)` independently verifies exactly one retained archive
per required gate (structural, artistic and runtime). Each gate maps to an
archive path and an independently trusted SHA-256 digest; the archive itself
cannot supply its trusted digest. Both policies and the revocation checkpoint
must also come from separately trusted retention.

All gate bindings must agree on every non-gate-specific field, including
repository, pull request, exact head/base, inventory, candidate revision,
descriptor and asset hashes, and acceptance policy digest. Only gate-specific
criteria, evidence and role fields differ. The exact original publication and
projection digest must agree. For successor archives, the retained complete
attestation (including independent review summaries) must agree, not merely
its successor base. Reviewer and review IDs cannot be reused across distinct
gate and revalidation roles. Legacy successor archives lacking retained review
observations are explicitly incomplete, not silently upgraded.

The authenticated revocation chain is checked once against one independently
retained checkpoint. A revocation against any gate's canonical receipt
binding applies even to another byte representation of the same archive.
One revoked gate causes the entire set to report revoked. The report retains
gate-specific evidence identities, revocation findings and missing successor
observations. Missing or mixed gates, policy, publication and successor
bindings, or invalid checkpoint/signature are refusals.

These checks are offline and historical. They do not prove current GitHub
review freshness, current asset/dependency state, source provenance,
independent key enrollment, the latest revocation checkpoint, artistic
quality or runtime behavior. The result always sets current acceptance,
latest checkpoint verification and promotion authorization to false.
No authority database writes, signing service, key enrollment, production
identity creation or promotion activation occurs.

Synthetic regression tests create independently hashed archives and ephemeral
Ed25519 keys, including deliberately mixed bindings, duplicate review IDs,
repacked revoked evidence and legacy successor observations.
