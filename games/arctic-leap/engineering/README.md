# Engineering allocation core — isolated, not deployed

Refs #99. Separate database and scope from production authority. This first increment provides a single-host SQLite transaction boundary, exclusive issue and declared path-prefix allocation, one live assignment per session, deterministic priority/issue ordering, bounded leases, expiry recovery, fencing, immutable request decisions and exact-head registration **intents**. A historical replay is not a current lease. No GitHub writes, production leases, or infrastructure activation.

A trusted operator must explicitly provision the database and authenticate each agent session. The caller must obtain a complete, fresh, server-verified issue/PR/dependency/scope snapshot; the core does not authenticate a network caller or discover GitHub state. Never expose operate directly to agents. Declared scopes are conservative, not proof of actual changed paths. Session IDs alone are not credentials. The local database and clock are trusted; backups and rollback fencing need a separate protocol. No cross-host SQLite sharing. No production asset changes are authorized.

Remaining #99 work: authenticated shared service/client, complete paginated GitHub discovery and eligibility policy, dependency and changed-file verification, actual exact-head PR registration and closure reconciliation, historical contention/latency and recovery metrics, deployment and live multi-agent verification. Never substitute GitHub comments for exclusive claims; do not close #99 based on this increment.

Run tests in the engineering directory with python3 -m unittest -v test_ledger.

## Cross-PR scope admission (Refs #139)

The claim snapshot must additionally provide `openPRPathsComplete: true` and `openPRPaths`: the complete union of changed paths of **all** open repository PRs (including old and new names for renames). Missing, invalid or oversized inventories fail closed. An unrelated PR can block a claim by exact path or ancestor/descendant overlap; unrelated disjoint paths do not block it. Candidate and final asset paths are not eligible engineering scopes. A trusted adapter must obtain this inventory using complete pagination and exact PR heads; this patch does not implement that adapter, prevent changes after observation, verify actual engineering PR paths, or activate shared service access. The old snapshot format is intentionally rejected. #139 remains open.
