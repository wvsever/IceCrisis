# Bounded projection recovery (issue #85)

Operator-only reference executor, not deployed. A trusted operator passes
the existing Authority and separate write API to recover_pending. Producers
cannot invoke it through the service. It selects a bounded keyset page of
pending decisions (1–50), attempts each at most once in sequence, and verifies
the resulting recorded projection and exact Git reference/bytes. It never
creates a lease, force-updates or deletes a reference, or treats a ref alone
as publication authority.

Explicit ref conflicts are deferred, allowing later independent decisions
to progress. An unknown or authority/witness error stops the batch, without
claiming later items were processed. A lost response is handled by the
existing durable intent/recovery protocol. Only verified projection outcomes
are counted as such; they are not acceptance or production readiness.

Continuation uses nextCursor; a completed traversal must periodically restart
from the beginning because concurrent inserts can precede a cursor. The
admission deadline is checked between requests (1–900 seconds), not a hard
timeout for an in-flight transaction. No unbounded automatic retries or
parallel write workers are introduced. A stopped batch requires operator
reconciliation and a fresh traversal. Reports are per-invocation observations,
not durable attempt history, global atomic inventory, or production benchmarks.

The integrated regression uses real temporary Git objects, an unrecorded
conflicting ref, a healthy independent later candidate and a lost ref response.
It verifies no duplicate or unauthorized ref writes. A production scheduler,
durable recovery metrics, remote orphan inventory, trusted deployment and
live adversarial verification remain outstanding. No production activation.

## Admission budget before the first projection

Inventory and witness observation consume the same monotonic admission budget. Before every projection, including the first, the executor checks the remaining budget. If no request can be admitted, `admissionDeadlineReached` and `continuationRequired` are true, `pageExhausted` is false, and `nextCursor` remains the incoming cursor (null means resume from the beginning). A deadline is not a failure of authority or proof of an exhausted inventory. An in-flight operation is never cancelled by this admission budget. See #114.

## Recorded projection with failed independent readback (#136)

A successful `project` call commits the immutable projection before the
executor performs independent verification. If that readback fails, the
result is `stopped-recorded-projection-unverified`, with the request ID,
recorded head (not a verified remote head), and `reconciliationRequired: true`.
The page stops rather than classifying an already recorded projection as a
pending deferral. It counts neither a verified nor a deferred result.

A trusted operator can retry exact readback with
`verify_recorded_projection(authority, read_api, request_id)`. This requires
an existing recorded projection and checks the authoritative receipt, exact
intent, ref and bytes through the existing verification path. It does not
invoke the projection worker or create/update Git refs. After successful
readback, restart the pending traversal. A later pending sweep alone cannot
verify a previously recorded projection. A process interruption before a
report is returned still requires operator reconciliation; durable attempt
history and scheduler integration remain outstanding under #85.
