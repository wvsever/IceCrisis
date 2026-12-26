# Independent candidate reference inventory

Refs #87. Existing authority reconciliation enumerates local publications,
so cannot discover a Git candidate ref without a corresponding decision.
The operator-only scan_candidate_refs function reads bounded GitHub branch
pages (up to 100 entries, max page 10000), identifies the dedicated namespace,
and checks the exact local publication, projection intent and projection
receipt binding. It distinguishes malformed refs, orphan refs, unrecorded
refs, prepared/completed exact-head observations and conflicts.

The same remote page and local classifications are rechecked before return.
Page drift refuses the result; pagination remains non-atomic across concurrent
branch changes. nextPage provides continuation; endObserved is not a global
consistency proof. A full page at the maximum bound explicitly reports
pageLimitReached. Unrelated branch names are not returned in findings.

A matching head is only an observation: remoteBytesVerified remains false.
Use the separate exact-byte authority audit for actual remote verification.
This scanner never adopts, deletes, updates or repairs refs. It does not scan
other namespaces or certify repository protection. No production deployment
or activation is authorized. Tests use actual temporary Git refs and mocked
REST-shaped branch pages, not live repository writes.
