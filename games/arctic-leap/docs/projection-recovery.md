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
reconciliation and a fresh traversal. Without the optional operator journal, reports are per-invocation observations,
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
report is returned still requires operator reconciliation. The optional journal
below records interrupted attempts; scheduler integration remains outstanding
under #85.

## Durable operator recovery observations (#175)

A trusted operator can explicitly provision a separate private SQLite journal with
`initialize_journal(path, authority)` and pass `RecoveryJournal(path)` as the
keyword-only `journal` argument to `recover_pending`. The journal is never
implicitly created or used as publication/acceptance authority. It is bound to
the configured authority pathname, inventory, producer policy and witness epoch
(if configured); each attempt also binds the exact immutable authority receipt
digest. It contains request IDs, outcome codes, observed heads and local timings,
not candidate bytes, credentials or capabilities. Store it in an operator-owned
private directory and retain it across restarts. SQLite FULL synchronous
transactions commit the attempt before dispatch and append the outcome after
verification. One unresolved tail per journal prevents blind continuation;
unknown/unavailable outcomes stop the journalled sweep. A deadline reached after
journal admission records not-dispatched-deadline without starting projection.

After stopping all workers using that journal, the operator may explicitly call
`journal.reconcile(authority, read_api, operator_quiesced=True)`. This does not
write Git or reproject. It checks the original receipt binding and independently
verifies an already recorded projection, or records that a projection was still
pending at observation. Pending is not proof that no remote ref/intent exists;
use the original exact-request authority flow for subsequent recovery. Failed
verification leaves the journal unresolved. A previously observed recorded head
cannot be reconciled as pending or as a different head; the final local
projection observation is also rechecked before recording reconciliation. History is available in bounded
keyset pages (`journal.history`); interruption and reconciliation are separate
historical observations, not rewritten outcomes. No journal rollback protection,
shared-host scheduler, cross-journal exclusion or authenticated quiescence proof
is supplied. Cooperating journalled sweeps and reconciliation now share the
local worker lock described below. The operator must use one journal, quiesce workers, protect storage
and reconcile authority state separately; the journal is not a trusted witness.
Legacy non-journal invocations remain available, explicitly invocation-only.
No production deployment or activation is authorized.

## Exclusive local worker admission (#188)

A journalled recovery sweep takes a nonblocking exclusive advisory flock on the
existing private journal inode before selecting pending inventory. It retains
that independent descriptor across dispatch, verification and outcome commits.
Reconciliation uses the same lock in addition to the explicit operator
quiescence assertion. A competing operation receives RECOVERY_WORKER_BUSY
before inventory or remote work. Unsupported or unavailable locking refuses;
closing the descriptor on exception or process exit releases the OS lock but
never clears the durable unresolved attempt. No separate lockfile is created
or deleted. Use one unchanged journal inode on a trusted local Linux filesystem
with flock semantics; do not replace or unlink it while workers exist. The lock
is advisory, not a fencing token, and does not exclude direct low-level journal
calls, unjournalled recovery, another journal, noncooperating workers or remote
hosts. It is not a production scheduler or activation authorization.

## Restart-safe journal-derived traversal (#202)

For periodic operator-controlled recovery, use `recover_next(authority, write_api,
limit=10, admission_seconds=120, journal=journal)` instead of maintaining an
external continuation cursor. This single-page function takes the same local
worker lock and derives its position from the latest durable attempt. It binds
the tail to the current exact authority receipt and, for previously verified
projections, checks that the recorded local projection and head still match.
This is not a new independent remote readback of that prior projection.
Completed verified or deferred-conflict attempts resume strictly after that
request. A not-dispatched-deadline or explicitly reconciled pending observation
resumes inclusively, so the exact request is not skipped. Unresolved attempts
still require explicit operator reconciliation. If the suffix has no pending
records, one bounded wrap begins at the lowest request ID, provided the same
admission budget remains. Cursor binding, inventory and wrapping consume that
budget. No caller-owned state, new schema, hidden retry or background daemon.

The report identifies schedulerMode, journalCursor, journalCursorInclusive and
wrapped. A caller should invoke the next scheduled page without feeding back
nextCursor (which remains an informational per-page field). Exhaustion is an
observation of the queried range, not a global atomic snapshot. Repeated calls
will wrap; fairness is not guaranteed under sustained inserts, repeated
interruptions or stopped unresolved attempts. Legacy explicit-cursor calls are
unchanged; do not interleave unrelated manual traversals if predictable
scheduled ordering is required. No cross-host exclusion, wall-clock dispatch
guarantee, live scheduler or production activation.

## Bounded recovery diagnostics (#214)

`journal.diagnostics(authority, after=0, limit=50)` summarizes one existing
keyset history page (1–100 attempt records, one lookahead), read-only and
without Git or candidate I/O. It validates the returned local observation
shapes, reports fixed status and reconciliation counts, missing outcomes,
unresolved records, known dispatched and explicitly not dispatched records.
A missing outcome leaves dispatch unknown even if subsequent readback proves
a projection exists. Verified reconciliation contributes to page-local
verified distinct requests but never fabricates a timed successful dispatch.
Distinct and repeated request counts are page-local (do not sum them across
pages). P50/P95/P99 are exact nearest-rank percentiles of the measured elapsed
values on that page, with a separate verified-projected sample population.
Elapsed includes the existing attempt admission and verification work, not
journal outcome commit or a full scheduled invocation. Undispatched and
missing-outcome records do not contribute elapsed samples; empty populations
report null statistics. No wall-clock throughput is inferred from per-attempt
elapsed times or wall timestamps. Diagnostics neither authenticate journal
history nor independently verify authority/ref state. Cross-page outcomes can
change as unfinished attempts resolve; no global convergence or production
performance claim, no schema migration, scheduler deployment or activation.
