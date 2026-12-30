# sources

Provenance receipts and rights reviews only: no bulk DEMs, credentials or copied reference photography.

| File | Status |
| --- | --- |
| [receipts/SRC-AF-SYNTHETIC-TERRAIN-001.json](receipts/SRC-AF-SYNTHETIC-TERRAIN-001.json) | Original procedural terrain. Approved for isolated DEV/TST work by the workstream, not by the owner. Makes no geographic claim. |
| [arcticdem-rights-review.md](arcticdem-rights-review.md) | ArcticDEM: not acquired, needs owner approval. |

No external dataset has been acquired. Glacier, sea ice, material and lighting sources have no receipt yet; assets that need one cannot be resolved until it exists.

A receipt is named `<receiptId>.json` and follows [source-receipt.schema.json](../contracts/schemas/source-receipt.schema.json). Descriptors record its SHA-256, so editing a receipt invalidates every descriptor that cites it: add a new receipt instead. Check one from `contracts/`:

```
python -m af_contracts validate ../sources/receipts/SRC-AF-SYNTHETIC-TERRAIN-001.json
```

Follow [Factory instructions](../AGENTS.md) and [roadmap](../docs/roadmap.md).
