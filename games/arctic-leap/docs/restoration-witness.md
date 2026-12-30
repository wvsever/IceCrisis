# Independent restoration witness — reference protocol, not deployed

Refs #78, #60, #70. The existing schema-v2 local authority is isolated-only.
An explicitly provisioned schema-v3 database binds a separately provisioned
64-hex authority epoch and an independent monotonic checkpoint. No implicit
migration from v2, no automatic witness initialization, no reset API.

The operator adapter must provide linearizable, durable read(epoch) and
advance(epoch, expected, successor) compare-and-swap. Checkpoints are tuples
(sequence, 64-hex random token). The operator must provision the witness at
sequence zero with a fresh token before initializing a new v3 database.
Use a witness in a separate administrative and backup failure domain, with
authenticated transport, bounded deadlines, no rewind or rollback, and
exclusive operator configuration. The repository provides no real adapter or
production endpoint. The in-memory implementation is a synthetic test double.

Every transaction checks exact epoch/checkpoint equality before using local
state. Before a mutated transaction commits, the successor is written locally
and the external CAS is performed. The SQLite commit follows CAS success.
An unchanged transaction checks equality again before returning. Telemetry
checks on both sides of the observation. The existing audit and receipt reads
use the guarded transaction. A witnessed database refuses local-only access;
a configured witness refuses schema v2.

Failure outcomes:
- Before CAS, if the transaction rolls back without external advancement,
  exact equality allows retry.
- CAS wins, response is lost or SQLite fails before durable commit: external
  state is ahead. Refuse all operations; do not guess, replay a new checkpoint,
  rewind, or reinitialize. This is intentionally availability-sacrificing.
- SQLite commit is durable but client response is lost: checkpoint equality
  permits recovery of the original request receipt, not a second decision.
- Restored coherent earlier copy: exact mismatch refuses reads and writes.
- Two copies race: CAS permits one successor; the loser rolls back and fences.

The checkpoint proves freshness only under the independent witness contract.
It is not a cryptographic digest of all database bytes or proof against a
privileged malicious rewrite. Local integrity audits remain mandatory. No
automatic recovery from ambiguous advance, epoch replacement, migration,
backup restoration, or external Git-side fencing is implemented. An external
Git write in flight is not revoked by a witness CAS; repository controls and
projection-principal isolation remain mandatory. Operational readiness must
not infer live freshness from synthetic checks.

No production service CLI is wired to the adapter; schema v3 requires explicit
trusted integration. No production activation is authorized. Test coverage
uses isolated local SQLite and an in-memory witness, including stale copies,
concurrent copied stores, missing configuration, lost CAS response and
transaction interruption. Real independent infrastructure, operator recovery
and live adversarial verification remain required.

## Offline restoration candidate verification

`restoration_candidate.verify_restoration_candidate` accepts an operator-owned, quiescent standalone rollback-journal backup, independently retained expected SHA-256, trusted manifest/policy and independent witness adapter/epoch. It bounds input size (maximum 1 GiB), refuses sidecars, symlinks, WAL-format headers and changed bytes, performs the full existing local authority integrity audit under the witness, and rechecks the exact witness checkpoint after byte readback. A verified result is an observation for offline operator review, never a restore authorization or proof of production readiness. An ambiguous external advance with no matching durable backup remains fenced. It does not create, replace or migrate live authority state, retire epochs, advance or reset the witness, or authorize Git projection. The expected digest must come from separately trusted backup evidence; a random witness token alone does not authenticate database bytes. An actual restore requires operator isolation, independent infrastructure, fencing of old instances and revalidation of the selected bytes at activation. Tests are isolated synthetic SQLite copies, not a live recovery exercise.

### Exact audit input (#165)

The initial bounded read hashes and copies the same bytes into a temporary private directory (file mode 0600). The copy is rehashed before and after the SQLite integrity audit; SQLite never opens the original candidate pathname for that audit. Source bytes and the external witness checkpoint are still rechecked before returning. The result explicitly identifies `auditInput=private-exact-byte-snapshot`. The temporary directory is removed on success or refusal, and no authority or witness is modified. This requires temporary disk capacity up to the configured backup limit (at most 1 GiB); operators still must supply quiescent backups and a trusted private execution environment. A synthetic regression substitutes a valid same-checkpoint peer only during an audit of corrupt bytes, then restores the source; the exact-byte audit refuses the corrupt snapshot instead of verifying the peer. No live restore or malicious privileged-operator protection is claimed.

### No-op and refusal witness accounting (#190)

SQLite total_changes counts writes even when rolled back to a savepoint. The
refusal path now resets its mutation baseline after the rollback, then
persists only an increased clock high-water mark and any defined rejection
counter. An unchanged clock observation does not issue a no-op UPDATE. Actual
surviving changes still require the original external CAS before local commit;
unchanged transactions still recheck exact independent checkpoint equality.
This avoids unnecessary CAS and its ambiguous-failure exposure without
weakening clock rollback protection, rejection metrics or witness fencing.
The in-memory witness regressions assert no advance for unchanged observations
and rolled-back domain writes, required advances for surviving clock/counter
updates and refusal on external divergence. No real adapter or latency claim.

## Offline checkpoint relation diagnostics (#289)

`restoration_candidate.diagnose_restoration_checkpoint` is a separate
operator-only diagnostic for an explicitly quiescent standalone backup with
an independently retained expected SHA-256, trusted manifest/policy and
independent witness configuration. It hashes and copies the same bounded
bytes into a private mode-0600 snapshot, opens only that snapshot read-only
and immutable, verifies the local binding metadata and exact configured
epoch, then rechecks both byte sources and the external checkpoint. The
private snapshot is removed on success or refusal.

The returned relation distinguishes checkpoint-match, remote-ahead,
local-ahead and same-sequence-different-token without disclosing checkpoint
tokens or the epoch. An unavailable or malformed witness, observed drift,
wrong binding, corrupt checkpoint or altered backup refuses the diagnostic.
The two remote observations are not an atomic distributed snapshot and do
not determine why divergence occurred; remote-ahead alone cannot distinguish
a stale backup from a lost CAS response. A matching checkpoint is **not**
a full local integrity audit, independent byte authentication by the witness,
receipt authorization or permission to resume service. The original full
restoration verifier and guarded authority reads/writes remain unchanged.

No state repair, witness advance, retry, reset, epoch retirement, restore,
live adapter, production readiness or activation is authorized. The guard
bounds its wait for each witness call (#79) but cannot cancel it, so the witness
transport must still supply its own independently bounded deadlines. The
synthetic tests cover actual before/after-CAS failures, local-ahead and token
conflict, invalid/unstable observations and transient source substitution.
