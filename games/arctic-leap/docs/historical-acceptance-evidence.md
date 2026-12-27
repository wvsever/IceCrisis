# Portable historical acceptance evidence (issue #67)

The acceptance_evidence module is a non-authoritative, operator-local evidence
retention increment. It does not activate production acceptance or promotion,
write the transactional authority database, or implement an authenticated
revocation ledger.

* capture() calls the existing live acceptance verifier with frozen copies of
  the exact gate evidence bytes and trusted policy. It then obtains actual
  gate-relevant GitHub review observations and rechecks receipt binding and PR
  identity. No caller-supplied review receipt can bypass the live verifier.
* A deterministic, bounded, uncompressed archive retains exact evidence bytes,
  exact policy bytes, canonical verified receipt and publication bindings, and
  gate-relevant GitHub review fields. A content-addressed name, staged file and
  exclusive link avoid overwriting an existing archive.
* verify_archive(path, expected_digest) requires the independently retained
  SHA-256 digest and checks the archive's bytes, inventory, policy, evidence
  hashes, review body and identity bindings. It performs no extraction and
  does not accept a path name as a trusted digest. It hashes a bounded private
  snapshot and parses those same bytes, rather than reopening the source path
  between digest checks. A concurrent source replacement cannot substitute
  different evidence under the expected digest. The verification applies to
  the captured bytes, not the future contents of the source pathname.

This proves historical evidence integrity against a separately trusted digest.
It is not a detached GitHub signature, a proof of evidence truth, a current
acceptance check, or a revocation check. Archive creation is not a distributed
transaction with GitHub; observations can become stale. A malicious operator
who can replace both archive and independently trusted digest is outside the
local format's threat model. The isolated local file is not a witnessed,
append-only authority ledger. Use an operator-controlled retention location;
the format does not supply independent digest anchoring, backup policy,
external witness, retention enforcement, or directory durability guarantees.

Next #67 steps require coordination with the transactional authority
workstream: authenticated revocation actor and policy, append-only historical
acceptance/revocation records under witnessed authority, dependency-specific
invalidations, current post-merge eligibility checking, and independently
authorized promotion (still disabled). Do not use archive verification as
promotion authorization. Tests use synthetic fixtures only.


## Successor attestations

Successor archives cross-check the exact original authority receipt and projection,
request, producer, candidate, base/head, inventory and policy digests, and root
file hashes against the gate binding. Retained revalidator summaries must use
distinct IDs authorized by the archived revalidation policy and match the
canonical successor receipt digest. Dependency entries are checked structurally;
offline verification cannot reconstruct the transitive dependency graph from
summaries alone.

New successor captures use archive record version 2, retaining the actual
gate-relevant revalidator review observations alongside the gate observations.
Both are reread before archival publication. Offline verification reruns review
selection and checks the retained summary against those observations. Version 1
archives are not rewritten; legacy successor records receive stricter binding
checks but report `successorReviewObservationsVerified: false`, because their
original review observations were not retained. Version 2 reports true only for
a successfully checked successor archive. This is not a new live GitHub
authentication, a current eligibility or revocation check, or promotion authority.
