# Independent revocation checkpoint witness

The acceptance revocation chain supports authenticating a checkpoint, but an
authentic older checkpoint is not necessarily the latest. This optional
verification layer checks a separately authorized Ed25519 witness assertion and
proves continuity from a previously retained trusted checkpoint.

## Trust inputs

The caller independently obtains and pins the witness policy SHA-256, acceptance
policy, revocation policy, and previously retained checkpoint. The witness
policy binds the exact repository, epoch, acceptance and revocation policy
digests, one witness actor ID and its public key. The actor must be disjoint
from producer, reviewer, revalidator and revoker identities; the witness
public key must also differ from all revoker keys.

The caller must generate a new unpredictable 256-bit challenge (for example
using a cryptographic random generator), independently record its start time,
and obtain a signed response from the trusted witness. The caller supplies
trusted observation time; the challenge lifetime is at most 60 seconds,
and the signed issuance time must be inside that interval. Challenge
generation, single-use enforcement, trusted clock and transport are external
responsibilities, not functions of this offline verifier. Never take the
expected challenge, times, policy pin or prior checkpoint from the untrusted
receipt.

The canonical signed receipt binds the challenge, challenge start, issuance
time, witness identity, all three policy digests, epoch, prior checkpoint
and observed head checkpoint. Its canonical envelope contains payload and
base64 signature. The full revocation chain must authenticate to the observed
head and contain the exact independently retained prefix. A signed rollback,
same-sequence fork, or later divergent chain is refused. Empty genesis is
allowed only when it matches the independently trusted prior checkpoint.

## APIs

- `revocation_witness.verify_witnessed_chain(...)` checks the witness
  receipt and complete authenticated chain, with retained-prefix continuity.
- `acceptance_set.assess_witnessed(...)` applies the same checks to all three
  historical gate archives and preserves signed revocation precedence. The
  revocation chain is verified once.
- Existing historical APIs retain their explicitly checkpoint-relative meaning.

The output identifies the witnessed head, prior checkpoint, witness receipt
and policy digests, and issuance and observation times. Successful
verification asserts continuity and a valid signed assertion relative to the
trusted challenge. It cannot prove the witness was truthful about the global
latest state, that no later revocation occurred, or that a challenge is
globally single-use. It never advances trusted retained state, creates keys,
enrolls identities, provides a live witness service or activates promotion.
`latestCheckpointVerified`, `currentAcceptanceVerified` and
`promotionAuthorized` remain false. Operators must retain and advance the
trusted checkpoint through an independently controlled mechanism and must not
reuse challenges or silently switch epochs.

Regression fixtures use ephemeral synthetic signing keys to demonstrate
valid extension, replay and timestamp refusals, signature tampering, signed
fork and rollback detection, policy and role separation and combined gate
revocation preservation.
