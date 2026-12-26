# Immutable successor revalidation (issue #71)

This operator-only reference implementation permits an unchanged immutable
candidate head to be revalidated against an advancing main without rewriting
the original publication or Git ref. It is not a production deployment.

Trusted policy version 2 adds revalidatorIds, disjoint from producers and all
three gate reviewer sets. Version 1 retains the original-base path only.
A trusted operator invokes successor_revalidation.prepare to obtain the exact
payload and independently verified original receipt. An authorized revalidator
submits an authenticated GitHub APPROVED review on the exact candidate head,
whose body is that payload plus reviewerId. The operator invokes record to
verify the current approval and persist its canonical immutable attestation.
The producer RPC has no record operation. No caller-supplied actor substitutes
for the authenticated GitHub review. Existing approval verification semantics
still require fresh structural, artistic and runtime gate reviews binding the
new exact base and policy digest.

The conservative proof checks bounded first-parent ancestry (256 commits),
the original authority and projection binding, unchanged canonical manifest,
absence of the candidate revision on the successor base, full canonical
validation and exact transitive dependency byte closure on both bases,
and current PR identity and main before/after. An unrelated main advance may
be accepted; rewrites, missing ancestry, collisions and drift fail closed.
Every new base requires new evidence. Acceptance rechecks the exact stored
attestation and current independent review; dismissals invalidate reuse.
No Git mutation or new lease is granted.

The append-only attestation table is included in explicit new provisioning.
Existing draft databases lacking the table must not be silently migrated:
successor operations refuse. Migration, a deployed operator interface,
independent witness infrastructure and protected repository enforcement
remain outstanding. Full validation on each verification is deliberately
conservative and not a throughput optimization. No production activation.
