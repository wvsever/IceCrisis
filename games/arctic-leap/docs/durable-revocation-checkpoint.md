# Durable operator revocation checkpoint state

The optional `revocation_checkpoint_store` module provides a local SQLite
state machine for a single independently controlled witness policy and
revocation epoch. It is not the publication authority, a revocation writer,
a witness signing service or a production activation mechanism.

## Provisioning and independent trust

An operator explicitly calls `initialize(path, witness_raw=...,
expected_witness_digest=..., revocation_raw=..., acceptance_raw=...,
initial_checkpoint=...)` on a new private path. Existing paths are refused;
failed provisioning requires explicit operator recovery. The initial checkpoint
and policy pins must be obtained independently. A zero-sequence checkpoint
must match the bound revocation genesis. Non-genesis initial checkpoints are
trusted external inputs, not verified by provisioning.

The returned anchor binds the randomly generated store identity, all three
policy digests, checkpoint, generation and last authenticated receipt digest.
Retain the complete anchor in a separate trusted retention mechanism, not in
the same rollback domain as this SQLite file. Every operation requires that
exact anchor. Merely storing the ledger sequence is insufficient: a successful
same-head challenge consumption still increments the generation.

## Operation

1. Construct `CheckpointStore` using the pinned policy bytes and trusted clock.
2. Call `issue(expected_anchor)`. The store atomically persists a cryptographic
   256-bit challenge and its start time. Repeated calls and restarts return
   the same outstanding challenge while it remains valid. An expired challenge
   is replaced; backward clock movement is refused.
3. Obtain the independently signed witness receipt and full ledger externally.
4. Call `consume(expected_anchor, receipt_raw, ledger_raw)`. Verification
   checks the witness signature, challenge, policy and epoch, prior checkpoint
   and complete signed chain. Expensive verification occurs outside the
   SQLite writer transaction. The commit transaction rereads and compares
   the complete original state, checks the trusted clock and expiration again,
   increments generation, stores the new checkpoint and receipt digest, and
   clears the challenge in one FULL-synchronous transaction.
5. Independently retain the returned `retainedAnchor` before using the store
   again. No further operation accepts the old anchor, even at the same ledger
   sequence. A committed advance whose response or external anchor write was
   lost intentionally blocks operation until independent operator reconciliation;
   there is no implicit adoption of the database's claimed newer state.

A failed validation or interrupted write never consumes a challenge. Two
concurrent consumers cannot both commit from the same anchor. Restored,
substituted or policy-mismatched state is refused against the current
independently retained anchor. Expiry is rechecked at commit, not only before
verification.

## Limits

The operator must own a private directory on reliable local storage and
exclude untrusted filesystem writers and path substitution. The supplied
clock must be trusted; no external clock service is provisioned. The database
retains only the current checkpoint, pending challenge and most recent receipt
digest, not a complete receipt history or ledger; the full signed receipts and
ledger require separate retention. This mechanism cannot defend against
rollback of both the local store and the independent anchor, or establish that
a remote witness is truthful about the global latest state. It does not
automatically reconcile an externally unretained committed advance, rotate
policies or keys, or provide a live witness transport.

All latest-checkpoint, current-acceptance and promotion flags remain false.
The existing offline verification and combined assessment APIs remain
available with their checkpoint-relative semantics.

Regression fixtures use ephemeral synthetic keys, isolated SQLite files and
a controlled clock to test durable restart, same-head replay, stale restored
state, expired/replaced challenges, rollback after an interrupted write,
two concurrent consumers and expiry during verification.
