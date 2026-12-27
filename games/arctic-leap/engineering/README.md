# Engineering allocation core — isolated, not deployed

Refs #99. Separate database and scope from production authority. This first increment provides a single-host SQLite transaction boundary, exclusive issue and declared path-prefix allocation, one live assignment per session, deterministic priority/issue ordering, bounded leases, expiry recovery, fencing, immutable request decisions and exact-head registration **intents**. A historical replay is not a current lease. No GitHub writes, production leases, or infrastructure activation.

A trusted operator must explicitly provision the database and authenticate each agent session. The caller must obtain a complete, fresh, server-verified issue/PR/dependency/scope snapshot; the core does not authenticate a network caller or discover GitHub state. Never expose operate directly to agents. Declared scopes are conservative, not proof of actual changed paths. Session IDs alone are not credentials. The local database and clock are trusted; backups and rollback fencing need a separate protocol. No cross-host SQLite sharing. No production asset changes are authorized.

Remaining #99 work: authenticated shared service/client, complete paginated GitHub discovery and eligibility policy, dependency and changed-file verification, actual exact-head PR registration and closure reconciliation, historical contention/latency and recovery metrics, deployment and live multi-agent verification. Never substitute GitHub comments for exclusive claims; do not close #99 based on this increment.

Run tests in the engineering directory with python3 -m unittest -v test_ledger.

## Cross-PR scope admission (Refs #139)

The claim snapshot must additionally provide `openPRPathsComplete: true` and `openPRPaths`: the complete union of changed paths of **all** open repository PRs (including old and new names for renames). Missing, invalid or oversized inventories fail closed. An unrelated PR can block a claim by exact path or ancestor/descendant overlap; unrelated disjoint paths do not block it. Candidate and final asset paths are not eligible engineering scopes. A trusted adapter must obtain this inventory using complete pagination and exact PR heads; this patch does not implement that adapter, prevent changes after observation, verify actual engineering PR paths, or activate shared service access. The old snapshot format is intentionally rejected. #139 remains open.

## Trusted GitHub discovery (Refs #139)

`discovery.py` adds a GET-only fixed-repository adapter and an operator-supplied issue policy (integer issue IDs mapped to explicit scope, priority, dependencies). Unclassified issues are reported, not automatically authorized; #70 cannot enter the policy. Discovery enumerates open issues and every open PR using bounded pagination with a terminal page, checks changed-file counts, includes both rename paths, rereads individual PR bindings and both inventories, and fails closed on observed drift or budget exhaustion. A PR mention blocks allocation conservatively; text never proves closure. Issues with dependencies remain blocked until a verified closure provider is available. The snapshot is dated at discovery start, not at completion.

The adapter is read-only and has no public network listener. Its injected API and operator policy are trusted inputs, not an agent API. Double reads cannot establish an atomic GitHub snapshot or rule out changes after observation. A real authenticated service and verified closure provider remain necessary; do not activate production or pretend this is deployed.

Run `python3 -m unittest -v test_ledger test_discovery` in this directory.

## Authenticated service boundary (Refs #139)

`service.EngineeringService` is a WSGI callable for an **operator-deployed** trusted HTTPS server; `client.operate` is an HTTPS-only, non-redirecting client. No listener or deployment is activated. Each agent receives a separately generated 256-bit random hexadecimal bearer credential via operator-controlled secret distribution; configure the server with only its SHA-256 digest and a stable unique session identifier. Never commit credentials or reuse a session identifier for another principal. Revocation requires operator removal of the digest and replacement/restart of service configuration; an already admitted request may finish. The operator supplies the existing local engineering DB, trusted policy and a fresh GET-only GitHub API factory (e.g. `lambda: GitHub(read_token)`). No token is obtained from a user request.

Only claim, renew and release are exposed at POST /v1/engineering/operate. Server-side discovery is required for a new claim; caller-supplied identity, scope, snapshot or registration is rejected. Retries with identical client inputs recover the original immutable decision, even if discovery fails or the lease expires; the response explicitly marks historical replay, which is **not** current authority. Conflicting request IDs or stale fences fail closed. Concurrent identical requests converge on the first committed decision. Server-generated snapshots remain retained in the event record. Registration is intentionally not exposed until exact-head changed-path verification exists.

The application bounds body size, configured sessions and admitted requests. Deploy only behind a trusted TLS-terminating WSGI server with bounded connections, header/body read deadlines, request size limits, trusted scheme configuration and disabled credential logging; forwarded client headers must not set the trusted scheme. No built-in network server, TLS certificate provisioning, distributed rollback protection, external credential management or live deployment evidence is provided. Keep #139 open.
