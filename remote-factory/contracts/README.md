# REF-01 contracts — initial vertical slice

These Draft 2020-12 schemas and operation registry define the first narrow interoperable implementation: Arctic Leap Frost DEV, adult-dev-initial, both backends. All other operations remain planned, including legacy/TST capture. The registry is explicitly disabled: REF-03/04/08 and owner activation must establish protection, measured budgets and live qualification before admission. This is not a gateway or permission to run it.

- request.schema.json: untrusted request envelope. A request can omit selection to resolve the current registered Frost against trusted main at admission, or supply all three exact selection fields. The resolver must verify the model, stage, ancestry, compatibility and actual GLB/levels; a syntactically valid SHA is not authorization.
- response.schema.json: canonical projection of the request lifecycle. actor, parameters and resolved may be null before trusted admission or rejection. sequence is monotonic; lifecycle transitions, request/path binding, CAS and authenticated actor are REF-02/03/04 responsibilities, not proved by schema validity. SUCCEEDED requires an evidence summary, downstream run and artifacts; REF-07 must verify originals and full VPT manifest, actual backend and exact case inventory before writing it. Schema validation alone is not capture success.
- operations.json: fixed allowlisted workflow mapping and planned operations. No arbitrary workflow names, refs or flags from requests. Resource budgets and dispatch/run correlation are blocking dependencies; REF-02 owns the typed correlation input and REF-04 owns actual limits.
- validate.py: strict UTF-8/duplicate-key parsing and schema validation with date-time checks, request branch/path binding and canonical request SHA-256. No GitHub writes, workflow calls, authorization or ledger effects.
- examples/visual-capture.request.json: inert fixture, not a live request.

Run the contract tests with Python 3.11+ and the pinned dependencies in requirements.txt, from this directory:

```sh
python -m pip install -r requirements.txt
python -m unittest -v test_contracts
```

REF-02 should wire these into hosted CI without running game builds for contract-only changes. REF-01 owns version changes and communicates breaking changes before adapters depend on them.

Canonical request hash: SHA-256 of UTF-8 JSON with sorted keys, compact separators, ASCII escaping, no newline; the accepted initial request schema contains only bounded ASCII strings and objects (no numbers). Preserve original bytes separately if desired; the canonical digest is the logical identity. Validate before hashing. Never trust a digest supplied by a requester.
