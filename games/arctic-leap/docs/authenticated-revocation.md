# Authenticated revocation reference protocol (#67)

This independent verification layer defines an Ed25519 signed, append-only
revocation chain under an operator-controlled policy. It does not modify the
transactional authority database or activate any production mechanism.

The separate revocation policy pins the exact acceptance-policy SHA-256,
repository and epoch. It maps explicitly enrolled numeric actor IDs to raw
32-byte Ed25519 public keys. IDs cannot overlap producers, reviewers or
revalidators; duplicate public keys are refused. The operator must independently
authenticate key ownership and role separation at enrollment. A numeric ID
in this mapping is NOT proof of a GitHub account or its key ownership.
No enrollment mechanism, real keys or identities are provided.

Each signed canonical JSON payload binds the epoch, policy digest, sequence,
previous record digest, exact archive SHA-256, canonical acceptance binding
SHA-256, actor ID, reason code and finding digest. No undo record exists.
The signed finding digest identifies an external finding; the verifier does
not certify its contents or truth. A duplicate target or replay is refused.
Verification uses OpenSSL Ed25519 with fixed bounded inputs. Tests generate
only ephemeral synthetic keys.

verify_chain requires a separately trusted checkpoint (sequence, SHA-256).
It refuses truncated, rolled-back, altered and reordered chains relative to
that checkpoint. assess verifies an anchored historical archive and reports
whether its exact acceptance was revoked at that checkpoint. The checkpoint
must be obtained from independent trusted retention, NOT generated from an
untrusted input chain. An older valid checkpoint may omit newer revocations;
the tool explicitly never claims latest-checkpoint verification.

No key issuance, signing service, durable ledger writer, concurrency control,
external monotonic witness or policy-rotation protocol is implemented here.
Those interfaces require coordination with the transactional authority agent.
Do not start a parallel production ledger. Neither a valid signature nor
absence of revocation authorizes acceptance or promotion.

Revocation applies to the canonical acceptance binding, not merely one ZIP
representation. An independently anchored re-archive of the same binding
remains revoked; duplicate binding or archive targets in one epoch are
refused. The original signed archive digest remains provenance of the action.
