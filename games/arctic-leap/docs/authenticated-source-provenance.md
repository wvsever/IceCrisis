# Authenticated historical model source provenance

Refs #67. The isolated Blender verifier already produces exact source, runtime
and re-export digests, but an unsigned report by itself does not establish
who vouched for the evidence. This optional read-only verifier adds an
independently pinned source-attester policy and a signed binding to a
structural acceptance archive. It does not alter source verification profiles,
editable masters, canonical exports or existing acceptance receipts.

## Independent trust inputs

The operator independently obtains the exact structural archive digest, the
archived acceptance policy, the raw source report, the signed attestation,
and the exact source provenance policy digest. Never derive those trust pins
from untrusted inputs. The source policy has version 1, repository,
acceptancePolicySHA256, attesterId, publicKey (canonical base64 Ed25519 public
key), verificationHead (exact trusted Git commit), profile (exact report
profile) and evidenceName (required structural evidence filename). The source
attester must be distinct from all producer, gate reviewer and revalidator
identities in the acceptance policy. This does not enroll or authenticate
actual people, or establish independence from external revocation roles.

The canonical signed envelope has payload and signature. The payload has
version 1, kind arctic-leap-model-source-provenance, repository,
sourcePolicySHA256, acceptancePolicySHA256, attesterId, archiveSHA256,
acceptanceBindingSHA256 (canonical full gate binding digest),
publicationBindingSHA256, reportSHA256, verificationHead and profile.
The separate authorized attester must independently obtain and assess
the original execution evidence before signing. There is no signing service
or production key enrollment in this module.

## Verification

`source_provenance.assess(api, archive_path, expected_archive_digest,
report_raw, attestation_raw, source_policy_raw,
expected_source_policy_digest, acceptance_raw)` verifies the archive against
its trusted digest and requires the exact source report bytes to be bound
as required structural evidence. The signature authenticates the full
attestation, not merely an asset name or revision. The report must be
explicitly nonsynthetic, for exactly one model, on the pinned verification
head and profile, with exact source and re-export verification flags and
negative artistic/runtime acceptance flags. Fixture variants are refused.

The accepted candidate and dependency closure are independently reconstructed
from the historical Git base and head. The pinned verification commit must
contain the identical inventory and every exact revision tree, including
the root descriptor. The source and runtime file identities in that
descriptor must equal the accepted file inventory; the report source digest,
runtime digest and re-export digest must correspond exactly. A later
verification commit is permissible only under these conservative equalities.
The trusted verifier commit must be selected independently by the operator.

The report asserts authenticated historical provenance and exact evidence
binding. It does **not** re-run Blender, verify the truth of every diagnostic,
prove the report was executed in an actual GitHub Actions run, establish
current acceptance, verify revocation or authorize promotion. The source
attester is responsible for authenticating execution provenance before signing.
Live workflow/artifact evidence verification and independently retained
execution receipts remain separate work. Existing historical gates are
unchanged; no source provenance requirement is silently enabled.

The acceptance CI regression uses actual synthetic Ed25519 keys and
content-addressed structural archives; mocked Git observations exercise
the exact inventory/tree/descriptor comparisons. No synthetic source report
is production evidence.
