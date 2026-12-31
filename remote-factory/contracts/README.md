# Contracts and gateway

| File | Content |
|---|---|
| `operations.json` | What can be asked: allowed values, workflow, resolver, budget, and the switch `activation` |
| `request.schema.json`, `response.schema.json` | Shape of a request and of its answer |
| `validate.py` | Strict JSON (no duplicate keys), schema, branch and path that fit the request, canonical SHA-256 |
| `security.py` | Who may ask, and what a request branch may contain |
| `dispatch_transport.py` | Starts a registered workflow once and finds the run again |
| `gateway.py` | Joins these with the [ledger](../scheduler/README.md) and the [evidence check](../evidence/README.md): [how it works](../docs/gateway.md) |

A request without `selection` means Frost as registered at its `baseCommit`. The canonical SHA-256 is taken over UTF-8 JSON with sorted keys, compact separators and ASCII escapes, without a newline.

A new operation needs an entry in the registry, a resolver in `adapters/`, its parameters in the request schema, and a check of its pictures in `evidence/`.

```sh
python3 -m pip install -r requirements.txt Pillow==11.3.0
python3 -m unittest test_contracts test_security test_dispatch_transport test_gateway
```
