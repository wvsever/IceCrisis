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


## Combined post-merge observation

`acceptance_set.assess_postmerge(api, archives, ledger_raw, revocation_raw,
acceptance_raw, expected_checkpoint, current_policy_raw)` first verifies the
complete historical set and authenticated revocation chain. It reconstructs
the common immutable dependency history once, including original/successor
closure equality when applicable. It then evaluates all three gate receipts
and the shared successor receipt against the same bounded current GitHub
review listing, under the explicitly supplied current policy. A possibly
truncated listing is refused. Findings identify each affected gate;
dependency/history findings are shared rather than triplicated. A revoked
gate at the pinned checkpoint takes precedence over a clean observed history.

The report binds the exact observed main and merge commits, current policy
digest and canonical review snapshot digest. The review listing, merge
identity and main are reread before returning; a detected change refuses the
observation. These are non-atomic observations, not proof that state did not
change and restore between samples. First-parent ancestry and object budgets
are unchanged. The caller must independently obtain the latest checkpoint and
trusted policies; no current eligibility, promotion or latest-checkpoint
claim is made. Neither the historical archive nor any authority state is
modified. The integrated fixture captures all three actual synthetic gate
receipts on the same successor, tests review dismissal and main/review drift,
and checks one common history reconstruction.


## Durable committed checkpoint observation

`acceptance_set.assess_durable_postmerge(api, store, archives, ledger_raw,
current_policy_raw, expected_anchor=..., prior_anchor=...,
retained_challenge=..., receipt_raw=..., observed_ms=...)` requires a
provisioned CheckpointStore and independently retained current and prior
anchors plus original challenge, signed receipt, complete ledger and trusted
original observation time. No next challenge may be outstanding. Generation
zero and older generations without retained transition records cannot satisfy
this stronger API. Use the existing checkpoint-relative interfaces for
historical evidence without that transition.

The store reauthenticates the exact committed transition and its complete
signed chain. The combined assessment then independently checks the three
archives and authenticated ledger, shared dependency history, current policy
and one bounded review snapshot. The ledger is verified twice at these
separate trust boundaries; the common dependency history is reconstructed once.
Both the local checkpoint state and retained transition evidence are reread
after the combined observation. A changed anchor, pending challenge or
transition record causes refusal before the report is returned. The method is
read-only and holds no database transaction during remote observations.

The report includes the exact retained anchor and authenticated historical
transition, with durableCheckpointObservationVerified true and
durableCheckpointObservationAtomic false. Revocation precedence and all
negative eligibility/promotion flags are preserved. Observation after the
original challenge has expired is allowed only as historical verification;
no current witness freshness is asserted. Neither local nor remote rereads
exclude changes restored between samples or occurring after return. External
anchor retention and trusted input protection remain operator responsibilities.
